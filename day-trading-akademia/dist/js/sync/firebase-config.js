// A Firebase webes beállítása (Project settings → Your apps → Web app).
// Ezek az értékek nem titkosak: minden látogató böngészője megkapja őket. A védelmet a Firestore szabályai
// (csak a bejelentkezett felhasználó a saját users/{uid} ágát) és a Google-bejelentkezés adják.
// null: a szinkron nincs beállítva, a felület ezt jelzi.
export const FIREBASE_CONFIG = null;
