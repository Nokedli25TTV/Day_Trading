// A Firebase betöltése és a hálózati műveletek egy helyen.
// Az SDK csak akkor töltődik le (gstatic.com), amikor a szinkronra szükség van, így szinkron nélkül
// és net nélkül az oldal pontosan úgy működik, mint eddig.
import { FIREBASE_CONFIG } from "./firebase-config.js";

const SDK = "https://www.gstatic.com/firebasejs/13.3.0";
let ready = null;

export const syncConfigured = () => Boolean(FIREBASE_CONFIG?.apiKey && FIREBASE_CONFIG?.projectId && FIREBASE_CONFIG?.authDomain);

export function loadFirebase() {
  if (!syncConfigured()) return Promise.reject(new Error("A szinkron még nincs beállítva."));
  if (!ready) {
    ready = Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-auth.js`),
      import(`${SDK}/firebase-firestore.js`),
    ]).then(([appSdk, authSdk, storeSdk]) => {
      const app = appSdk.initializeApp(FIREBASE_CONFIG);
      // Memóriabeli gyorsítótár elég: a helyi igazság a localStorage, a feltöltetlen változást induláskor újra felismerjük.
      const db = storeSdk.initializeFirestore(app, { localCache: storeSdk.memoryLocalCache() });
      return { authSdk, storeSdk, auth: authSdk.getAuth(app), db };
    }).catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}

export async function signIn() {
  const { authSdk, auth } = await loadFirebase();
  const provider = new authSdk.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return (await authSdk.signInWithPopup(auth, provider)).user;
}

export async function signOutUser() {
  const { authSdk, auth } = await loadFirebase();
  await authSdk.signOut(auth);
}

// A tárolt bejelentkezés visszaállítása induláskor: egyszer szól, a felhasználóval vagy null-lal.
export async function currentUser() {
  const { authSdk, auth } = await loadFirebase();
  await auth.authStateReady();
  return auth.currentUser;
}

const areasRef = ({ storeSdk, db }, uid) => storeSdk.collection(db, "users", uid, "areas");

// Mindig a szerverről olvas: net nélkül hibát dob, és nem hiszi üresnek a felhőt egy üres gyorsítótár miatt.
export async function readAreas(uid) {
  const fb = await loadFirebase();
  const snapshot = await fb.storeSdk.getDocsFromServer(areasRef(fb, uid));
  return Object.fromEntries(snapshot.docs.map((entry) => [entry.id, entry.data()]));
}

export async function writeArea(uid, area, packed, device) {
  const fb = await loadFirebase();
  await fb.storeSdk.setDoc(fb.storeSdk.doc(fb.db, "users", uid, "areas", area), {
    json: packed.json,
    hash: packed.hash,
    bytes: packed.bytes,
    device,
    clientTime: new Date().toISOString(),
    updatedAt: fb.storeSdk.serverTimestamp(),
  });
}

// Élő figyelés a más eszközről érkező változásokra. A saját, még úton lévő írást és a gyorsítótárból
// jövő pillanatképet kihagyja: csak a szerver által megerősített adat számít.
export async function watchAreas(uid, onChange, onError) {
  const fb = await loadFirebase();
  return fb.storeSdk.onSnapshot(areasRef(fb, uid), (snapshot) => {
    if (snapshot.metadata.fromCache) return;
    const changed = snapshot.docChanges()
      .filter((change) => change.type !== "removed" && !change.doc.metadata.hasPendingWrites)
      .map((change) => [change.doc.id, change.doc.data()]);
    if (changed.length) onChange(Object.fromEntries(changed));
  }, onError);
}
