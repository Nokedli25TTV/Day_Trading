// Beállítások ablak: profil, megjelenés, adatmentés, import és törlés.
import { state, replaceState, normalizeState, createDefaultState, commit, onRender } from "../store.js";
import { showToast } from "../toast.js";
import { showView, getCurrentView } from "../router.js";
import { exportBackup, exportJSON } from "../features/backup.js";
import { readBackupArchive } from "../features/backup-format.js";
import { clearAttachments, replaceAttachments } from "../features/attachments.js";
import { startTutorial } from "../features/tutorial.js";
import { syncState, stopSync } from "../sync/engine.js";
import { resetQuiz } from "./quiz.js";
import { resetReview } from "./review.js";
import { resetExam } from "./exam.js";
import { $, formObject } from "../util.js";

function applySettings() {
  document.body.classList.toggle("reduce-motion", Boolean(state.settings.reducedMotion));
  const theme = state.settings.theme;
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

function open() {
  const form = $("#settings-form");
  form.elements.experience.value = state.profile.experience;
  form.elements.dailyGoal.value = String(state.profile.dailyGoal);
  form.elements.dailyLimitR.value = String(state.profile.dailyLimitR);
  form.elements.startDate.value = state.profile.startDate;
  form.elements.theme.value = ["light", "dark"].includes(state.settings.theme) ? state.settings.theme : "system";
  form.elements.reducedMotion.checked = Boolean(state.settings.reducedMotion);
  $("#settings-dialog").showModal();
}

function submit(event) {
  event.preventDefault();
  const input = formObject(event.currentTarget);
  state.profile.experience = input.experience;
  state.profile.dailyGoal = Number(input.dailyGoal) || 30;
  state.profile.dailyLimitR = Number(input.dailyLimitR) > 0 ? Number(input.dailyLimitR) : 2;
  if (input.startDate) state.profile.startDate = input.startDate;
  state.settings.theme = input.theme;
  state.settings.reducedMotion = event.currentTarget.elements.reducedMotion.checked;
  commit("Beállítások mentve");
  $("#settings-dialog").close();
  showToast("A beállítások frissültek.");
}

// Csere után minden munkamenet-állapot (kvíz, ismétlés, nyitott lecke) is alaphelyzetbe kerül.
function swapState(next, message) {
  replaceState(next);
  resetReview();
  resetExam();
  commit(message);
  resetQuiz();
  if (getCurrentView() === "lecke") showView("tananyag");
  $("#settings-dialog").close();
}

async function importFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const zipped = file.name.toLowerCase().endsWith(".zip") || file.type === "application/zip";
    const restored = zipped ? await readBackupArchive(file) : { data: JSON.parse(await file.text()), attachments: [] };
    const parsed = restored.data;
    if (!parsed || typeof parsed !== "object" || !parsed.profile || !parsed.progress) throw new Error("A fájl nem érvényes TradeCraft mentés.");
    const next = normalizeState(parsed);
    if (!zipped) next.journalEntries.forEach((entry) => { entry.attachment = false; });
    const detail = zipped ? ` A csomag ${restored.attachments.length} képet tartalmaz.` : " A JSON nem tartalmaz képeket, ezért a jelenlegi képek törlődnek.";
    if (!confirm(`Az import felülírja a jelenlegi helyi adatokat.${detail} Folytatod?`)) return;
    await replaceAttachments(restored.attachments);
    swapState(next, "Import kész");
    showToast(zipped ? "A teljes mentés és a képek importálva." : "A JSON-adatok importálva.");
  } catch (error) {
    showToast(error.message || "Az import sikertelen.", true);
  } finally {
    event.target.value = "";
  }
}

function reset() {
  const synced = syncState().signedIn;
  const cloud = synced ? " A felhőben lévő mentés megmarad: a szinkron kikapcsol, és újra bejelentkezve visszatölthető." : " Exportált mentés nélkül nem vonható vissza.";
  if (!confirm(`Ez törli ezen az eszközön a haladást, jegyzeteket, kvízeket, naplót és a képernyőképeket.${cloud} Biztosan folytatod?`)) return;
  // A törlés csak erre az eszközre vonatkozik: előbb leválunk a felhőről, különben az üres állapot felülírná.
  if (synced) stopSync();
  clearAttachments().catch(() => {});
  swapState(createDefaultState(), "Adatok törölve");
  showToast("A helyi adatok törölve.");
}

export function initSettings() {
  onRender(applySettings);
  $("#settings-form").addEventListener("submit", submit);
  $("#export-data").addEventListener("click", exportBackup);
  $("#export-json").addEventListener("click", exportJSON);
  $("#export-from-journal").addEventListener("click", exportBackup);
  $("#tutorial-start").addEventListener("click", startTutorial);
  $("#import-data").addEventListener("change", importFile);
  $("#reset-data").addEventListener("click", reset);
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-open-settings]")) open();
    const close = event.target.closest("[data-close-dialog]");
    if (close) $(`#${close.dataset.closeDialog}`)?.close();
  });
  // Kattintás a párbeszédablakon kívülre: bezárás.
  document.querySelectorAll("dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  }));
}
