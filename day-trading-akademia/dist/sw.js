// Service worker: az oldal net nélkül is megnyílik.
// Stratégia: a saját fájlok hálózat-először töltődnek (mindig a friss verzió), és csak hiba esetén jön a tárolt másolat.
// Új fájl hozzáadásakor vedd fel az ASSETS listába: a tests/pwa.test.mjs ellenőrzi, hogy semmi nem maradt ki.

const CACHE = "tradecraft-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./data.js",
  "./content/index.js",
  "./content/01-alapmechanika.js",
  "./content/02-kontextus.js",
  "./content/03-kockazat.js",
  "./content/04-strategia.js",
  "./content/05-pszichologia.js",
  "./content/06-diligence.js",
  "./content/fogalomtar.js",
  "./css/tokens.css",
  "./css/base.css",
  "./css/layout.css",
  "./css/components.css",
  "./css/overview.css",
  "./css/lessons.css",
  "./css/lesson-flow.css",
  "./css/lesson-player.css",
  "./css/practice.css",
  "./css/exam.css",
  "./css/journal.css",
  "./css/features.css",
  "./css/lock.css",
  "./css/rulebook.css",
  "./css/tutorial.css",
  "./css/responsive.css",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./js/main.js",
  "./js/store.js",
  "./js/util.js",
  "./js/toast.js",
  "./js/tabs.js",
  "./js/router.js",
  "./js/lessons.js",
  "./js/labels.js",
  "./js/review-deck.js",
  "./js/charts.js",
  "./js/diagrams.js",
  "./js/lock/crypto.js",
  "./js/lock/unlock.js",
  "./js/logic/calc.js",
  "./js/logic/dates.js",
  "./js/logic/exam.js",
  "./js/logic/lesson-flow.js",
  "./js/logic/mistakes.js",
  "./js/logic/readiness.js",
  "./js/logic/review.js",
  "./js/logic/rulebook.js",
  "./js/logic/schedule.js",
  "./js/logic/search.js",
  "./js/logic/sync.js",
  "./js/features/attachments.js",
  "./js/features/backup.js",
  "./js/features/backup-format.js",
  "./js/features/idb.js",
  "./js/features/pwa.js",
  "./js/features/search.js",
  "./js/features/study-time.js",
  "./js/features/sync.js",
  "./js/features/terms.js",
  "./js/features/theme-toggle.js",
  "./js/features/tutorial.js",
  "./js/features/webmcp.js",
  "./js/features/zip.js",
  "./js/sync/engine.js",
  "./js/sync/firebase-config.js",
  "./js/sync/firebase.js",
  "./js/views/journal.js",
  "./js/views/labs.js",
  "./js/views/lesson.js",
  "./js/views/lesson-drawer.js",
  "./js/views/lesson-flow.js",
  "./js/views/lesson-player.js",
  "./js/views/library.js",
  "./js/views/overview.js",
  "./js/views/precheck.js",
  "./js/views/questions.js",
  "./js/views/quiz.js",
  "./js/views/exam.js",
  "./js/views/mistakes.js",
  "./js/views/readiness.js",
  "./js/views/review.js",
  "./js/views/rulebook.js",
  "./js/views/roadmap.js",
  "./js/views/settings.js",
  "./js/views/stats.js",
  "./js/views/weekly-review.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("tradecraft-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  const isFont = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (url.origin !== self.location.origin && !isFont) return;

  // A betűtípus ritkán változik: elég egyszer letölteni, utána a tárolt példány megy.
  if (isFont) {
    event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(request)) || fetch(request).then((response) => {
      cache.put(request, response.clone());
      return response;
    })));
    return;
  }

  // no-cache: a böngésző a szervernél ellenőrzi a fájlt (változatlannál 304, olcsó), így egy új közzététel azonnal látszik.
  const fresh = request.mode === "navigate" ? fetch(request.url, { cache: "no-cache" }) : fetch(request, { cache: "no-cache" });
  event.respondWith(
    fresh
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((cached) => cached || caches.match("./index.html"))),
  );
});
