// A szinkron menete: bejelentkezéskor összeveti a helyi és a felhős adatot, mentés után feltölti a változott
// területeket, és élőben letölti, amit egy másik eszköz módosított. A helyi igazság továbbra is a localStorage.
import { state, replaceState, normalizeState, save, refresh, onSave, STORAGE_KEY } from "../store.js";
import { SYNC_AREAS, AREA_MAX_BYTES, packArea, applyArea, decideArea, hasLocalData } from "../logic/sync.js";
import { uid as randomId } from "../util.js";

const META_KEY = `${STORAGE_KEY}-sync`;
const AREAS = Object.keys(SYNC_AREAS);
const PUSH_DELAY = 1500;

// meta: { uid, email, device, base: { terület: ujjlenyomat }, lastSyncAt }. A base az utolsó közösen ismert állapot.
let meta = loadMeta();
let status = meta.uid ? "connecting" : "off";
let detail = "";
let unwatch = null;
let timer = null;
let pushing = null;
// Csak a bejelentkezés utáni összevetés után tölt fel: addig nem tudja, mi van a felhőben.
let live = false;
const listeners = [];
// A hálózati réteg (readAreas, writeArea, watchAreas): élesben a firebase.js, a tesztben egy hamis felhő.
let backend = null;

function loadMeta() {
  try {
    const saved = JSON.parse(localStorage.getItem(META_KEY) || "{}");
    return { base: {}, ...saved, device: saved.device || randomId() };
  } catch {
    return { base: {}, device: randomId() };
  }
}

function saveMeta() {
  try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch { /* a szinkron enélkül is fut, csak újraindításkor többet tölt */ }
}

function setStatus(next, text = "") {
  status = next;
  detail = text;
  listeners.forEach((listener) => listener());
}

export const onSyncStatus = (listener) => listeners.push(listener);
export const syncState = () => ({ status, detail, uid: meta.uid || null, email: meta.email || "", lastSyncAt: meta.lastSyncAt || null, signedIn: Boolean(meta.uid), live });

function markSynced() {
  meta.lastSyncAt = new Date().toISOString();
  saveMeta();
  setStatus("synced");
}

// Letöltött területek beírása az állapotba úgy, hogy a mentés ne indítson visszatöltést.
function applyRemote(entries, message) {
  let next = { ...state };
  entries.forEach(([area, doc]) => { next = applyArea(next, area, doc.json); });
  replaceState(normalizeState(next));
  entries.forEach(([area]) => { meta.base[area] = packArea(state, area).hash; });
  saveMeta();
  save(message);
  refresh();
}

async function push(area, packed) {
  if (packed.bytes > AREA_MAX_BYTES) throw new Error(`A(z) „${area}” adatrész túl nagy a felhőhöz (${Math.round(packed.bytes / 1024)} kB).`);
  await backend.writeArea(meta.uid, area, packed, meta.device);
  meta.base[area] = packed.hash;
}

async function pushChanged() {
  if (!live || !meta.uid) return;
  if (pushing) { schedulePush(); return; }
  const changed = AREAS.map((area) => [area, packArea(state, area)]).filter(([area, packed]) => packed.hash !== meta.base[area]);
  if (!changed.length) return;
  setStatus(navigator.onLine === false ? "offline" : "syncing");
  pushing = (async () => {
    try {
      for (const [area, packed] of changed) await push(area, packed);
      markSynced();
    } catch (error) {
      setStatus(navigator.onLine === false ? "offline" : "error", error.message || "");
    } finally {
      pushing = null;
    }
  })();
  await pushing;
}

function schedulePush() {
  clearTimeout(timer);
  timer = window.setTimeout(pushChanged, PUSH_DELAY);
}

// Más eszköz módosítása érkezett. Ha itt is változott ugyanaz a terület, a későbbi nyer.
function handleRemote(docs) {
  const pulls = [];
  Object.entries(docs).forEach(([area, doc]) => {
    if (!SYNC_AREAS[area] || doc.hash === meta.base[area]) return;
    const local = packArea(state, area).hash;
    const action = decideArea({ local, remote: doc.hash, base: meta.base[area], localTime: state.profile.updatedAt, remoteTime: doc.clientTime });
    if (action === "pull" || action === "conflict") pulls.push([area, doc]);
    else if (action === "same") meta.base[area] = doc.hash;
  });
  if (pulls.length) applyRemote(pulls, "Frissítve másik eszközről");
  markSynced();
  schedulePush();
}

// Bejelentkezés utáni összevetés. chooseSide: az első alkalommal kérdez, ha mindkét oldalon más adat van.
// Visszatérés: "pulled" | "pushed" | "same" | "cancelled".
export async function startSync(user, chooseSide) {
  setStatus("syncing");
  const remote = await backend.readAreas(user.uid);
  const known = meta.uid === user.uid && Object.keys(meta.base).length > 0;
  if (!known) meta = { device: meta.device, uid: user.uid, email: user.email || "", base: {} };
  const local = Object.fromEntries(AREAS.map((area) => [area, packArea(state, area)]));
  const differs = AREAS.some((area) => remote[area]?.hash !== local[area].hash);

  let side = null;
  if (!Object.keys(remote).length) side = "local";
  else if (!known && differs) side = hasLocalData(state) ? await chooseSide(remote) : "remote";
  if (side === "cancel") {
    meta = { base: {}, device: meta.device };
    saveMeta();
    setStatus("off");
    return "cancelled";
  }

  const pulls = [];
  let pushed = false;
  for (const area of AREAS) {
    const doc = remote[area];
    let action = side === "local" ? "push" : side === "remote" ? "pull" : decideArea({
      local: local[area].hash, remote: doc?.hash, base: meta.base[area], localTime: state.profile.updatedAt, remoteTime: doc?.clientTime,
    });
    if (action === "conflict") action = String(doc?.clientTime || "") > String(state.profile.updatedAt || "") ? "pull" : "push";
    if (doc && doc.hash === local[area].hash) action = "same";
    if (action === "pull" && !doc) action = "push";
    if (action === "pull") pulls.push([area, doc]);
    else if (action === "push") { await push(area, local[area]); pushed = true; }
    else meta.base[area] = local[area].hash;
  }
  if (pulls.length) applyRemote(pulls, "Letöltve a felhőből");
  saveMeta();
  unwatch?.();
  unwatch = await backend.watchAreas(user.uid, handleRemote, (error) => setStatus("error", error.message || ""));
  live = true;
  markSynced();
  return pulls.length ? "pulled" : pushed ? "pushed" : "same";
}

// Kijelentkezés: a helyi adat marad, csak a felhővel való kapcsolat szűnik meg.
export function stopSync() {
  live = false;
  unwatch?.();
  unwatch = null;
  clearTimeout(timer);
  meta = { base: {}, device: meta.device };
  saveMeta();
  setStatus("off");
}

export function syncFailed(message) {
  setStatus(navigator.onLine === false ? "offline" : "error", message);
}

export function initSyncEngine(api) {
  backend = api;
  onSave(() => { if (live) schedulePush(); });
  window.addEventListener("online", () => { if (live) schedulePush(); });
  window.addEventListener("offline", () => { if (live) setStatus("offline"); });
}
