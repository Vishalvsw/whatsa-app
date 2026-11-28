import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const SECRET_FILE = path.resolve(process.cwd(), '.data/.session-secret');

function loadOrCreateSessionSecret(): string {
  if (process.env.VSW_SESSION_SECRET && process.env.VSW_SESSION_SECRET.length >= 16) {
    return process.env.VSW_SESSION_SECRET;
  }
  const dir = path.dirname(SECRET_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { mode: 0o600 });
  return generated;
}

export const envConfig = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  sessionSecret: loadOrCreateSessionSecret(),
  sessionCookieName: 'vsw_sid',
  sessionTtlMs: 7 * 24 * 60 * 60 * 1000,
  metaWebhookVerifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN || '',
  metaAppSecret: process.env.META_APP_SECRET || '',
  smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
};
