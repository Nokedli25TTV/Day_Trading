// A Firebase webes beállítása (Project settings → Your apps → Web app, projekt: trading101-96cf2).
// Ezek az értékek nem titkosak: minden látogató böngészője megkapja őket. A védelmet a Firestore szabályai
// (csak a bejelentkezett felhasználó a saját users/{uid} ágát) és a Google-bejelentkezés adják.
// Az Analytics szándékosan nincs bekötve. null esetén a szinkron ki van kapcsolva, a felület ezt jelzi.
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAp6HzdtrvR2jjXJhfIpNUqZcGotPTBSEk",
  authDomain: "trading101-96cf2.firebaseapp.com",
  projectId: "trading101-96cf2",
  storageBucket: "trading101-96cf2.firebasestorage.app",
  messagingSenderId: "909116035897",
  appId: "1:909116035897:web:a1ed3d68217afdd3f2cee8",
};
