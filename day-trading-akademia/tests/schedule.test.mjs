// Az áttekintés „elmaradt leckék” sávja: a korábbi hetek hiányzó leckéi.
import test from "node:test";
import assert from "node:assert/strict";
import { overdueLessons, weekProgress } from "../dist/js/logic/schedule.js";

const lessons = [
  { id: "a", week: 1, complete: true },
  { id: "b", week: 1, complete: false },
  { id: "c", week: 2, complete: false },
  { id: "d", week: 3, complete: false },
];

test("elmaradt leckék: csak a korábbi hetek hiányzó leckéi, sorrendben", () => {
  assert.deepEqual(overdueLessons(lessons, { started: true, week: 3 }, 24).map((lesson) => lesson.id), ["b", "c"]);
  assert.equal(overdueLessons(lessons, { started: true, week: 3 }, 24).length, weekProgress(lessons, { started: true, week: 3 }, 24).behind);
});

test("elmaradt leckék: a terv előtt és után nincs elmaradás", () => {
  assert.deepEqual(overdueLessons(lessons, { started: false, week: 1 }, 24), []);
  assert.deepEqual(overdueLessons(lessons, { started: true, week: 25 }, 24), []);
  assert.deepEqual(overdueLessons(lessons, { started: true, week: 1 }, 24), []);
});
