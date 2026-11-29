// Gyors témaváltó a menüsorban: világos (Papír) és sötét (Grafit) között vált, és elmenti a beállításokba.
// A „Rendszer szerint” beállításnál a gomb a rendszer aktuális módját mutatja, kattintásra kézi választás lesz belőle.
import { state, commit, onRender } from "../store.js";
import { $$ } from "../util.js";

const darkQuery = matchMedia("(prefers-color-scheme: dark)");
const isDark = () => state.settings.theme === "dark" || (state.settings.theme === "system" && darkQuery.matches);

function render() {
  const dark = isDark();
  $$("[data-theme-toggle]").forEach((button) => {
    button.setAttribute("aria-pressed", String(dark));
    button.title = dark ? "Váltás világos témára" : "Váltás sötét témára";
  });
}

export function initThemeToggle() {
  onRender(render);
  document.addEventListener("click", (event) => {
    if (!event.target.closest("[data-theme-toggle]")) return;
    state.settings.theme = isDark() ? "light" : "dark";
    commit(state.settings.theme === "dark" ? "Sötét téma bekapcsolva" : "Világos téma bekapcsolva");
  });
  darkQuery.addEventListener("change", render);
}
