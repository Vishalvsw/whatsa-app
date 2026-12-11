import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export const isServerlessRuntime = Boolean(
  process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
);

function tryReadWriteSecret(filePath: string): string | null {
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(filePath)) {
      const existing = fs.readFileSync(filePath, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(filePath, generated, { mode: 0o600 });
    return generated;
  } catch {
    return null;
  }
}

function loadOrCreateSessionSecret(): string {
  const envSecret = process.env.VSW_SESSION_SECRET || process.env.JWT_ACCESS_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  if (!isServerlessRuntime) {
    const localSecret = tryReadWriteSecret(path.resolve(process.cwd(), '.data/.session-secret'));
    if (localSecret) return localSecret;
  }

  const tmpSecret = tryReadWriteSecret(path.join(os.tmpdir(), 'vsw-session-secret'));
  if (tmpSecret) {
    if (isServerlessRuntime && process.env.NODE_ENV === 'production') {
      console.warn(
        '[VSW Auth] VSW_SESSION_SECRET is not set. Using ephemeral /tmp secret; set VSW_SESSION_SECRET in Vercel Environment Variables so sessions survive cold starts.'
      );
    }
    return tmpSecret;
  }

  return crypto.randomBytes(32).toString('hex');
}

function collectAllowedOrigins(): string[] {
  const origins = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:5173',
    'https://whatsa-app.vercel.app',
  ]);

  const rawList = [
    process.env.APP_URL,
    process.env.ALLOWED_ORIGINS,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
  ];

  for (const item of rawList) {
    if (!item || item === 'MY_APP_URL') continue;
    for (const part of item.split(',')) {
      const trimmed = part.trim().replace(/\/+$/, '');
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        origins.add(trimmed);
      }
    }
  }
  return Array.from(origins);
}

export const envConfig = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  isServerless: isServerlessRuntime,
  sessionSecret: loadOrCreateSessionSecret(),
  sessionCookieName: 'vsw_sid',
  sessionTtlMs: 7 * 24 * 60 * 60 * 1000,
  metaWebhookVerifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN || '',
  metaAppSecret: process.env.META_APP_SECRET || '',
  smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
  allowedOrigins: collectAllowedOrigins(),
};
