import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
  onAuthStateChanged,
  type User
} from 'firebase/auth';
import { 
  getStorage, 
  ref, 
  uploadBytesResumable, 
  getDownloadURL 
} from 'firebase/storage';
import { 
  getFirestore, 
  initializeFirestore,
  setLogLevel,
  collection, 
  doc, 
  getDoc,
  getDocs, 
  setDoc, 
  deleteDoc, 
  onSnapshot, 
  query, 
  orderBy, 
  limit,
  getDocFromServer
} from 'firebase/firestore';
import { getMessaging, isSupported, type Messaging } from 'firebase/messaging';

// Suppress Firestore transient connection retry logs in console/error boundaries
try {
  setLogLevel('silent');
} catch (_) {}

const firebaseConfig = {
  apiKey: "AIzaSyB8or3ZTFZ3cJcEZxd1Mkwc6KzVdKfKW0w",
  authDomain: "my-portfolio-website-d9419.firebaseapp.com",
  projectId: "my-portfolio-website-d9419",
  storageBucket: "my-portfolio-website-d9419.firebasestorage.app",
  messagingSenderId: "255850470009",
  appId: "1:255850470009:web:a5462ac66b3b35284dd2a8",
  measurementId: "G-5ZNTBQ0XX8"
};

export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const storage = getStorage(app);

// Force HTTPS long-polling so Firestore connections remain reliable inside iframes, proxies, and restricted networks
export const db = (() => {
  try {
    return initializeFirestore(app, {
      experimentalForceLongPolling: true
    });
  } catch (_) {
    return getFirestore(app);
  }
})();

export async function getFirebaseMessaging(): Promise<Messaging | null> {
  if (typeof window === 'undefined') return null;
  try {
    const supported = await isSupported();
    if (!supported) return null;
    return getMessaging(app);
  } catch {
    return null;
  }
}

async function testConnection() {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      // Wait briefly and verify actual project/database reachability over HTTPS REST before reporting a config error
      await new Promise((resolve) => setTimeout(resolve, 1200));
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
        return;
      } catch (retryError) {
        if (!(retryError instanceof Error && retryError.message.includes('the client is offline'))) {
          return;
        }
      }

      try {
        const probeUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          firebaseConfig.projectId
        )}/databases/(default)/documents/test/connection?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
        const resp = await fetch(probeUrl, { method: 'GET', cache: 'no-store' });
        if (resp.status === 200 || resp.status === 403) {
          return;
        }
        if (resp.status === 404) {
          const body = await resp.json().catch(() => null);
          const msg = String(body?.error?.message || '');
          // A 404 for the specific test/connection document proves the (default) database IS reachable and configured
          if (msg.includes('test/connection')) {
            return;
          }
        }
      } catch {
        // Network error when reaching googleapis.com (e.g., offline or blocked network), not a config error
        return;
      }

      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  sendPasswordResetEmail,
  onAuthStateChanged,
  ref,
  uploadBytesResumable,
  getDownloadURL,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
  getDocFromServer,
  type User
};

