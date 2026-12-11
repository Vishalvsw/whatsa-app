import type { IncomingMessage, ServerResponse } from 'http';
import type { Express } from 'express';
import dotenv from 'dotenv';
import { createApiApp } from './createApp';

try {
  dotenv.config({ quiet: true });
} catch {
  // Environment variables are injected directly by Vercel in production
}

let cachedApp: Express | null = null;

function getApp(): Express {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const app = getApp();
    return app(req as never, res as never);
  } catch (err) {
    console.error('[VSW Vercel Handler Error]', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: 'Server initialization error.',
          code: 'SERVERLESS_INIT_ERROR',
        })
      );
    }
  }
}
