// A lecke végi menet: leckekvíz összeállítása, eredmény és az egy mondatos review.
import test from "node:test";
import assert from "node:assert/strict";
import { lessonQuizItems, lessonQuizCount, lessonQuizResult, saveLessonReview, reviewsFor, todaysReview, REVIEW_MAX_LENGTH } from "../dist/js/logic/lesson-flow.js";
import { DATA } from "../dist/data.js";
import { CONTENT } from "../dist/content/index.js";

const quiz = [
  { lesson: "a", question: "A1?", options: ["jó", "rossz", "rossz2"], correct: 0, explanation: "Mert." },
  { lesson: "b", question: "B1?", options: ["x", "y"], correct: 1, explanation: "" },
  { lesson: "a", question: "A2?", options: ["p", "q"], correct: 1, explanation: "" },
];
const check = [{ q: "Mi a lényeg?", a: "Ez." }, { q: "És miért?", a: "Azért." }];

test("leckekvíz: csak a lecke kérdései, előbb a feleletválasztósak, utána a felidézők", () => {
  const items = lessonQuizItems("a", quiz, check);
  assert.deepEqual(items.map((item) => item.kind), ["choice", "choice", "recall", "recall"]);
  assert.deepEqual(items.filter((item) => item.kind === "choice").map((item) => item.question).sort(), ["A1?", "A2?"]);
  assert.deepEqual(items.slice(2).map((item) => item.id), ["check:a:0", "check:a:1"]);
  assert.equal(lessonQuizCount("a", quiz, check), 4);
});

test("leckekvíz: keverés után is a helyes válasz a helyes", () => {
  for (let round = 0; round < 20; round += 1) {
    lessonQuizItems("a", quiz, []).forEach((item) => {
      const original = item.source;
      assert.equal(item.options[item.correct], original.options[original.correct]);
      assert.deepEqual([...item.options].sort(), [...original.options].sort());
    });
  }
});

test("leckekvíz: kérdés nélküli leckénél csak a felidéző kérdések maradnak", () => {
  const items = lessonQuizItems("nincs", quiz, check);
  assert.equal(items.length, 2);
  assert.ok(items.every((item) => item.kind === "recall"));
});

test("leckekvíz: minden valódi leckéhez van legalább két kérdés", () => {
  DATA.modules.flatMap((module) => module.lessons).forEach((lesson) => {
    assert.ok(lessonQuizCount(lesson.id, DATA.quiz, CONTENT[lesson.id]?.check) >= 2, lesson.id);
  });
});

test("leckekvíz eredménye", () => {
  assert.deepEqual(lessonQuizResult([{ correct: true }, { correct: false }, { correct: true }]), { score: 2, total: 3, wrong: 1, percent: 67 });
  assert.deepEqual(lessonQuizResult([]), { score: 0, total: 0, wrong: 0, percent: 0 });
});

test("review: tisztítás, hosszkorlát és üres szöveg", () => {
  const now = new Date("2026-11-29T10:00:00");
  const saved = saveLessonReview([], { id: "r1", lessonId: "a", text: "  A delta   nem irány.  " }, now);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].text, "A delta nem irány.");
  assert.equal(saveLessonReview(saved, { id: "r2", lessonId: "a", text: "   " }, now).length, 1);
  const long = saveLessonReview([], { id: "r3", lessonId: "a", text: "x".repeat(400) }, now);
  assert.equal(long[0].text.length, REVIEW_MAX_LENGTH);
});

test("review: ugyanazon a napon felülír, másnap újat nyit", () => {
  const first = saveLessonReview([], { id: "r1", lessonId: "a", text: "Első" }, new Date("2026-11-29T09:00:00"));
  const same = saveLessonReview(first, { id: "r2", lessonId: "a", text: "Javított" }, new Date("2026-11-29T18:00:00"));
  assert.equal(same.length, 1);
  assert.equal(same[0].text, "Javított");
  assert.equal(same[0].id, "r1");
  const next = saveLessonReview(same, { id: "r3", lessonId: "a", text: "Másnap" }, new Date("2026-11-30T09:00:00"));
  assert.equal(next.length, 2);
  assert.deepEqual(reviewsFor(next, "a").map((review) => review.text), ["Másnap", "Javított"]);
  assert.equal(todaysReview(next, "a", new Date("2026-11-30T20:00:00")).text, "Másnap");
  assert.equal(todaysReview(next, "a", new Date("2026-12-01T08:00:00")), null);
  assert.deepEqual(reviewsFor([null, { lessonId: "a" }, ...next], "b"), []);
});
