// A szinkron menete hamis felhővel: első feltöltés, helyi változás feltöltése, másik eszköz változásának
// letöltése, első bejelentkezés választással, és hogy kijelentkezés után semmi nem megy fel.
import test from "node:test";
import assert from "node:assert/strict";

// Böngészős környezet minimuma a store.js-hez és a motorhoz, az importok előtt.
const storage = new Map();
globalThis.localStorage = { getItem: (key) => (storage.has(key) ? storage.get(key) : null), setItem: (key, value) => storage.set(key, String(value)), removeItem: (key) => storage.delete(key) };
globalThis.location = { search: "" };
globalThis.document = { querySelector: () => null };
const timers = [];
globalThis.window = { setTimeout: (run) => timers.push(run), addEventListener() {} };
globalThis.clearTimeout = () => {};
const flushTimers = async () => { while (timers.length) await timers.shift()(); };

const store = await import("../dist/js/store.js");
const engine = await import("../dist/js/sync/engine.js");
const { SYNC_AREAS, packArea } = await import("../dist/js/logic/sync.js");

// Hamis felhő: területenként egy dokumentum, és egy élő figyelő, amit a teszt „másik eszközként” hív.
const cloud = new Map();
let watcher = null;
let writes = 0;
engine.initSyncEngine({
  readAreas: async () => Object.fromEntries(cloud),
  writeArea: async (_uid, area, packed, device) => { writes += 1; cloud.set(area, { json: packed.json, hash: packed.hash, device, clientTime: new Date().toISOString() }); },
  watchAreas: async (_uid, onChange) => { watcher = onChange; return () => { watcher = null; }; },
});
const user = { uid: "u1", email: "teszt@example.com" };
const freshState = (extra = {}) => store.replaceState(store.normalizeState({ profile: {}, progress: {}, settings: {}, ...extra }));
const done = (id) => ({ [id]: { completed: true, status: "completed" } });

test("első bejelentkezés üres felhővel: minden terület feltöltődik", async () => {
  freshState({ progress: done("delta-cvd") });
  const result = await engine.startSync(user, () => assert.fail("üres felhőnél nem kérdezhet"));
  assert.equal(result, "pushed");
  assert.deepEqual([...cloud.keys()].sort(), Object.keys(SYNC_AREAS).sort());
  assert.ok(JSON.parse(cloud.get("progress").json).progress["delta-cvd"].completed);
  assert.equal(engine.syncState().status, "synced");
});

test("helyi mentés után csak a változott terület megy fel", async () => {
  writes = 0;
  store.state.journalEntries.push({ id: "e1", resultR: 2 });
  store.save();
  await flushTimers();
  assert.equal(writes, 1);
  assert.equal(JSON.parse(cloud.get("journal").json).journalEntries[0].id, "e1");
  store.save();
  await flushTimers();
  assert.equal(writes, 1, "változás nélkül nincs újabb írás");
});

test("másik eszköz változása letöltődik, és nem tölt vissza", async () => {
  writes = 0;
  const other = { ...store.state, progress: { ...store.state.progress, ...done("footprint") } };
  const packed = packArea(other, "progress");
  const doc = { json: packed.json, hash: packed.hash, clientTime: "2999-01-01T00:00:00Z" };
  cloud.set("progress", doc);
  watcher({ progress: doc });
  assert.ok(store.state.progress.footprint.completed);
  await flushTimers();
  assert.equal(writes, 0);
  watcher({ progress: doc });
  assert.equal(writes, 0, "a már ismert változat nem okoz semmit");
});

test("kijelentkezés után a helyi mentés nem megy fel, és a helyi adat megmarad", async () => {
  engine.stopSync();
  writes = 0;
  store.state.journalEntries.push({ id: "e2", resultR: -1 });
  store.save();
  await flushTimers();
  assert.equal(writes, 0);
  assert.equal(engine.syncState().signedIn, false);
  assert.equal(store.state.journalEntries.length, 2);
});

test("új eszköz saját adattal: a választás dönt (mégse, felhő, helyi)", async () => {
  freshState({ progress: done("order-tipusok") });
  assert.equal(await engine.startSync(user, async () => "cancel"), "cancelled");
  assert.ok(store.state.progress["order-tipusok"], "mégse: a helyi adat változatlan");
  assert.equal(engine.syncState().signedIn, false);

  assert.equal(await engine.startSync(user, async () => "remote"), "pulled");
  assert.ok(store.state.progress.footprint && !store.state.progress["order-tipusok"], "felhő: a felhős adat érkezett");
  assert.equal(store.state.journalEntries.length, 1);
  engine.stopSync();

  freshState({ progress: done("order-tipusok") });
  assert.equal(await engine.startSync(user, async () => "local"), "pushed");
  assert.ok(JSON.parse(cloud.get("progress").json).progress["order-tipusok"], "helyi: a felhő felülíródott");
  engine.stopSync();
});

test("új, üres eszköz kérdés nélkül letölti a felhőt", async () => {
  freshState();
  const result = await engine.startSync(user, () => assert.fail("üres eszköznél nem kérdezhet"));
  assert.equal(result, "pulled");
  assert.ok(store.state.progress["order-tipusok"]);
  engine.stopSync();
});
