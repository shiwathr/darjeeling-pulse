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

function handleFirestoreError(error, operationType, path) {
  const u = auth?.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid || null,
      email: u?.email || null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId || null,
      providerInfo: u?.providerData?.map((p) => ({
        providerId: p.providerId,
        email: p.email
      })) || []
    }
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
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
    console.warn('Firebase init skipped (offline or static preview):', err);
    callbacks.onOffline?.(err);
    return { ready: false, error: err };
  }
}

let unsubTrips = null;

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
      console.warn('Junctions listener error:', err.message);
      try { handleFirestoreError(err, 'list', 'junctions'); } catch {}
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
      console.warn('Reports listener error:', err.message);
      try { handleFirestoreError(err, 'list', 'reports'); } catch {}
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
      console.warn('Blocked roads listener error:', err.message);
      try { handleFirestoreError(err, 'list', 'reports'); } catch {}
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
      console.warn('Trips listener error:', err.message);
      try { handleFirestoreError(err, 'list', 'trips'); } catch {}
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
    const wrapped = new Error(err?.message || 'Google Sign-In failed');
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

  if (junctionPayload?.id) {
    const jRef = doc(db, 'junctions', junctionPayload.id);
    const jData = {
      id: junctionPayload.id,
      name: String(junctionPayload.name).slice(0, 80),
      view: junctionPayload.view === 'district' ? 'district' : 'town',
      lat: Number(junctionPayload.lat),
      lng: Number(junctionPayload.lng),
      elevation: Number(junctionPayload.elevation) || 0,
      status: reportPayload.status,
      reporters: 1,
      alt: String(junctionPayload.alt || 'Community junction').slice(0, 200),
      ownerUid: user.uid,
      updatedAt: now
    };
    try {
      await setDoc(jRef, jData, { merge: false });
    } catch (err) {
      // Existing junction owned by another user or already created: update status/reporters/updatedAt only
      try {
        await updateDoc(jRef, {
          status: reportPayload.status,
          reporters: increment(1),
          updatedAt: now
        });
      } catch (updateErr) {
        handleFirestoreError(updateErr, 'update', `junctions/${junctionPayload.id}`);
      }
    }
  }

  const reportData = {
    nodeId: String(reportPayload.nodeId).slice(0, 80),
    nodeName: String(reportPayload.nodeName).slice(0, 80),
    status: reportPayload.status,
    hazard: String(reportPayload.hazard || '').slice(0, 60),
    note: String(reportPayload.note || '').slice(0, 200),
    authorName: String(user.displayName || 'Contributor').slice(0, 60),
    authorUid: user.uid,
    createdAt: now,
    expiresAt: Timestamp.fromMillis(now + TTL_DAYS_MS),
    votes: 1,
    resolved: false
  };
  if (typeof reportPayload.lat === 'number' && typeof reportPayload.lng === 'number') {
    reportData.lat = reportPayload.lat;
    reportData.lng = reportPayload.lng;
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
  await ensureSignedIn();
  try {
    await updateDoc(doc(db, 'reports', docId), { votes: increment(1) });
  } catch (err) {
    handleFirestoreError(err, 'update', `reports/${docId}`);
  }
}

async function toggleResolveReport(docId, nextResolved, nodeId) {
  if (!db || !docId) return;
  await ensureSignedIn();
  try {
    await updateDoc(doc(db, 'reports', docId), { resolved: Boolean(nextResolved) });
  } catch (err) {
    handleFirestoreError(err, 'update', `reports/${docId}`);
  }
  if (nextResolved && nodeId) {
    try {
      await updateDoc(doc(db, 'junctions', nodeId), {
        status: 'smooth',
        updatedAt: Date.now()
      });
    } catch (err) {
      console.warn('Could not reset junction status:', err.message);
    }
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
    authorName: String(user.displayName || 'Traveler').slice(0, 60),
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
  toggleResolveReport
};
