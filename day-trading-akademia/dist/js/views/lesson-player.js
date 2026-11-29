// Lecke-lejátszó: a lecke oldalanként jelenik meg, felül folyamatsávval, alul Vissza/Következő gombbal,
// hogy ne kelljen hosszan görgetni. Az oldalakat a lesson.js rajzolja, az utolsó a lecke végi menet (#lesson-flow).
// Lapozás: gombok, ← → / Home / End billentyűk, telefonon oldalra húzás. Az oldal helyét a haladás megjegyzi.
import { state, save, onRender } from "../store.js";
import { allLessons, getLesson, isLessonComplete } from "../lessons.js";
import { showView, getCurrentView, onViewShown, onViewLeave } from "../router.js";
import { renderDiagrams } from "../diagrams.js";
import { getActiveLessonId, openLesson } from "./lesson.js";
import { $, $$, setText, setMeter, escapeHTML, debounce } from "../util.js";

let lessonId = null;
let index = 0;

const pages = () => [...$$("#lesson-content > .lesson-page"), $("#lesson-flow")];
const followingLesson = () => allLessons[allLessons.indexOf(getLesson(lessonId)) + 1];

// Befejezett leckét elölről kezd, egyébként ott folytatja, ahol abbahagytad.
function startPage(id) {
  const saved = Number(state.progress[id]?.page);
  return !isLessonComplete(id) && Number.isInteger(saved) && saved > 0 ? saved : 0;
}

function renderToc(list) {
  $("#lesson-toc").innerHTML = list.map((page, position) => {
    const current = position === index;
    return `<li><button class="toc-item${current ? " is-current" : ""}" type="button" data-page-jump="${position}"${current ? ' aria-current="step"' : ""}>
      <span class="toc-item__num">${position + 1}</span><span class="toc-item__text"><small>${escapeHTML(page.dataset.pageKind)}</small>${escapeHTML(page.dataset.pageTitle)}</span></button></li>`;
  }).join("");
}

function show(target, { scroll = true, focus = false, animate = scroll } = {}) {
  const list = pages();
  index = Math.max(0, Math.min(target, list.length - 1));
  list.forEach((page, position) => { page.hidden = position !== index; page.classList.remove("is-entering"); });
  const page = list[index];
  if (animate) page.classList.add("is-entering");
  const last = index === list.length - 1;
  setText("#player-count", `${index + 1} / ${list.length}`);
  setText("#player-step", page.dataset.pageTitle || "");
  setText("#player-kind", page.dataset.pageKind || "");
  setMeter("#player-meter", (index + 1) / list.length);
  $("#player-prev").disabled = index === 0;
  $("#player-next").textContent = !last ? "Következő" : followingLesson() ? "Következő lecke →" : "Vissza az áttekintéshez";
  renderToc(list);
  if (getCurrentView() === "lecke") renderDiagrams(page);
  if (scroll) window.scrollTo(0, 0);
  if (focus) $("#player-card").focus({ preventScroll: true });
  const progress = state.progress[lessonId];
  if (progress && progress.page !== index) {
    progress.page = index;
    save();
  }
}

export const showLastPage = () => show(pages().length - 1);

function next() {
  if (index < pages().length - 1) { show(index + 1, { focus: true }); return; }
  const following = followingLesson();
  if (following) openLesson(following.id);
  else showView("attekintes");
}

const previous = () => { if (index > 0) show(index - 1, { focus: true }); };

// Minden újrarajzolás után (a lesson.js újraépíti az oldalakat) visszaállítja a látható oldalt, görgetés nélkül.
function render() {
  const id = getActiveLessonId();
  const lesson = getLesson(id);
  if (!lesson) return;
  if (id !== lessonId) {
    lessonId = id;
    index = startPage(id);
  }
  setText("#player-lesson-title", lesson.title);
  show(index, { scroll: false });
}

const typing = (target) => target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']");

function onKey(event) {
  if (getCurrentView() !== "lecke" || event.altKey || event.ctrlKey || event.metaKey || typing(event.target) || document.querySelector("dialog[open]")) return;
  const actions = { ArrowRight: next, ArrowLeft: previous, Home: () => show(0, { focus: true }), End: () => show(pages().length - 1, { focus: true }) };
  if (!actions[event.key]) return;
  event.preventDefault();
  actions[event.key]();
}

// Telefonon oldalra húzással is lapoz; táblázatban és ábrán nem, mert ott a vízszintes görgetés a cél.
function initSwipe(card) {
  let start = null;
  card.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    start = event.touches.length === 1 && !event.target.closest(".table-wrap, .diagram, input, textarea, button, summary") ? { x: touch.clientX, y: touch.clientY } : null;
  }, { passive: true });
  card.addEventListener("touchend", (event) => {
    if (!start) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) (dx < 0 ? next : previous)();
  }, { passive: true });
}

export function initLessonPlayer() {
  onRender(render);
  $("#player-next").addEventListener("click", next);
  $("#player-prev").addEventListener("click", previous);
  document.addEventListener("keydown", onKey);
  initSwipe($("#player-card"));

  // Felugró panelek: jegyzet, tartalomjegyzék, a modul leckéi.
  document.addEventListener("click", (event) => {
    const opener = event.target.closest("[data-sheet-open]");
    if (opener) $(`#${opener.dataset.sheetOpen}`)?.showModal();
  });
  $("#lesson-toc").addEventListener("click", (event) => {
    const jump = event.target.closest("[data-page-jump]");
    if (!jump) return;
    $("#lesson-toc-sheet").close();
    show(Number(jump.dataset.pageJump), { focus: true });
  });
  onViewLeave(() => $$(".sheet[open]").forEach((sheet) => sheet.close()));
  onViewShown((view) => { if (view === "lecke") renderDiagrams(pages()[index]); });
  window.addEventListener("resize", debounce(() => { if (getCurrentView() === "lecke") renderDiagrams(pages()[index]); }, 150));
}
