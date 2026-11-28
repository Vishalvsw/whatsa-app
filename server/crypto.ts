import crypto from 'crypto';

const ENCRYPTION_KEY_HEX =
  process.env.CREDENTIALS_ENCRYPTION_KEY ||
  '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const SESSION_SECRET =
  process.env.JWT_ACCESS_SECRET ||
  'dev_jwt_access_secret_replace_in_production_minimum_32_chars';

const WEBHOOK_SECRET =
  process.env.META_APP_SECRET || 'dev_meta_app_secret_for_webhook_hmac';

function getAesKey(): Buffer {
  const normalized = ENCRYPTION_KEY_HEX.replace(/[^0-9a-fA-F]/g, '').padEnd(64, '0').slice(0, 64);
  return Buffer.from(normalized, 'hex');
}

export function encryptCredential(plaintext: string): {
  encryptedPayload: string;
  iv: string;
  authTag: string;
  maskedHint: string;
} {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const trimmed = plaintext.trim();
  const maskedHint = trimmed.length > 4 ? `****${trimmed.slice(-4)}` : '****';
  return {
    encryptedPayload: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    maskedHint,
  };
}

export function decryptCredential(encryptedPayload: string, ivB64: string, authTagB64: string): string {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getAesKey(),
    Buffer.from(ivB64, 'base64')
  );
  decipher.setAuthTag(Buffer.from(authTagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedPayload, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function signWebhookPayload(rawJson: string): string {
  const digest = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawJson).digest('hex');
  return `sha256=${digest}`;
}

export function verifyWebhookSignature(rawJson: string, headerValue: string | undefined): boolean {
  if (!headerValue || !headerValue.startsWith('sha256=')) {
    return false;
  }
  const expected = signWebhookPayload(rawJson);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(headerValue, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

export interface SessionPayload {
  userId: string;
  email: string;
  exp: number;
}

export function signSessionToken(userId: string, email: string): string {
  const payload: SessionPayload = {
    userId,
    email,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}
