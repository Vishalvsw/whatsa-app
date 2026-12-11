import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseAppletConfig from '../../../../firebase-applet-config.json' with { type: 'json' };

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

type TokenVerifier = (idToken: string) => Promise<VerifiedFirebaseUser>;

let customVerifierForTest: TokenVerifier | null = null;
let cachedAdminApp: App | null = null;

function resolveFirebaseProjectId(): string {
  const fromEnv = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
  const candidate = (fromEnv || firebaseAppletConfig.projectId || '').trim();
  if (!candidate || candidate === 'remixed-project-id') {
    throw new Error('Firebase projectId is not configured.');
  }
  return candidate;
}

function getFirebaseAdminApp(): App {
  if (cachedAdminApp) return cachedAdminApp;
  const projectId = resolveFirebaseProjectId();
  cachedAdminApp = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  return cachedAdminApp;
}

export function setFirebaseTokenVerifierForTest(verifier: TokenVerifier | null): void {
  customVerifierForTest = verifier;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  if (customVerifierForTest) {
    return customVerifierForTest(idToken);
  }

  const app = getFirebaseAdminApp();
  const decoded = await getAuth(app).verifyIdToken(idToken);

  if (!decoded.uid || !decoded.email) {
    throw new Error('Verified Firebase token is missing uid or email.');
  }

  return {
    uid: decoded.uid,
    email: decoded.email.trim().toLowerCase(),
    emailVerified: Boolean(decoded.email_verified),
    name: typeof decoded.name === 'string' ? decoded.name.trim() : undefined,
  };
}
