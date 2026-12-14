import { Router } from 'express';
import { z } from 'zod';
import { BusinessTypeSchema } from '../../../../../packages/validation/index.ts';
import { getDb, saveDb, uid } from '../../../../../server/store';
import type { AutomationRuleRecord } from '../../../../../server/types';
import {
  requireAuth,
  requireWorkspaceAccess,
  type AuthenticatedRequest,
} from '../../middleware/security';

const CreateAutomationSchema = z.object({
  name: z.string().trim().min(2, 'Rule name must be at least 2 characters').max(120),
  description: z.string().trim().max(300).default(''),
  triggerType: z.enum(['KEYWORD', 'INBOUND_MESSAGE', 'NO_CONSENT_STOP', 'AFTER_HOURS']),
  keywords: z.array(z.string().trim().min(1).max(60)).max(25).default([]),
  targetCategory: BusinessTypeSchema.default('GENERAL'),
  actionType: z.enum(['AI_REPLY', 'SEND_TEMPLATE', 'ESCALATE_HUMAN', 'OPT_OUT']),
  templateName: z.string().trim().max(120).nullable().optional(),
  enabled: z.boolean().default(true),
});

const UpdateAutomationSchema = CreateAutomationSchema.partial();

export const automationRouter = Router();

automationRouter.get(
  '/',
  requireAuth,
  requireWorkspaceAccess('workspace:read'),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.workspaceId!;
    const db = getDb(wsId);
    res.json({
      items: db.automations,
      activeCount: db.automations.filter((a) => a.enabled).length,
      totalExecutions: db.automations.reduce((sum, a) => sum + (a.executionCount || 0), 0),
    });
  }
);

automationRouter.post(
  '/',
  requireAuth,
  requireWorkspaceAccess('campaigns:write'),
  (req: AuthenticatedRequest, res) => {
    const parsed = CreateAutomationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid automation rule' });
      return;
    }

    const wsId = req.workspaceId!;
    const db = getDb(wsId);
    const now = new Date().toISOString();

    const rule: AutomationRuleRecord = {
      id: uid('aut'),
      name: parsed.data.name,
      description: parsed.data.description,
      triggerType: parsed.data.triggerType,
      keywords: parsed.data.keywords.map((k) => k.toUpperCase()),
      targetCategory: parsed.data.targetCategory,
      actionType: parsed.data.actionType,
      templateName: parsed.data.templateName ?? null,
      enabled: parsed.data.enabled,
      executionCount: 0,
      lastTriggeredAt: null,
      createdAt: now,
      updatedAt: now,
    };

    db.automations.unshift(rule);
    saveDb(wsId);
    res.status(201).json(rule);
  }
);

automationRouter.patch(
  '/:id',
  requireAuth,
  requireWorkspaceAccess('campaigns:write'),
  (req: AuthenticatedRequest, res) => {
    const parsed = UpdateAutomationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid automation update' });
      return;
    }

    const wsId = req.workspaceId!;
    const db = getDb(wsId);
    const rule = db.automations.find((a) => a.id === req.params.id);
    if (!rule) {
      res.status(404).json({ error: 'Automation rule not found' });
      return;
    }

    if (parsed.data.name !== undefined) rule.name = parsed.data.name;
    if (parsed.data.description !== undefined) rule.description = parsed.data.description;
    if (parsed.data.triggerType !== undefined) rule.triggerType = parsed.data.triggerType;
    if (parsed.data.keywords !== undefined) {
      rule.keywords = parsed.data.keywords.map((k) => k.toUpperCase());
    }
    if (parsed.data.targetCategory !== undefined) rule.targetCategory = parsed.data.targetCategory;
    if (parsed.data.actionType !== undefined) rule.actionType = parsed.data.actionType;
    if (parsed.data.templateName !== undefined) rule.templateName = parsed.data.templateName;
    if (parsed.data.enabled !== undefined) rule.enabled = parsed.data.enabled;
    rule.updatedAt = new Date().toISOString();

    saveDb(wsId);
    res.json(rule);
  }
);

automationRouter.delete(
  '/:id',
  requireAuth,
  requireWorkspaceAccess('campaigns:write'),
  (req: AuthenticatedRequest, res) => {
    const wsId = req.workspaceId!;
    const db = getDb(wsId);
    const idx = db.automations.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Automation rule not found' });
      return;
    }

    db.automations.splice(idx, 1);
    saveDb(wsId);
    res.json({ ok: true });
  }
);
