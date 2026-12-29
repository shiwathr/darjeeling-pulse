import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  increment,
  onSnapshot,
  query,
  orderBy,
  where,
  limit,
  Timestamp
} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js';

const TTL_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

// Normalize 127.0.0.1 to localhost for Firebase Auth popup compatibility
const standaloneUrl = new URL(window.location.href);
if (standaloneUrl.hostname === '127.0.0.1') {
  standaloneUrl.hostname = 'localhost';
  window.location.replace(standaloneUrl.toString());
}

let app = null;
let auth = null;
let db = null;
let unsubJunctions = null;
let unsubReports = null;
let unsubBlocked = null;
let unsubTrips = null;

// Privacy helper: round GPS coordinates to ~110 m (3 decimal places) for public road reports
function roundApproxCoord(val) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.round(val * 1000) / 1000;
}

// Privacy helper: expose only a short first name, never an email address
function safeDisplayName(user, fallback = 'Contributor') {
  const raw = String(user?.displayName || '').trim();
  if (!raw || raw.includes('@')) return fallback;
  return raw.split(/\s+/)[0].slice(0, 30) || fallback;
}

// Security helper: never log or surface personal emails, UIDs, or provider metadata
function handleFirestoreError(error, operationType, path) {
  const code = error?.code || 'firestore-error';
  const safeMsgMap = {
    'permission-denied': 'You do not have permission for this action.',
    'unauthenticated': 'Please sign in with Google to continue.',
    'unavailable': 'Network unavailable — please try again shortly.',
    'resource-exhausted': 'Too many requests right now — please wait a moment.',
    'already-exists': 'You have already submitted this action.'
  };
  const message = safeMsgMap[code] || 'Could not complete the request. Please try again.';
  console.warn(`Firestore ${operationType} failed (${code}) at ${path}`);
  const wrapped = new Error(message);
  wrapped.code = code;
  wrapped.operationType = operationType;
  throw wrapped;
}

async function initFirebase(callbacks = {}) {
  try {
    const res = await fetch('./firebase-applet-config.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('Could not load firebase-applet-config.json');
    const config = await res.json();

    app = initializeApp(config);
    auth = getAuth(app);
    db = getFirestore(app, config.firestoreDatabaseId);

    // Public read listeners (allowed by firestore.rules for shared community traffic data)
    subscribePublicData(callbacks);

    onAuthStateChanged(auth, (user) => {
      callbacks.onAuthChange?.(user);
    });

    return { ready: true, config };
  } catch (err) {
    console.warn('Firebase init skipped (offline or static preview):', err?.message || err);
    callbacks.onOffline?.(err);
    return { ready: false, error: err };
  }
}

function isNotExpired(item) {
  const cutoff = Date.now() - TTL_DAYS_MS;
  if (item.expiresAt && typeof item.expiresAt.toMillis === 'function') {
    return item.expiresAt.toMillis() > Date.now();
  }
  return (Number(item.createdAt) || 0) >= cutoff;
}

function subscribePublicData(callbacks) {
  if (!db) return;

  unsubJunctions?.();
  unsubReports?.();
  unsubBlocked?.();
  unsubTrips?.();

  unsubJunctions = onSnapshot(
    collection(db, 'junctions'),
    (snap) => {
      const items = [];
      snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
      callbacks.onJunctions?.(items);
    },
    (err) => {
      console.warn('Junctions listener error:', err?.code || err?.message);
    }
  );

  let recentReports = null;
  let openBlocks = [];
  const emitReports = () => {
    if (!recentReports) return;
    const seen = new Set(recentReports.map((r) => r.docId));
    const items = [...recentReports, ...openBlocks.filter((r) => !seen.has(r.docId))];
    items.sort((a, b) => b.createdAt - a.createdAt);
    callbacks.onReports?.(items);
  };

  const reportsQuery = query(
    collection(db, 'reports'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );
  unsubReports = onSnapshot(
    reportsQuery,
    (snap) => {
      // Offline start: keep the locally saved list instead of blanking it
      if (snap.empty && snap.metadata.fromCache) return;
      const items = [];
      snap.forEach((d) => {
        const data = { docId: d.id, ...d.data() };
        if (isNotExpired(data)) items.push(data);
      });
      recentReports = items;
      emitReports();
    },
    (err) => {
      console.warn('Reports listener error:', err?.code || err?.message);
    }
  );

  // Roads still blocked must stay visible even after 50 newer reports push them off the list above
  const blockedQuery = query(
    collection(db, 'reports'),
    where('status', '==', 'blocked'),
    where('resolved', '==', false),
    limit(50)
  );
  unsubBlocked = onSnapshot(
    blockedQuery,
    (snap) => {
      if (snap.empty && snap.metadata.fromCache) return;
      const items = [];
      snap.forEach((d) => {
        const data = { docId: d.id, ...d.data() };
        if (isNotExpired(data)) items.push(data);
      });
      openBlocks = items;
      emitReports();
    },
    (err) => {
      console.warn('Blocked roads listener error:', err?.code || err?.message);
    }
  );

  const tripsQuery = query(
    collection(db, 'trips'),
    orderBy('createdAt', 'desc'),
    limit(40)
  );
  unsubTrips = onSnapshot(
    tripsQuery,
    (snap) => {
      // Offline start: keep the locally saved list instead of blanking it
      if (snap.empty && snap.metadata.fromCache) return;
      const items = [];
      snap.forEach((d) => {
        const data = { docId: d.id, ...d.data() };
        if (isNotExpired(data)) items.push(data);
      });
      callbacks.onTrips?.(items);
    },
    (err) => {
      console.warn('Trips listener error:', err?.code || err?.message);
    }
  );
}

async function signInWithGoogle() {
  if (!auth) throw new Error('Firebase Auth is not initialized.');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  } catch (err) {
    const code = err?.code || '';
    const friendly =
      code === 'auth/unauthorized-domain'
        ? 'This domain is not yet authorized for Google Sign-In.'
        : code === 'auth/popup-blocked'
          ? 'Sign-in popup was blocked by your browser.'
          : code === 'auth/popup-closed-by-user'
            ? 'Sign-in window was closed before completing.'
            : code === 'auth/network-request-failed'
              ? 'Network error during sign-in. Check your connection.'
              : 'Google Sign-In failed. Please try again.';
    const wrapped = new Error(friendly);
    wrapped.code = code;
    wrapped.needsBrowserLink =
      window.self !== window.top ||
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain';
    wrapped.standaloneUrl = standaloneUrl.toString();
    throw wrapped;
  }
}

async function signOutUser() {
  if (!auth) return;
  await signOut(auth);
}

function getCurrentUser() {
  return auth?.currentUser || null;
}

async function ensureSignedIn() {
  const existing = getCurrentUser();
  if (existing) return existing;
  return signInWithGoogle();
}

async function saveReportAndJunction(reportPayload, junctionPayload) {
  if (!db) throw new Error('Database not ready.');
  const user = await ensureSignedIn();
  const now = Math.floor(Date.now());

  const reportData = {
    nodeId: String(reportPayload.nodeId).slice(0, 80),
    nodeName: String(reportPayload.nodeName).slice(0, 80),
    status: reportPayload.status,
    hazard: String(reportPayload.hazard || '').slice(0, 60),
    note: String(reportPayload.note || '').slice(0, 200),
    authorName: safeDisplayName(user, 'Contributor'),
    authorUid: user.uid,
    createdAt: now,
    expiresAt: Timestamp.fromMillis(now + TTL_DAYS_MS),
    votes: 1,
    resolved: false
  };

  const approxLat = roundApproxCoord(reportPayload.lat);
  const approxLng = roundApproxCoord(reportPayload.lng);
  if (approxLat !== null && approxLng !== null) {
    reportData.lat = approxLat;
    reportData.lng = approxLng;
  }

  let reportRef;
  try {
    reportRef = await addDoc(collection(db, 'reports'), reportData);
  } catch (err) {
    handleFirestoreError(err, 'create', 'reports');
  }

  return { docId: reportRef.id, ...reportData };
}

async function addJunction(junctionPayload) {
  if (!db) throw new Error('Database not ready.');
  const user = await ensureSignedIn();
  const safeId = String(junctionPayload.id)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

  const data = {
    id: safeId,
    name: String(junctionPayload.name).slice(0, 80),
    view: junctionPayload.view === 'district' ? 'district' : 'town',
    lat: Number(junctionPayload.lat),
    lng: Number(junctionPayload.lng),
    elevation: Number(junctionPayload.elevation) || 0,
    status: 'smooth',
    reporters: 1,
    alt: String(junctionPayload.alt || 'Community-contributed junction.').slice(0, 200),
    ownerUid: user.uid,
    updatedAt: Date.now()
  };

  try {
    await setDoc(doc(db, 'junctions', safeId), data);
    return data;
  } catch (err) {
    handleFirestoreError(err, 'create', `junctions/${safeId}`);
  }
}

async function confirmReport(docId) {
  if (!db || !docId) return;
  const user = await ensureSignedIn();
  const now = Math.floor(Date.now());
  const reportRef = doc(db, 'reports', docId);
  const confirmRef = doc(db, 'reports', docId, 'confirmations', user.uid);
  try {
    // Atomic batch enforces strictly one confirmation per user per report in firestore.rules
    const batch = writeBatch(db);
    batch.set(confirmRef, { createdAt: now });
    batch.update(reportRef, { votes: increment(1) });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, 'update', `reports/${docId}`);
  }
}

async function toggleResolveReport(docId, nextResolved) {
  if (!db || !docId) return;
  await ensureSignedIn();
  try {
    // Do NOT mutate /junctions status here — applySmartEstimates derives status from the newest open report
    await updateDoc(doc(db, 'reports', docId), { resolved: Boolean(nextResolved) });
  } catch (err) {
    handleFirestoreError(err, 'update', `reports/${docId}`);
  }
}

async function saveTripLog(tripPayload) {
  if (!db) throw new Error('Database not ready.');
  const user = await ensureSignedIn();
  const now = Math.floor(Date.now());
  const data = {
    fromId: String(tripPayload.fromId).slice(0, 80),
    fromName: String(tripPayload.fromName).slice(0, 80),
    toId: String(tripPayload.toId).slice(0, 80),
    toName: String(tripPayload.toName).slice(0, 80),
    startTime: Math.floor(Number(tripPayload.startTime)),
    endTime: Math.floor(Number(tripPayload.endTime)),
    status: tripPayload.status,
    note: String(tripPayload.note || '').slice(0, 160),
    authorName: safeDisplayName(user, 'Traveler'),
    authorUid: user.uid,
    createdAt: now,
    expiresAt: Timestamp.fromMillis(now + TTL_DAYS_MS)
  };

  try {
    const ref = await addDoc(collection(db, 'trips'), data);
    return { docId: ref.id, ...data };
  } catch (err) {
    handleFirestoreError(err, 'create', 'trips');
  }
}

async function deleteTripLog(docId) {
  if (!db || !docId) return;
  await ensureSignedIn();
  try {
    await deleteDoc(doc(db, 'trips', docId));
  } catch (err) {
    handleFirestoreError(err, 'delete', `trips/${docId}`);
  }
}

window.darjeelingFirebase = {
  initFirebase,
  signInWithGoogle,
  signOutUser,
  getCurrentUser,
  ensureSignedIn,
  saveReportAndJunction,
  saveTripLog,
  deleteTripLog,
  addJunction,
  confirmReport,
  toggleResolveReport,
  roundApproxCoord,
  safeDisplayName
};
