import crypto from 'crypto';
import { Router } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { envConfig } from '../../api/src/config/env.ts';
import { processInboundWhatsAppMessage } from '../../api/src/lib/whatsappGateway.ts';
import { getDb, listWorkspaceIds, saveDb } from '../../../server/store';

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: { display_phone_number?: string; phone_number_id?: string };
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<{
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
          button?: { text?: string };
          interactive?: {
            type?: string;
            button_reply?: { id?: string; title?: string };
            list_reply?: { id?: string; title?: string; description?: string };
          };
        }>;
        statuses?: Array<{
          id?: string;
          status?: 'sent' | 'delivered' | 'read' | 'failed';
          recipient_id?: string;
          errors?: Array<{ title?: string; message?: string }>;
        }>;
      };
    }>;
  }>;
}

function resolveWorkspaceForPhoneId(phoneNumberId?: string, queryWorkspaceId?: string): string {
  if (phoneNumberId) {
    for (const wsId of listWorkspaceIds()) {
      const candidateDb = getDb(wsId);
      if (candidateDb.whatsappAccount.phoneNumberId === phoneNumberId) {
        return wsId;
      }
    }
  }
  return queryWorkspaceId || 'ws_vsw_retail_hub';
}

export function createWebhookRouter(io?: SocketIOServer) {
  const router = Router();

  router.get('/meta', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (!envConfig.metaWebhookVerifyToken) {
      res.status(503).json({
        error: 'META_WEBHOOK_VERIFY_TOKEN is not configured yet.',
      });
      return;
    }

    if (mode === 'subscribe' && token === envConfig.metaWebhookVerifyToken) {
      res.status(200).send(challenge);
      return;
    }
    res.status(403).json({ error: 'Webhook verification failed' });
  });

  router.post('/meta', async (req, res) => {
    const sigHeader = req.headers['x-hub-signature-256'];
    if (!envConfig.metaAppSecret) {
      res.status(503).json({
        error: 'META_APP_SECRET is not configured yet.',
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

    const payload = (req.body || {}) as MetaWebhookPayload;
    const fallbackWorkspaceId =
      typeof req.query.workspaceId === 'string' && req.query.workspaceId.trim()
        ? req.query.workspaceId.trim()
        : 'ws_vsw_retail_hub';

    let processedMessages = 0;
    let processedStatuses = 0;

    for (const entry of payload.entry || []) {
      for (const change of entry.changes || []) {
        const value = change.value;
        if (!value) continue;

        const workspaceId = resolveWorkspaceForPhoneId(
          value.metadata?.phone_number_id,
          fallbackWorkspaceId
        );

        const contactNames = new Map<string, string>();
        for (const c of value.contacts || []) {
          if (c.wa_id && c.profile?.name) {
            contactNames.set(c.wa_id, c.profile.name);
          }
        }

        for (const msg of value.messages || []) {
          const textBody =
            msg.text?.body ||
            msg.button?.text ||
            msg.interactive?.button_reply?.title ||
            msg.interactive?.list_reply?.title ||
            msg.interactive?.button_reply?.id ||
            msg.interactive?.list_reply?.id;
          if (!msg.from || !textBody) continue;
          const phoneRaw = msg.from.startsWith('+') ? msg.from : `+${msg.from}`;
          await processInboundWhatsAppMessage({
            workspaceId,
            phoneRaw,
            senderName: contactNames.get(msg.from),
            text: textBody,
            providerMessageId: msg.id,
            io,
          });
          processedMessages++;
        }

        if (value.statuses && value.statuses.length > 0) {
          const db = getDb(workspaceId);
          for (const st of value.statuses) {
            if (!st.id || !st.status) continue;
            const mapped =
              st.status === 'read'
                ? 'READ'
                : st.status === 'delivered'
                  ? 'DELIVERED'
                  : st.status === 'failed'
                    ? 'FAILED'
                    : 'SENT';

            for (const conv of db.conversations) {
              const target = conv.messages.find((m) => m.providerMessageId === st.id);
              if (target) {
                target.deliveryStatus = mapped;
                processedStatuses++;
              }
            }
          }
          if (processedStatuses > 0) {
            saveDb(workspaceId);
          }
        }
      }
    }

    res.status(200).json({
      received: true,
      processedMessages,
      processedStatuses,
    });
  });

  return router;
}

export const webhookRouter = createWebhookRouter();
