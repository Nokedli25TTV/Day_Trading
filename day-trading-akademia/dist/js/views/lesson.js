// Lecke: a törzsanyag oldalakra bontva (bevezető, magyarázó részek, példa, hibák, összefoglalás, önellenőrzés,
// gyakorlat), kattintható fogalmak, saját jegyzet és teljesítés. A lapozást a lesson-player.js végzi.
import { save, refresh, onRender, recordActivity } from "../store.js";
import { getLesson, lessonStatus, isLessonComplete, ensureLessonProgress, toggleLessonComplete, STATUS_LABEL, LESSON_LABS } from "../lessons.js";
import { showView, getCurrentView, registerRoute, onViewLeave } from "../router.js";
import { linkTerms } from "../features/terms.js";
import { $, setText, escapeHTML, formatInline } from "../util.js";

let activeLessonId = null;
let returnView = "tananyag";
let noteTimer = null;
let pendingNote = null;

export const getActiveLessonId = () => activeLessonId;

function tableHTML(table) {
  if (!table) return "";
  return `<div class="table-wrap"><table><thead><tr>${table.head.map((cell) => `<th scope="col">${formatInline(cell)}</th>`).join("")}</tr></thead><tbody>${table.rows.map((row) => `<tr>${row.map((cell) => `<td>${formatInline(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}

// Megjelenítési sorrend egy blokkon belül: bevezető, táblázat, ábra, lista, törzsszöveg.
function blockHTML(block, usedTerms) {
  const text = (value) => linkTerms(formatInline(value), usedTerms);
  const paragraphs = (texts) => (texts || []).map((value) => `<p>${text(value)}</p>`).join("");
  const list = block.list ? `<ul>${block.list.map((item) => `<li>${text(item)}</li>`).join("")}</ul>` : "";
  const diagram = block.diagram ? `<figure class="diagram" data-diagram="${block.diagram}"><div class="diagram__canvas"></div>${block.diagramCaption ? `<figcaption>${escapeHTML(block.diagramCaption)}</figcaption>` : ""}</figure>` : "";
  return paragraphs(block.intro) + tableHTML(block.table) + diagram + list + paragraphs(block.body);
}

// A lecke oldalai sorrendben. kind: a fejléc jelvénye, title: a tartalomjegyzék és a folyamatsáv felirata.
// A fogalmak csak első előfordulásukkor lesznek kattinthatók, ezért az oldalak sorrendben, egy közös halmazzal készülnek.
function lessonPages(lesson) {
  const usedTerms = new Set();
  const status = lessonStatus(lesson.id);
  const pages = [{
    kind: "Bevezető",
    title: "Miről szól a lecke",
    html: `<p class="lesson-meta"><span>${lesson.week}. hét</span><span>${lesson.duration} perc</span><span class="is-${status}">${STATUS_LABEL[status]}</span></p>
      <h2>${escapeHTML(lesson.title)}</h2><p class="lesson-lead">${escapeHTML(lesson.summary)}</p>`,
  }];
  (lesson.sections || []).forEach((section) => pages.push({
    kind: "Magyarázat", title: section.title, html: `<h2>${escapeHTML(section.title)}</h2><div class="lesson-body">${blockHTML(section, usedTerms)}</div>`,
  }));
  if (lesson.example) pages.push({
    kind: "Kidolgozott példa", title: lesson.example.title,
    html: `<section class="worked"><p class="worked__label">Kidolgozott példa</p><h2>${escapeHTML(lesson.example.title)}</h2><div class="lesson-body">${blockHTML(lesson.example, usedTerms)}</div></section>`,
  });
  if (lesson.mistakes) pages.push({
    kind: "Tipikus hibák", title: "Amit kerülj", html: `<h2>Tipikus hibák</h2><ul class="mistakes">${lesson.mistakes.map((item) => `<li>${formatInline(item)}</li>`).join("")}</ul>`,
  });
  pages.push({
    kind: "Összefoglalás", title: lesson.sections ? "A lényeg" : "Kulcsgondolatok",
    html: `<h2>${lesson.sections ? "Összefoglalás" : "Kulcsgondolatok"}</h2><ol class="key-points">${lesson.keyPoints.map((point) => `<li><span>${escapeHTML(point)}</span></li>`).join("")}</ol>`,
  });
  if (lesson.check) pages.push({
    kind: "Önellenőrzés", title: "Ellenőrizd magad",
    html: `<h2>Ellenőrizd magad</h2><div class="self-check">${lesson.check.map((item) => `<details><summary>${escapeHTML(item.q)}</summary><p>${formatInline(item.a)}</p></details>`).join("")}</div>`,
  });
  pages.push({
    kind: "Gyakorlat", title: "Saját feladat",
    html: `<section class="exercise"><h2>Gyakorlat</h2><p>${escapeHTML(lesson.exercise)}</p></section><p class="source-tag">Forrás a saját anyagodból: ${escapeHTML(lesson.sourceTag)}</p>`,
  });
  return pages;
}

function renderLesson() {
  const lesson = getLesson(activeLessonId);
  if (!lesson) return;
  $("#lesson-content").innerHTML = lessonPages(lesson).map((page) => `<section class="lesson-page" data-page-kind="${escapeHTML(page.kind)}" data-page-title="${escapeHTML(page.title)}" hidden>${page.html}</section>`).join("");

  const lab = LESSON_LABS[lesson.id];
  const labLink = $("#lesson-lab");
  labLink.hidden = !lab;
  if (lab) { labLink.dataset.tab = `practice:${lab[0]}`; labLink.textContent = `Kipróbálom: ${lab[1]}`; }

  const complete = isLessonComplete(lesson.id);
  const button = $("#toggle-lesson-complete");
  button.textContent = complete ? "Visszajelölés folyamatbanra" : "Lecke teljesítése";
  button.classList.toggle("secondary-button", complete);
  button.classList.toggle("primary-button", !complete);
}

function flushNote() {
  clearTimeout(noteTimer);
  if (!pendingNote) return;
  ensureLessonProgress(pendingNote.id).note = pendingNote.value;
  pendingNote = null;
  save("Jegyzet mentve");
  setText("#lesson-note-status", "Jegyzet mentve ezen a böngészőn.");
}

export function openLesson(id, updateHash = true) {
  const lesson = getLesson(id);
  if (!lesson) return false;
  flushNote();
  if (getCurrentView() !== "lecke") returnView = getCurrentView();
  activeLessonId = id;
  const progress = ensureLessonProgress(id);
  progress.lastOpenedAt = new Date().toISOString();
  recordActivity();
  save();
  $("#lesson-note").value = progress.note || "";
  setText("#lesson-note-status", "A jegyzet automatikusan mentődik.");
  refresh();
  showView("lecke", { updateHash, title: lesson.title, eyebrow: `${lesson.globalIndex}. lecke · ${lesson.moduleTitle}`, hash: `#lecke/${lesson.id}`, nav: "tananyag" });
  return true;
}

export const closeLesson = () => showView(returnView);

export function initLesson() {
  registerRoute("lecke/", (id, updateHash) => openLesson(id, updateHash));
  onRender(renderLesson);
  onViewLeave(flushNote);
  window.addEventListener("pagehide", flushNote);

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-open-lesson]");
    if (button) openLesson(button.dataset.openLesson);
  });
  $("#lesson-back").addEventListener("click", closeLesson);
  $("#toggle-lesson-complete").addEventListener("click", () => activeLessonId && toggleLessonComplete(activeLessonId));
  $("#lesson-note").addEventListener("input", (event) => {
    if (!activeLessonId) return;
    clearTimeout(noteTimer);
    pendingNote = { id: activeLessonId, value: event.target.value };
    setText("#lesson-note-status", "Mentés…");
    noteTimer = window.setTimeout(flushNote, 350);
  });
}
