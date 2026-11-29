// Felhős szinkron számolása DOM, hálózat és állapot nélkül: az állapot területekre bontása,
// ujjlenyomat a változás felismeréséhez, és a döntés, hogy egy terület feltöltendő, letöltendő vagy azonos.
//
// Minden terület egy Firestore-dokumentum (users/{uid}/areas/{terület}) JSON-szövegként, így a dokumentum
// pontosan visszaolvasható, és egy terület legfeljebb ~1 MB lehet. A megjelenés (settings) eszközönként külön marad.

export const SYNC_AREAS = {
  profile: ["profile"],
  progress: ["progress", "activityDates", "studyLog"],
  practice: ["quizAttempts", "moduleExams", "mistakes", "reviews"],
  journal: ["journalEntries", "weeklyReviews", "questions", "lessonReviews"],
  readiness: ["readiness", "mocks", "rulebook", "preChecks"],
};

// A Firestore egy dokumentuma legfeljebb 1 MiB; ennyi alatt maradunk a metaadatokkal együtt.
export const AREA_MAX_BYTES = 900_000;

// Eszközhöz kötött profilmezők: minden mentésnél változnak, vagy csak az adott gépre vonatkoznak.
const LOCAL_PROFILE_FIELDS = ["updatedAt", "lastExportAt"];

// Kulcssorrendtől független JSON, hogy ugyanaz az adat mindig ugyanazt az ujjlenyomatot adja.
export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map((item) => (item === undefined ? "null" : stableStringify(item))).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

// FNV-1a 32 bites ujjlenyomat: nem titkosítás, csak gyors változásfigyelés.
export function fingerprint(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

// Egy terület adatai az állapotból, az eszközhöz kötött mezők nélkül.
export function areaData(state, area) {
  const data = {};
  SYNC_AREAS[area].forEach((field) => { data[field] = state[field]; });
  if (area === "profile" && data.profile) {
    data.profile = { ...data.profile };
    LOCAL_PROFILE_FIELDS.forEach((field) => delete data.profile[field]);
  }
  return data;
}

export function packArea(state, area) {
  const json = stableStringify(areaData(state, area));
  return { json, hash: fingerprint(json), bytes: new TextEncoder().encode(json).length };
}

// A letöltött terület visszaírása: a profil eszközhöz kötött mezői helyben maradnak.
export function applyArea(state, area, json) {
  const data = JSON.parse(json);
  const next = { ...state };
  SYNC_AREAS[area].forEach((field) => { if (field in data) next[field] = data[field]; });
  if (area === "profile") {
    next.profile = { ...data.profile };
    LOCAL_PROFILE_FIELDS.forEach((field) => { if (state.profile?.[field] !== undefined) next.profile[field] = state.profile[field]; });
  }
  return next;
}

// base: az utolsó közösen ismert ujjlenyomat (amit ez az eszköz utoljára fel- vagy letöltött).
// Ha mindkét oldal változott, a későbbi módosítás nyer.
export function decideArea({ local, remote, base, localTime = "", remoteTime = "" }) {
  if (!remote) return "push";
  if (local === remote) return "same";
  if (!base) return "conflict";
  if (remote === base) return "push";
  if (local === base) return "pull";
  return String(remoteTime) > String(localTime) ? "pull" : "push";
}

// Van-e bármi tanulási adat ezen az eszközön (az első bejelentkezésnél ettől függ, kell-e kérdezni).
export function hasLocalData(state) {
  return Object.keys(state.progress || {}).length > 0
    || (state.journalEntries || []).length > 0
    || (state.quizAttempts || []).length > 0
    || (state.lessonReviews || []).length > 0
    || (state.weeklyReviews || []).length > 0;
}
