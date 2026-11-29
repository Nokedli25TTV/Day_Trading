// Szinkron a felületen: a beállítások „Szinkron eszközök között” része, a mentésjelző és az első
// bejelentkezéskor feltett kérdés, ha a felhőben és ezen az eszközön is más adat van.
// A menet maga a js/sync/engine.js-ben, a hálózat a js/sync/firebase.js-ben van.
import { state, STORAGE_KEY } from "../store.js";
import { showToast } from "../toast.js";
import { exportBackup } from "./backup.js";
import { applyArea } from "../logic/sync.js";
import { syncConfigured, preloadFirebase, signIn, signOutUser, currentUser, readAreas, writeArea, watchAreas } from "../sync/firebase.js";
import { startSync, stopSync, syncFailed, syncState, onSyncStatus, initSyncEngine } from "../sync/engine.js";
import { $, escapeHTML, formatDate } from "../util.js";

// Tesztmódban (?qa=1) a szinkron ki van kapcsolva, hogy a próbák soha ne érjenek a felhőhöz.
const QA = STORAGE_KEY.includes("-qa-");

const ERRORS = {
  "auth/popup-blocked": "A böngésző letiltotta a bejelentkező ablakot. Kattints még egyszer a gombra; ha most sem nyílik meg, engedélyezd a felugró ablakokat ennél az oldalnál.",
  "auth/operation-not-supported-in-this-environment": "Ebben a böngészőben nem nyílhat meg a Google bejelentkező ablaka. Nyisd meg az oldalt Chrome-ban, Edge-ben vagy Safariban.",
  "auth/unauthorized-domain": "Ez a cím nincs engedélyezve a Firebase-ben (Authentication → Settings → Authorized domains).",
  "auth/operation-not-allowed": "A Google-bejelentkezés nincs bekapcsolva a Firebase-ben (Authentication → Sign-in method).",
  "auth/network-request-failed": "Nincs internetkapcsolat. A helyi mentés működik, a szinkron később pótolható.",
  "permission-denied": "A Firestore szabályai nem engedik az olvasást vagy írást (Firestore → Rules).",
  unavailable: "A felhő most nem érhető el. A helyi mentés működik, a szinkron később folytatódik.",
};
const SILENT = new Set(["auth/popup-closed-by-user", "auth/cancelled-popup-request"]);
const errorText = (error) => ERRORS[error?.code] || error?.message || "A szinkron nem sikerült.";

// Az utolsó bejelentkezési hiba a beállítások ablakában is látszik: a nyitott ablak eltakarja az értesítéseket.
let lastError = "";
function showError(error) {
  lastError = errorText(error);
  showToast(lastError, true);
  renderPanel();
}

const STATUS_TEXT = {
  connecting: "Kapcsolódás a felhőhöz…",
  syncing: "Szinkronizálás…",
  offline: "Nincs internet: helyben mentve, a felhő később frissül.",
};

const INDICATOR_TEXT = {
  connecting: "Kapcsolódás…",
  syncing: "Szinkronizálás…",
  synced: "Szinkronizálva",
  offline: "Helyben mentve, offline",
  error: "Helyben mentve, szinkronhiba",
};

function counts(source) {
  return { lessons: Object.values(source.progress || {}).filter((entry) => entry?.completed).length, entries: (source.journalEntries || []).length };
}

function cloudCounts(remote) {
  let merged = {};
  ["progress", "journal"].forEach((area) => { if (remote[area]) merged = applyArea(merged, area, remote[area].json); });
  return counts(merged);
}

// Első bejelentkezés, és mindkét oldalon más adat van: a felhasználó dönt. Felhő választásakor előbb ZIP mentés készül.
function chooseSide(remote) {
  const dialog = $("#sync-choice");
  const here = counts(state);
  const cloud = cloudCounts(remote);
  const when = Object.values(remote).map((doc) => doc.clientTime).filter(Boolean).sort().pop();
  $("#sync-choice-text").textContent = `A felhőben: ${cloud.lessons} kész lecke, ${cloud.entries} naplóbejegyzés${when ? `, utoljára módosítva ${formatDate(when)}` : ""}. Ezen az eszközön: ${here.lessons} kész lecke, ${here.entries} naplóbejegyzés.`;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", async () => {
      const side = ["remote", "local"].includes(dialog.returnValue) ? dialog.returnValue : "cancel";
      if (side === "remote") await exportBackup();
      resolve(side);
    }, { once: true });
  });
}

async function connect(user) {
  try {
    const result = await startSync(user, chooseSide);
    if (result === "cancelled") {
      await signOutUser().catch(() => {});
      showToast("A szinkron nem indult el, a helyi adatok változatlanok.");
    } else if (result === "pulled") showToast("Letöltöttük a felhőben lévő adataidat.");
    else if (result === "pushed") showToast("A helyi adataid feltöltve a felhőbe.");
  } catch (error) {
    syncFailed(errorText(error));
    showToast(errorText(error), true);
  }
}

// Kattintásból fut, a signIn() az első lépés: így a böngésző a bejelentkező ablakot a kattintás részének tekinti.
async function handleSignIn() {
  const pending = signIn();
  lastError = "";
  renderPanel();
  try {
    await connect(await pending);
  } catch (error) {
    if (!SILENT.has(error?.code)) showError(error);
  }
}

// „Szinkron most”: ha a bejelentkezés közben lejárt, újra bejelentkeztet (ez kattintásból fut, így a felugró ablak engedett).
async function handleSyncNow() {
  try {
    const user = (await currentUser()) || (await signIn());
    if (user.uid !== syncState().uid) { stopSync(); showToast("Másik fiókkal jelentkeztél be. Jelentkezz be újra a szinkronhoz.", true); return; }
    await connect(user);
  } catch (error) {
    if (!SILENT.has(error?.code)) showError(error);
  }
}

async function handleSignOut() {
  stopSync();
  await signOutUser().catch(() => {});
  showToast("Kijelentkeztél a szinkronból. A helyi adatok ezen az eszközön megmaradtak.");
}

// Induláskor: ha korábban be voltál jelentkezve, csendben újrakapcsol.
async function resume() {
  const current = syncState();
  if (QA || !syncConfigured() || !current.signedIn || current.live) return;
  try {
    const user = await currentUser();
    if (!user || user.uid !== current.uid) { syncFailed("A bejelentkezés lejárt. Kattints a „Szinkron most” gombra."); return; }
    await connect(user);
  } catch (error) {
    syncFailed(errorText(error));
  }
}

function renderPanel() {
  const body = $("#sync-panel-body");
  const current = syncState();
  if (QA) { body.innerHTML = "<p>Tesztmódban (?qa=1) a szinkron ki van kapcsolva.</p>"; return; }
  if (!syncConfigured()) { body.innerHTML = "<p>A szinkron ebben a kiadásban még nincs beállítva.</p>"; return; }
  if (!current.signedIn) {
    body.innerHTML = `<p>Jelentkezz be a Google-fiókoddal, és a haladásod, a gyakorlásod és a naplód minden eszközödön ugyanott folytatódik. A képernyőképek és a megjelenés eszközönként külön maradnak.</p>
      ${lastError ? `<p class="sync-line is-error" role="alert">${escapeHTML(lastError)}</p>` : ""}
      <div class="button-row"><button class="primary-button" type="button" data-sync="signin">Bejelentkezés Google-fiókkal</button></div>`;
    return;
  }
  const line = current.status === "synced" && current.lastSyncAt
    ? `Szinkronizálva: ${formatDate(current.lastSyncAt)} ${new Date(current.lastSyncAt).toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" })}`
    : current.status === "error" ? `Hiba: ${current.detail || "a szinkron nem sikerült."}` : STATUS_TEXT[current.status] || "";
  body.innerHTML = `<p class="sync-account">Bejelentkezve: <strong>${escapeHTML(current.email || "Google-fiók")}</strong></p>
    <p class="sync-line${current.status === "error" ? " is-error" : ""}">${escapeHTML(line)}</p>
    <div class="button-row"><button class="secondary-button" type="button" data-sync="now">Szinkron most</button><button class="secondary-button" type="button" data-sync="signout">Kijelentkezés a szinkronból</button></div>`;
}

// A fejléc „Bejelentkezés a szinkronhoz” gombja: csak kijelentkezve látszik.
function renderCta() {
  $("#sync-cta").hidden = QA || !syncConfigured() || syncState().signedIn;
}

function renderIndicator() {
  const current = syncState();
  const text = INDICATOR_TEXT[current.status];
  if (!current.signedIn || !text) return;
  const indicator = $("#save-state");
  indicator.classList.toggle("error", current.status === "error");
  indicator.replaceChildren(Object.assign(document.createElement("span"), { ariaHidden: "true" }), ` ${text}`);
}

export function initSync() {
  renderCta();
  if (QA || !syncConfigured()) { renderPanel(); return; }
  initSyncEngine({ readAreas, writeArea, watchAreas });
  onSyncStatus(() => { renderPanel(); renderIndicator(); renderCta(); });
  renderPanel();
  const cta = $("#sync-cta");
  cta.addEventListener("click", handleSignIn);
  ["pointerenter", "focus", "touchstart"].forEach((type) => cta.addEventListener(type, preloadFirebase, { passive: true }));
  $("#sync-panel-body").addEventListener("click", (event) => {
    const action = event.target.closest("[data-sync]")?.dataset.sync;
    if (action === "signin") handleSignIn();
    else if (action === "now") handleSyncNow();
    else if (action === "signout") handleSignOut();
  });
  // A beállítások megnyitásakor előre letölti az SDK-t, hogy a bejelentkező ablak a kattintásra azonnal nyíljon.
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-settings]") && !syncState().signedIn) preloadFirebase();
  });
  window.addEventListener("online", () => { if (syncState().signedIn && !syncState().live) resume(); });
  resume();
}
