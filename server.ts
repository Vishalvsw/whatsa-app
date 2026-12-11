import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './apps/api/src/createApp';

dotenv.config();

async function startServer() {
  const httpServer = http.createServer();
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: { origin: true, credentials: true },
  });

  io.on('connection', (socket) => {
    socket.on('join-workspace', (workspaceId: string) => {
      if (typeof workspaceId === 'string' && /^[a-zA-Z0-9_-]{2,80}$/.test(workspaceId)) {
        socket.join(`workspace:${workspaceId}`);
      }
    });
  });

  const app = createApiApp({ io });

  // Attach Express app as HTTP request listener
  httpServer.on('request', app);

  // ── VITE / STATIC FRONTEND ──────────────────────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code.replace(
          /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?\}\);/,
          'let wsTransport = { async connect() {}, disconnect() {}, send() {} };'
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(3000, '0.0.0.0', () => {
    console.log('VSW Campaign AI listening on http://0.0.0.0:3000');
  });
}

startServer();
