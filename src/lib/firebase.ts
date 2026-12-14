import { getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  serverTimestamp,
  setDoc,
  type Firestore,
  type FirestoreSettings,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

function createFirestoreClient(): Firestore {
  const settings: FirestoreSettings & { useFetchStreams?: boolean } = {
    experimentalAutoDetectLongPolling: true,
    ignoreUndefinedProperties: true,
    useFetchStreams: false,
  };
  try {
    return initializeFirestore(app, settings, firebaseConfig.firestoreDatabaseId);
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreClient();
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let connectionTestPromise: Promise<boolean> | null = null;

export function testFirestoreConnection(): Promise<boolean> {
  if (!connectionTestPromise) {
    connectionTestPromise = getDocFromServer(doc(db, 'test', 'connection'))
      .then(() => true)
      .catch((error) => {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error('Firestore client appears offline. Verify Firebase configuration.');
        }
        return false;
      });
  }
  return connectionTestPromise;
}

export async function signInWithGooglePopup() {
  let result;
  try {
    result = await signInWithPopup(auth, googleAuthProvider);
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      throw new Error(
        `Domain "${host}" is not authorized for Google Sign-In. Add "${host}" under Firebase Console → Authentication → Settings → Authorized domains (Project: ${firebaseConfig.projectId}), or sign in with your work email and password.`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Google Sign-In popup was blocked by your browser. Please allow popups and try again.');
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google Sign-In was cancelled before completion.');
    }
    throw err;
  }
  const fbUser = result.user;
  if (fbUser.emailVerified) {
    const publicPath = `users/${fbUser.uid}/public/profile`;
    const privatePath = `users/${fbUser.uid}/private/info`;
    try {
      const publicRef = doc(db, 'users', fbUser.uid, 'public', 'profile');
      const existingPub = await getDoc(publicRef);
      if (!existingPub.exists()) {
        await setDoc(publicRef, {
          uid: fbUser.uid,
          displayName: (fbUser.displayName || fbUser.email?.split('@')[0] || 'User').slice(0, 80),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      const privateRef = doc(db, 'users', fbUser.uid, 'private', 'info');
      const existingPriv = await getDoc(privateRef);
      if (!existingPriv.exists() && fbUser.email) {
        await setDoc(privateRef, {
          uid: fbUser.uid,
          email: fbUser.email.slice(0, 120),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${publicPath} | ${privatePath}`);
    }
  }
  return fbUser;
}

export async function signOutFirebase() {
  try {
    await signOut(auth);
  } catch {
    // Ignore if already signed out
  }
}
