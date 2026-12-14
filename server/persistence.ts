import fs from 'fs';
import os from 'os';
import path from 'path';
import type IORedis from 'ioredis';

export type PersistenceMode = 'vercel-kv-rest' | 'redis-url' | 'local-file' | 'ephemeral-tmp';

interface RegisteredStore {
  key: string;
  localFileName: string;
  readSeedOrLocal: () => string;
  applyRawJson: (raw: string) => void;
  getRawJson: () => string;
}

const stores = new Map<string, RegisteredStore>();
const dirtyKeys = new Set<string>();
const hydratedKeys = new Set<string>();
let hydratedOnce = false;
let redisClient: IORedis | null = null;
let redisUnavailable = false;

function getKvRestConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    return { url: url.replace(/\/+$/, ''), token };
  }
  return null;
}

async function getRedisClient(): Promise<IORedis | null> {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl || redisUnavailable) return null;
  if (!redisClient) {
    const { default: RedisCtor } = await import('ioredis');
    redisClient = new RedisCtor(redisUrl, {
      maxRetriesPerRequest: 2,
      connectTimeout: 3000,
      lazyConnect: true,
    });
    redisClient.on('error', (err) => {
      console.warn('[VSW Persistence] Redis error:', err.message);
    });
  }
  return redisClient;
}

export function getPersistenceStatus(): {
  mode: PersistenceMode;
  durable: boolean;
  isServerless: boolean;
} {
  const isServerless = Boolean(
    process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  if (getKvRestConfig()) {
    return { mode: 'vercel-kv-rest', durable: true, isServerless };
  }
  if (process.env.REDIS_URL && !redisUnavailable) {
    return { mode: 'redis-url', durable: true, isServerless };
  }
  if (isServerless) {
    return { mode: 'ephemeral-tmp', durable: false, isServerless };
  }
  return { mode: 'local-file', durable: true, isServerless };
}

export function resolveWritableDataPath(fileName: string): string {
  const projectDataFile = path.resolve(process.cwd(), '.data', fileName);
  const tmpDataFile = path.join(os.tmpdir(), 'vsw-data', fileName);
  const isServerless = Boolean(
    process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  if (isServerless) {
    return tmpDataFile;
  }
  try {
    const dir = path.dirname(projectDataFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return projectDataFile;
  } catch {
    return tmpDataFile;
  }
}

export function readProjectOrTmpFile(fileName: string): string | null {
  const isServerless = Boolean(
    process.env.VERCEL || process.env.VERCEL_ENV || process.env.AWS_LAMBDA_FUNCTION_NAME
  );
  const candidates = isServerless
    ? [path.join(os.tmpdir(), 'vsw-data', fileName)]
    : [path.resolve(process.cwd(), '.data', fileName), path.join(os.tmpdir(), 'vsw-data', fileName)];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.readFileSync(candidate, 'utf8');
      }
    } catch {
      // Ignore unreadable path
    }
  }
  return null;
}

export function writeLocalJsonSafe(fileName: string, rawJson: string): void {
  const target = resolveWritableDataPath(fileName);
  try {
    const dir = path.dirname(target);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(target, rawJson, 'utf8');
  } catch (err) {
    console.warn(`[VSW Persistence] Local write skipped for ${fileName}:`, err instanceof Error ? err.message : err);
  }
}

async function kvRestGet(key: string): Promise<string | null> {
  const cfg = getKvRestConfig();
  if (!cfg) return null;
  const res = await fetch(`${cfg.url}/get/${encodeURIComponent(key)}`, {
    headers: { Authorization: `Bearer ${cfg.token}` },
  });
  if (!res.ok) {
    throw new Error(`KV REST GET failed (${res.status})`);
  }
  const body = (await res.json()) as { result?: unknown };
  if (typeof body.result === 'string') return body.result;
  if (body.result && typeof body.result === 'object') return JSON.stringify(body.result);
  return null;
}

async function kvRestSet(key: string, value: string): Promise<void> {
  const cfg = getKvRestConfig();
  if (!cfg) return;
  const res = await fetch(`${cfg.url}/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(['SET', key, value]),
  });
  if (!res.ok) {
    throw new Error(`KV REST SET failed (${res.status})`);
  }
}

export function registerPersistentStore(store: RegisteredStore): void {
  stores.set(store.key, store);
}

export function isStoreRegistered(key: string): boolean {
  return stores.has(key);
}

export function markStoreDirty(key: string): void {
  dirtyKeys.add(key);
}

export async function ensureStoresHydrated(): Promise<void> {
  const status = getPersistenceStatus();
  const hasRemote = status.mode === 'vercel-kv-rest' || status.mode === 'redis-url';

  if (!hasRemote && hydratedOnce && Array.from(stores.keys()).every((k) => hydratedKeys.has(k))) {
    return;
  }

  for (const store of stores.values()) {
    if (!hasRemote && hydratedKeys.has(store.key)) continue;
    try {
      if (status.mode === 'vercel-kv-rest') {
        const remote = await kvRestGet(store.key);
        if (remote) {
          store.applyRawJson(remote);
        } else {
          const initial = store.readSeedOrLocal();
          store.applyRawJson(initial);
          await kvRestSet(store.key, initial);
        }
      } else if (status.mode === 'redis-url') {
        const client = await getRedisClient();
        if (client) {
          if (client.status === 'wait') {
            await client.connect();
          }
          const remote = await client.get(store.key);
          if (remote) {
            store.applyRawJson(remote);
          } else {
            const initial = store.readSeedOrLocal();
            store.applyRawJson(initial);
            await client.set(store.key, initial);
          }
        }
      } else {
        const local = store.readSeedOrLocal();
        store.applyRawJson(local);
      }
      hydratedKeys.add(store.key);
    } catch (err) {
      console.warn(
        `[VSW Persistence] Remote hydration failed for ${store.key}:`,
        err instanceof Error ? err.message : err
      );
      if (status.mode === 'redis-url') {
        redisUnavailable = true;
      }
    }
  }

  hydratedOnce = true;
}

export async function flushPersistentStores(): Promise<void> {
  if (dirtyKeys.size === 0) return;

  const status = getPersistenceStatus();
  const keysToFlush = Array.from(dirtyKeys);
  dirtyKeys.clear();

  for (const key of keysToFlush) {
    const store = stores.get(key);
    if (!store) continue;
    const raw = store.getRawJson();

    writeLocalJsonSafe(store.localFileName, raw);

    try {
      if (status.mode === 'vercel-kv-rest') {
        await kvRestSet(store.key, raw);
      } else if (status.mode === 'redis-url') {
        const client = await getRedisClient();
        if (client) {
          if (client.status === 'wait') {
            await client.connect();
          }
          await client.set(store.key, raw);
        }
      }
    } catch (err) {
      console.error(
        `[VSW Persistence] Failed to flush ${key} to ${status.mode}:`,
        err instanceof Error ? err.message : err
      );
    }
  }
}
