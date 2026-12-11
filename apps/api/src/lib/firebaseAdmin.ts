import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

type TokenVerifier = (idToken: string) => Promise<VerifiedFirebaseUser>;

let customVerifierForTest: TokenVerifier | null = null;
let cachedAdminApp: App | null = null;

const DEFAULT_FIREBASE_PROJECT_ID = 'gen-lang-client-0321984845';

function readProjectIdFromAppletConfig(): string {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(import.meta.dirname || process.cwd(), '../../../../firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8')) as { projectId?: unknown };
        if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
          return parsed.projectId.trim();
        }
      }
    } catch {
      // Fall back to env or default projectId
    }
  }
  return '';
}

function resolveFirebaseProjectId(): string {
  const fromEnv = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID;
  const candidate = (fromEnv || readProjectIdFromAppletConfig() || DEFAULT_FIREBASE_PROJECT_ID).trim();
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
