// Témapróba (ideiglenes): a ?temak=1 címmel megnyitva lebegő választó jelenik meg, amellyel a színváltozatok
// az igazi felületen, bármelyik nézetben összehasonlíthatók. Csak előnézet: a mentett beállítást nem módosítja.
// A döntés után a nyertes a css/tokens.css-be kerül, ez a modul és a css/theme-lab.css pedig törlendő.
import { onRender } from "../store.js";
import { escapeHTML } from "../util.js";

const STORAGE_KEY = "tradecraft-temaproba";

// A színminták sorrendje: háttér, felület, kiemelés, helyes/nyerő, hibás/vesztő.
const PALETTES = [
  { id: "papir", name: "Papír", mode: "light", note: "A mostani világos téma: hűvös, kékes fehér.",
    swatches: ["oklch(0.975 0.012 245)", "oklch(0.998 0.003 245)", "oklch(0.54 0.19 250)", "oklch(0.5 0.13 155)", "oklch(0.53 0.19 27)"] },
  { id: "krem", name: "Krém papír", mode: "light", palette: "krem", note: "Melegebb, tompább világos alap, kevésbé vakít. Ugyanaz a kék tinta.",
    swatches: ["oklch(0.94 0.014 80)", "oklch(0.972 0.01 80)", "oklch(0.5 0.16 255)", "oklch(0.48 0.12 155)", "oklch(0.51 0.18 27)"] },
  { id: "szurkulet", name: "Szürkület", mode: "dark", note: "A mostani sötét téma: lágy, kékes szürke.",
    swatches: ["oklch(0.275 0.025 255)", "oklch(0.325 0.028 255)", "oklch(0.76 0.12 264)", "oklch(0.78 0.14 155)", "oklch(0.76 0.14 27)"] },
  { id: "ejkek", name: "Éjkék", mode: "dark", palette: "ejkek", note: "Mély, majdnem fekete kék alap a papír-koncepció kék tintájával. A „mélyebb sötét mód” javaslatom.",
    swatches: ["oklch(0.17 0.02 260)", "oklch(0.215 0.024 260)", "oklch(0.72 0.13 258)", "oklch(0.76 0.14 155)", "oklch(0.72 0.15 27)"] },
  { id: "terminal", name: "Terminál", mode: "dark", palette: "terminal", note: "A beillesztett javaslat: antracit #0B0F17, #161B22 felületek, áttetsző keretek, cián kiemelés, smaragd zöld.",
    swatches: ["#0b0f17", "#161b22", "#06b6d4", "#10b981", "#f87171"] },
  { id: "grafit", name: "Grafit", mode: "dark", palette: "grafit", note: "Semleges sötétszürke, kékes árnyalat nélkül, indigó kiemeléssel.",
    swatches: ["oklch(0.2 0 0)", "oklch(0.245 0 0)", "oklch(0.74 0.12 280)", "oklch(0.76 0.14 155)", "oklch(0.73 0.15 27)"] },
];

let index = 0;
let box = null;

function remembered() {
  try { return sessionStorage.getItem(STORAGE_KEY); } catch { return null; }
}

function remember(id) {
  try { sessionStorage.setItem(STORAGE_KEY, id); } catch { /* privát ablakban nincs tároló: nem baj */ }
}

// A beállítások nézet minden újrarajzoláskor visszaállítja a mentett témát, ezért utána újra rátesszük a választottat.
function apply() {
  const choice = PALETTES[index];
  const root = document.documentElement;
  root.dataset.theme = choice.mode;
  if (choice.palette) root.dataset.palette = choice.palette;
  else delete root.dataset.palette;
}

function optionHTML(palette, position) {
  const group = position === 0 ? '<li class="theme-lab__group">Világos</li>' : position === 2 ? '<li class="theme-lab__group">Sötét</li>' : "";
  return `${group}<li><button class="theme-lab__option" type="button" data-lab-pick="${position}" aria-pressed="${position === index}">
    <span class="theme-lab__swatches" aria-hidden="true">${palette.swatches.map((color) => `<i style="background:${color}"></i>`).join("")}</span>
    <strong>${escapeHTML(palette.name)}${palette.palette ? "" : " (mostani)"}</strong><small>${escapeHTML(palette.note)}</small></button></li>`;
}

function render() {
  box.querySelector(".theme-lab__name").textContent = `${PALETTES[index].name} · ${index + 1}/${PALETTES.length}`;
  box.querySelector(".theme-lab__list").innerHTML = PALETTES.map(optionHTML).join("");
}

function pick(position) {
  index = (position + PALETTES.length) % PALETTES.length;
  remember(PALETTES[index].id);
  apply();
  render();
}

function setOpen(open) {
  box.querySelector(".theme-lab__panel").hidden = !open;
  box.querySelector(".theme-lab__toggle").setAttribute("aria-expanded", String(open));
}

function build() {
  box = document.createElement("section");
  box.className = "theme-lab";
  box.setAttribute("aria-label", "Témapróba");
  box.innerHTML = `<div class="theme-lab__panel" hidden>
      <p class="theme-lab__hint">Csak előnézet: a beállításaidat nem változtatja meg. Nézd meg több oldalon is (áttekintés, lecke, napló, statisztika), a ‹ › gombokkal gyorsan lapozhatsz.</p>
      <ul class="theme-lab__list"></ul>
      <a class="theme-lab__exit" href="./">Kilépés a témapróbából</a>
    </div>
    <div class="theme-lab__bar">
      <button class="theme-lab__step" type="button" data-lab-step="-1" aria-label="Előző téma">‹</button>
      <button class="theme-lab__toggle" type="button" aria-expanded="false"><span class="theme-lab__dot" aria-hidden="true"></span><span class="theme-lab__name"></span></button>
      <button class="theme-lab__step" type="button" data-lab-step="1" aria-label="Következő téma">›</button>
    </div>`;
  document.body.append(box);

  box.addEventListener("click", (event) => {
    const step = event.target.closest("[data-lab-step]");
    const option = event.target.closest("[data-lab-pick]");
    if (step) pick(index + Number(step.dataset.labStep));
    else if (option) pick(Number(option.dataset.labPick));
    else if (event.target.closest(".theme-lab__toggle")) setOpen(box.querySelector(".theme-lab__panel").hidden);
    else if (event.target.closest(".theme-lab__exit")) {
      event.preventDefault();
      try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* nincs tároló */ }
      location.href = `${location.pathname}${location.hash}`;
    }
  });
  box.addEventListener("keydown", (event) => {
    if (event.key === "Escape") { setOpen(false); box.querySelector(".theme-lab__toggle").focus(); }
  });
}

export function initThemeLab() {
  if (!new URLSearchParams(location.search).has("temak")) return;
  const saved = PALETTES.findIndex((palette) => palette.id === remembered());
  index = Math.max(saved, 0);
  build();
  render();
  apply();
  onRender(apply);
}
