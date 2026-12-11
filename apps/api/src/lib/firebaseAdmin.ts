import fs from 'fs';
import path from 'path';
import type { App } from 'firebase-admin/app';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

export class FirebaseAdminRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FirebaseAdminRuntimeError';
  }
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
    throw new FirebaseAdminRuntimeError('Firebase projectId is not configured.');
  }
  return candidate;
}

async function loadFirebaseAdminSdk() {
  try {
    const [appMod, authMod] = await Promise.all([
      import('firebase-admin/app'),
      import('firebase-admin/auth'),
    ]);
    return { appMod, authMod };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'ERR_REQUIRE_ESM') {
      throw new FirebaseAdminRuntimeError(
        'Firebase Admin SDK requires Node.js 22.x (or >=20.19) to load jwks-rsa ESM dependencies.'
      );
    }
    throw new FirebaseAdminRuntimeError(
      err instanceof Error ? `Failed to initialize Firebase Admin SDK: ${err.message}` : 'Failed to initialize Firebase Admin SDK.'
    );
  }
}

export function setFirebaseTokenVerifierForTest(verifier: TokenVerifier | null): void {
  customVerifierForTest = verifier;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  if (customVerifierForTest) {
    return customVerifierForTest(idToken);
  }

  const { appMod, authMod } = await loadFirebaseAdminSdk();
  if (!cachedAdminApp) {
    const projectId = resolveFirebaseProjectId();
    cachedAdminApp = appMod.getApps().length > 0 ? appMod.getApp() : appMod.initializeApp({ projectId });
  }

  const decoded = await authMod.getAuth(cachedAdminApp).verifyIdToken(idToken);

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
