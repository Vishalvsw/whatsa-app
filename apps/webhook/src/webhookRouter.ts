import crypto from 'crypto';
import { Router } from 'express';
import { envConfig } from '../../api/src/config/env.ts';

export const webhookRouter = Router();

webhookRouter.get('/meta', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (!envConfig.metaWebhookVerifyToken) {
    res.status(503).json({
      error: 'META_WEBHOOK_VERIFY_TOKEN is not configured yet (Phase 3 WhatsApp Cloud API setup).',
    });
    return;
  }

  if (mode === 'subscribe' && token === envConfig.metaWebhookVerifyToken) {
    res.status(200).send(challenge);
    return;
  }
  res.status(403).json({ error: 'Webhook verification failed' });
});

webhookRouter.post('/meta', (req, res) => {
  const sigHeader = req.headers['x-hub-signature-256'];
  if (!envConfig.metaAppSecret) {
    res.status(503).json({
      error: 'META_APP_SECRET is not configured yet (Phase 3 WhatsApp Cloud API setup).',
    });
    return;
  }
  if (typeof sigHeader !== 'string' || !sigHeader.startsWith('sha256=')) {
    res.status(401).json({ error: 'Missing X-Hub-Signature-256 header' });
    return;
  }

  const rawBody = JSON.stringify(req.body || {});
  const expected =
    'sha256=' + crypto.createHmac('sha256', envConfig.metaAppSecret).update(rawBody).digest('hex');

  const a = Buffer.from(sigHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(401).json({ error: 'Invalid Meta webhook signature' });
    return;
  }

  res.status(200).json({ received: true });
});
