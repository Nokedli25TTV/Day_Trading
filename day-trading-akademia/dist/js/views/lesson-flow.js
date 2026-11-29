// Lecke végi menet: tovább a leckekvízre, a végén egy mondatos review és a következő lecke.
// A lecke nézetén belül marad, így nem kell visszalépni az áttekintésre.
import { DATA } from "../../data.js";
import { state, commit, onRender, recordActivity } from "../store.js";
import { allLessons, getLesson, isLessonComplete, toggleLessonComplete } from "../lessons.js";
import { quizCardId } from "../review-deck.js";
import { showView } from "../router.js";
import { lessonQuizItems, lessonQuizCount, lessonQuizResult, saveLessonReview, reviewsFor, todaysReview, REVIEW_MAX_LENGTH } from "../logic/lesson-flow.js";
import { recordMistake, setMistakeResolved } from "../logic/mistakes.js";
import { getActiveLessonId, openLesson } from "./lesson.js";
import { showLastPage } from "./lesson-player.js";
import { $, escapeHTML, formatInline, uid, localDateKey, addDays, formatDate } from "../util.js";

let flow = { lessonId: null, stage: "start", draft: null };

const nextLessonOf = (lesson) => allLessons[allLessons.indexOf(lesson) + 1];
const lastLessonAttempt = (lessonId) => [...state.quizAttempts].reverse().find((attempt) => attempt?.lessonId === lessonId);
const reducedMotion = () => document.body.classList.contains("reduce-motion") || matchMedia("(prefers-reduced-motion: reduce)").matches;

function startHTML(lesson) {
  const done = isLessonComplete(lesson.id);
  const next = nextLessonOf(lesson);
  const count = lessonQuizCount(lesson.id, DATA.quiz, lesson.check);
  const last = lastLessonAttempt(lesson.id);
  const review = reviewsFor(state.lessonReviews, lesson.id)[0];
  const lead = done
    ? (last ? `Legutóbbi leckekvíz: ${last.score} / ${last.total} helyes · ${formatDate(last.completedAt)}` : "Egy rövid kvízzel bármikor átismételheted.")
    : `${count} rövid kérdés ebből a leckéből. A kvíz végén a lecke kész lesz.`;
  const quizButton = count ? `<button class="${done && next ? "secondary-button" : "primary-button"}" type="button" data-flow="quiz">${done ? "Leckekvíz újra" : "Tovább a leckekvízhez →"}</button>` : "";
  // A fő lépés mindig elöl áll: kész leckénél a következő lecke, egyébként a kvíz.
  const actions = done
    ? (next ? `<button class="primary-button" type="button" data-flow="next">Következő lecke →</button>${quizButton}` : `${quizButton}<button class="text-button" type="button" data-view-target="attekintes">Vissza az áttekintéshez</button>`)
    : `${quizButton}<button class="text-button" type="button" data-flow="skip">${next ? "Kvíz nélkül kész, jöhet a következő" : "Kvíz nélkül kész"}</button>`;
  return `<p class="lesson-flow__label">A lecke vége</p>
    <h2>${done ? "Ezt a leckét már teljesítetted" : "Rögzítsd, amit olvastál"}</h2>
    <p class="lesson-flow__lead">${lead}</p>
    ${review ? `<blockquote class="lesson-flow__quote"><p>${escapeHTML(review.text)}</p><small>Saját review · ${formatDate(review.createdAt)}</small></blockquote>` : ""}
    <div class="lesson-flow__actions">${actions}</div>`;
}

function choiceHTML(item) {
  const right = flow.choice === item.correct;
  return `<h3 class="quiz-question" tabindex="-1">${escapeHTML(item.question)}</h3>
    <div class="quiz-options">${item.options.map((option, index) => {
      const className = !flow.answered ? "" : index === item.correct ? "correct" : flow.choice === index ? "wrong" : "";
      return `<button class="quiz-option ${className}" type="button" data-flow-option="${index}" ${flow.answered ? "disabled" : ""}><span>${String.fromCharCode(65 + index)}</span>${escapeHTML(option)}</button>`;
    }).join("")}</div>
    ${flow.answered ? `<div class="quiz-feedback ${right ? "" : "wrong"}"><strong>${right ? "Helyes gondolatmenet" : "Most még nem ez a legpontosabb"}</strong>${item.explanation ? `<p>${escapeHTML(item.explanation)}</p>` : ""}</div>
      <div class="quiz-next"><button class="primary-button" type="button" data-flow="advance">${flow.index === flow.items.length - 1 ? "Eredmény" : "Következő kérdés"}</button></div>` : ""}`;
}

function recallHTML(item) {
  return `<p class="review-card__source">Idézd fel a választ, csak utána fedd fel</p>
    <h3 class="quiz-question" tabindex="-1">${escapeHTML(item.question)}</h3>
    ${flow.revealed
      ? `<div class="review-card__answer">${formatInline(item.answer)}</div><div class="review-actions"><button class="secondary-button" type="button" data-flow-grade="wrong">Nem ment</button><button class="primary-button" type="button" data-flow-grade="right">Megvolt</button></div>`
      : '<div class="review-actions"><button class="primary-button" type="button" data-flow="reveal">Válasz mutatása</button></div>'}`;
}

function quizHTML() {
  const item = flow.items[flow.index];
  const ratio = (flow.index + Number(flow.answered || flow.revealed)) / flow.items.length;
  const score = flow.answers.filter((answer) => answer.correct).length;
  return `<div class="exam-topline"><span>Leckekvíz · ${flow.index + 1} / ${flow.items.length}</span><div class="meter"><span style="transform:scaleX(${ratio})"></span></div><span>${score} pont</span></div>
    ${item.kind === "choice" ? choiceHTML(item) : recallHTML(item)}`;
}

function reviewHTML(lesson) {
  const next = nextLessonOf(lesson);
  const saved = todaysReview(state.lessonReviews, lesson.id);
  const text = flow.draft ?? saved?.text ?? "";
  const result = flow.result;
  const title = !result ? "" : result.percent >= 80 ? "Stabil alapok" : result.percent >= 60 ? "Jó irány" : "Érdemes újraolvasni";
  const detail = !result ? "" : result.wrong ? `${result.wrong} kérdés bekerült a hibafüzetbe és a holnapi ismétlésbe.` : "Minden kérdés megvolt.";
  const head = result
    ? `<p class="quiz-result__count">${result.score} / ${result.total} helyes válasz</p><h2><span class="quiz-result__score">${result.percent}%</span> · ${title}</h2><p class="lesson-flow__lead">${detail}</p>`
    : `<p class="lesson-flow__label">Egy mondatos review</p><h2>${escapeHTML(lesson.title)}</h2>`;
  const nextButton = next
    ? `<button class="${saved ? "primary-button" : "text-button"}" type="button" data-flow="next">Következő lecke indítása →</button>`
    : '<button class="text-button" type="button" data-view-target="attekintes">Vissza az áttekintéshez</button>';
  return `${head}
    <form class="lesson-flow__form" data-flow-form novalidate>
      <label for="lesson-review-text">Egy mondat: mit értettél meg, és mi maradt kérdés?</label>
      <textarea id="lesson-review-text" name="text" rows="2" maxlength="${REVIEW_MAX_LENGTH}" placeholder="Például: a delta a kezdeményezőt mutatja, de a hatást még nem tudom megítélni.">${escapeHTML(text)}</textarea>
      ${saved ? `<p class="lesson-flow__saved">Mentve ma ${new Date(saved.updatedAt || saved.createdAt).toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit" })}-kor. Átírhatod, ha pontosítanál.</p>` : ""}
      <div class="lesson-flow__actions"><button class="${saved ? "secondary-button" : "primary-button"}" type="submit">${saved ? "Review frissítése" : "Review mentése"}</button>${nextButton}</div>
    </form>`;
}

function render() {
  const container = $("#lesson-flow");
  const lesson = getLesson(getActiveLessonId());
  if (!lesson) { container.innerHTML = ""; return; }
  if (flow.lessonId !== lesson.id) flow = { lessonId: lesson.id, stage: "start", draft: null };
  // Gépelés közben egy máshonnan jövő újrarajzolás ne vegye el a fókuszt.
  if (container.contains(document.activeElement) && document.activeElement.matches("textarea")) return;
  container.innerHTML = flow.stage === "quiz" ? quizHTML() : flow.stage === "review" ? reviewHTML(lesson) : startHTML(lesson);
}

function bringIntoView(focusSelector) {
  window.setTimeout(() => {
    const container = $("#lesson-flow");
    container.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
    container.querySelector(focusSelector)?.focus({ preventScroll: true });
  }, 60);
}

const focusIn = (selector) => $("#lesson-flow").querySelector(selector)?.focus({ preventScroll: true });

function startQuiz() {
  const lesson = getLesson(flow.lessonId);
  flow = { ...flow, stage: "quiz", items: lessonQuizItems(lesson.id, DATA.quiz, lesson.check), index: 0, answers: [], answered: false, choice: null, revealed: false, result: null, startedAt: new Date().toISOString() };
  render();
  bringIntoView(".quiz-question");
}

// A hibás válasz holnap visszajön az ismétlésben, és a hibafüzetbe kerül; a helyes lezárja a nyitott hibát.
function track(id, correct, mistake) {
  if (!correct) {
    state.reviews[id] = { box: 0, due: addDays(localDateKey(), 1) };
    state.mistakes = recordMistake(state.mistakes, { id, source: "lesson", lesson: flow.lessonId, ...mistake });
    return true;
  }
  if (state.mistakes[id] && !state.mistakes[id].resolvedAt) {
    state.mistakes = setMistakeResolved(state.mistakes, id, true);
    return true;
  }
  return false;
}

function answerChoice(choice) {
  const item = flow.items[flow.index];
  if (flow.answered || item?.kind !== "choice") return;
  const correct = choice === item.correct;
  flow.answered = true;
  flow.choice = choice;
  flow.answers.push({ question: item.question, lesson: flow.lessonId, correct });
  const changed = track(quizCardId(item.source), correct, { question: item.question, selectedAnswer: item.options[choice], correctAnswer: item.options[item.correct], explanation: item.explanation });
  if (changed) commit("Leckekvíz-válasz mentve"); else render();
  focusIn("[data-flow='advance']");
}

function gradeRecall(correct) {
  const item = flow.items[flow.index];
  if (!flow.revealed || item?.kind !== "recall") return;
  flow.answers.push({ question: item.question, lesson: flow.lessonId, correct });
  const changed = track(item.id, correct, { question: item.question, selectedAnswer: "Nem tudtam önállóan felidézni.", correctAnswer: item.answer, explanation: "A válasz bekerült az időzített ismétlésbe is." });
  if (changed) commit("Leckekvíz-válasz mentve");
  advance();
}

function advance() {
  flow.index += 1;
  flow.answered = false;
  flow.choice = null;
  flow.revealed = false;
  if (flow.index < flow.items.length) { render(); focusIn(".quiz-question"); return; }
  flow.result = lessonQuizResult(flow.answers);
  flow.stage = "review";
  state.quizAttempts.push({ id: uid(), kind: "lesson", lessonId: flow.lessonId, answers: flow.answers, ...flow.result, startedAt: flow.startedAt, completedAt: new Date().toISOString() });
  recordActivity();
  if (isLessonComplete(flow.lessonId)) commit("Leckekvíz mentve");
  else toggleLessonComplete(flow.lessonId, true);
  bringIntoView("textarea");
}

function goNext() {
  const next = nextLessonOf(getLesson(flow.lessonId));
  if (next) openLesson(next.id); else showView("attekintes");
}

function saveReview(form) {
  const text = form.elements.text.value;
  if (!text.trim()) { form.elements.text.focus(); return; }
  state.lessonReviews = saveLessonReview(state.lessonReviews, { id: uid(), lessonId: flow.lessonId, text });
  flow.draft = null;
  recordActivity();
  form.elements.text.blur();
  commit("Review mentve");
  focusIn("[data-flow='next']");
}

// Az áttekintés „Egy mondatos review” lépése ide vezet: megnyitja a leckét a review-nál.
function openReview(lessonId) {
  if (!openLesson(lessonId)) return;
  flow = { lessonId, stage: "review", draft: null, result: null };
  render();
  showLastPage();
  bringIntoView("textarea");
}

export function initLessonFlow() {
  onRender(render);
  const container = $("#lesson-flow");
  container.addEventListener("click", (event) => {
    const action = event.target.closest("[data-flow]")?.dataset.flow;
    const option = event.target.closest("[data-flow-option]");
    const grade = event.target.closest("[data-flow-grade]");
    if (option) answerChoice(Number(option.dataset.flowOption));
    else if (grade) gradeRecall(grade.dataset.flowGrade === "right");
    else if (action === "quiz") startQuiz();
    else if (action === "reveal") { flow.revealed = true; render(); focusIn("[data-flow-grade='right']"); }
    else if (action === "advance") advance();
    else if (action === "next") goNext();
    else if (action === "skip") { toggleLessonComplete(flow.lessonId, true); goNext(); }
  });
  container.addEventListener("input", (event) => { if (event.target.matches("textarea")) flow.draft = event.target.value; });
  container.addEventListener("submit", (event) => {
    event.preventDefault();
    saveReview(event.target);
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-lesson-review]");
    if (button) openReview(button.dataset.lessonReview);
  });
}
