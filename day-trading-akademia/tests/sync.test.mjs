// Felhős szinkron: területek, ujjlenyomat, visszaírás és a feltöltés/letöltés döntése.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SYNC_AREAS, stableStringify, fingerprint, areaData, packArea, applyArea, decideArea, hasLocalData } from "../dist/js/logic/sync.js";

const state = {
  profile: { dailyGoal: 30, startDate: "2026-10-01", updatedAt: "2026-11-29T10:00:00Z", lastExportAt: "2026-11-20T10:00:00Z" },
  progress: { a: { completed: true } },
  activityDates: ["2026-11-29"],
  studyLog: {},
  quizAttempts: [],
  moduleExams: [],
  mistakes: {},
  reviews: {},
  journalEntries: [{ id: "e1", resultR: 1.5 }],
  weeklyReviews: [],
  questions: [],
  lessonReviews: [],
  readiness: {},
  mocks: [],
  rulebook: { rules: [], ifThen: [], checklist: [] },
  preChecks: {},
  settings: { theme: "dark" },
};

test("szinkron: minden mentett mező pontosan egy területhez tartozik, a megjelenés nem", () => {
  const fields = Object.values(SYNC_AREAS).flat();
  assert.equal(new Set(fields).size, fields.length);
  assert.ok(!fields.includes("settings"));
  Object.keys(state).filter((key) => key !== "settings").forEach((key) => assert.ok(fields.includes(key), key));
});

test("szinkron: a store.js minden állapotmezője szerepel egy területben", () => {
  const source = readFileSync(new URL("../dist/js/store.js", import.meta.url), "utf8");
  const body = source.slice(source.indexOf("export function createDefaultState"), source.indexOf("export function normalizeState"));
  const fields = [...body.matchAll(/^ {4}(\w+):/gm)].map((match) => match[1]).filter((field) => !["schemaVersion", "settings"].includes(field));
  assert.ok(fields.length > 10);
  const synced = Object.values(SYNC_AREAS).flat();
  assert.deepEqual(fields.filter((field) => !synced.includes(field)), []);
});

test("szinkron: a kulcssorrend nem változtat az ujjlenyomaton", () => {
  assert.equal(stableStringify({ b: 1, a: [2, { d: 3, c: 4 }] }), stableStringify({ a: [2, { c: 4, d: 3 }], b: 1 }));
  assert.equal(stableStringify({ a: undefined, b: 1 }), '{"b":1}');
  assert.notEqual(fingerprint("abc"), fingerprint("abd"));
});

test("szinkron: a profil eszközhöz kötött mezői nem kerülnek fel, és nem írja felül őket a letöltés", () => {
  assert.equal(areaData(state, "profile").profile.updatedAt, undefined);
  assert.equal(state.profile.updatedAt, "2026-11-29T10:00:00Z");
  const before = packArea(state, "profile").hash;
  const touched = { ...state, profile: { ...state.profile, updatedAt: "2026-11-30T10:00:00Z" } };
  assert.equal(packArea(touched, "profile").hash, before);
  const remote = JSON.stringify({ profile: { dailyGoal: 45, startDate: "2026-10-01" } });
  const next = applyArea(state, "profile", remote);
  assert.equal(next.profile.dailyGoal, 45);
  assert.equal(next.profile.lastExportAt, "2026-11-20T10:00:00Z");
});

test("szinkron: a visszaírt terület ujjlenyomata megegyezik a feltöltöttével", () => {
  const packed = packArea(state, "journal");
  const next = applyArea({ ...state, journalEntries: [] }, "journal", packed.json);
  assert.deepEqual(next.journalEntries, state.journalEntries);
  assert.equal(packArea(next, "journal").hash, packed.hash);
  assert.ok(packed.bytes > 0);
});

test("szinkron: döntés feltöltésről és letöltésről", () => {
  assert.equal(decideArea({ local: "a", remote: null, base: null }), "push");
  assert.equal(decideArea({ local: "a", remote: "a", base: null }), "same");
  assert.equal(decideArea({ local: "a", remote: "b", base: null }), "conflict");
  assert.equal(decideArea({ local: "b", remote: "a", base: "a" }), "push");
  assert.equal(decideArea({ local: "a", remote: "b", base: "a" }), "pull");
  assert.equal(decideArea({ local: "b", remote: "c", base: "a", localTime: "2026-11-29T10:00", remoteTime: "2026-11-29T11:00" }), "pull");
  assert.equal(decideArea({ local: "b", remote: "c", base: "a", localTime: "2026-11-29T12:00", remoteTime: "2026-11-29T11:00" }), "push");
});

test("szinkron: üres eszköz felismerése", () => {
  assert.equal(hasLocalData({ progress: {}, journalEntries: [] }), false);
  assert.equal(hasLocalData(state), true);
});
