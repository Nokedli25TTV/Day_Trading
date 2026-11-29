// A modul leckéi: lecke közben a lejátszó alsó sávjának rács gombja nyitja (felugró panel), pipákkal,
// hogy az áttekintés nélkül is át lehessen ugrani egy másik leckére.
import { DATA } from "../../data.js";
import { onRender } from "../store.js";
import { getLesson, isLessonComplete, getModuleStats } from "../lessons.js";
import { getActiveLessonId } from "./lesson.js";
import { $, escapeHTML } from "../util.js";

function drawerHTML(module, activeId) {
  const stats = getModuleStats(module);
  const rows = module.lessons.map((lesson) => {
    const done = isLessonComplete(lesson.id);
    const current = lesson.id === activeId;
    return `<li><button class="module-drawer__item${done ? " is-done" : ""}" type="button" data-open-lesson="${lesson.id}"${current ? ' aria-current="page"' : ""}>
      <span class="module-drawer__mark" aria-hidden="true">${done ? "✓" : ""}</span><span>${done ? '<span class="sr-only">Kész: </span>' : ""}${escapeHTML(lesson.title)}</span></button></li>`;
  }).join("");
  return `<p class="module-drawer__head"><span>${escapeHTML(module.number)}. modul · ${escapeHTML(module.shortTitle)}</span><small>${stats.completed}/${stats.total} kész</small></p>
    <ol class="module-drawer__list">${rows}</ol>`;
}

function render() {
  const lesson = getLesson(getActiveLessonId());
  const module = lesson && DATA.modules.find((entry) => entry.id === lesson.moduleId);
  $("#lesson-module-list").innerHTML = module ? drawerHTML(module, lesson.id) : "";
}

export function initLessonDrawer() {
  onRender(render);
  // Választás után a panel bezárul. A panel saját figyelője a dokumentumszintű leckenyitás előtt fut.
  $("#lesson-module-sheet").addEventListener("click", (event) => {
    if (event.target.closest("[data-open-lesson]")) event.currentTarget.close();
  });
}
