import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit2,
  Play,
  Plus,
  Repeat,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../lib/api';
import type {
  ContactItem,
  FollowUpSequenceItem,
  FollowUpStep,
  FollowUpTaskItem,
  FollowUpTaskListResponse,
  ReengagementLaunchResponse,
  WhatsAppTemplateItem,
} from '../types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const STATUS_FILTER_OPTIONS = [
  'ALL',
  'PENDING',
  'SENT',
  'COMPLETED',
  'SKIPPED_SUPPRESSED',
  'SKIPPED_NO_CONSENT',
  'CANCELLED',
] as const;

const TRIGGER_EVENTS = [
  { value: 'INCOMPLETE_ENQUIRY', label: 'Incomplete Enquiry' },
  { value: 'NEW_LEAD', label: 'New Inbound Lead' },
  { value: 'APPOINTMENT_NO_SHOW', label: 'Appointment No-Show' },
  { value: 'APPOINTMENT_COMPLETED', label: 'Post-Demo / Site Visit' },
  { value: 'COLD_REENGAGEMENT', label: 'Dormant Lead Re-engagement' },
];

const SEGMENTS = [
  { value: 'ALL_OPTED_IN', label: 'All Verified Opt-In Contacts' },
  { value: 'WARM_LEADS', label: 'Warm Leads' },
  { value: 'COLD_LEADS', label: 'Cold Leads' },
  { value: 'INCOMPLETE_ENQUIRIES', label: 'Incomplete Enquiries' },
  { value: 'TAG', label: 'Specific Contact Tag' },
];

function statusTextClass(status: FollowUpTaskItem['status']): string {
  switch (status) {
    case 'SENT':
    case 'COMPLETED':
      return 'text-emerald-700';
    case 'PENDING':
      return 'text-amber-700';
    case 'SKIPPED_SUPPRESSED':
    case 'SKIPPED_NO_CONSENT':
    case 'FAILED':
      return 'text-rose-700';
    default:
      return 'text-slate-500';
  }
}

function emptyStep(order: number): FollowUpStep {
  return {
    step_order: order,
    delay_hours: order === 1 ? 4 : 24,
    message_body: '',
    template_id: null,
    template_name: null,
    use_template_outside_24h: true,
  };
}

export function FollowUpsPage() {
  const qc = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Create reminder task modal
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [taskContactId, setTaskContactId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueAt, setTaskDueAt] = useState(() => {
    const dt = new Date(Date.now() + 2 * 3600 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [taskTemplateId, setTaskTemplateId] = useState('');
  const [taskMessage, setTaskMessage] = useState('');

  // Sequence editor modal
  const [seqDialogOpen, setSeqDialogOpen] = useState(false);
  const [editingSeq, setEditingSeq] = useState<FollowUpSequenceItem | null>(null);
  const [seqName, setSeqName] = useState('');
  const [seqDescription, setSeqDescription] = useState('');
  const [seqTrigger, setSeqTrigger] = useState('INCOMPLETE_ENQUIRY');
  const [seqSegment, setSeqSegment] = useState('INCOMPLETE_ENQUIRIES');
  const [seqRespect24h, setSeqRespect24h] = useState(true);
  const [seqRequireOptIn, setSeqRequireOptIn] = useState(true);
  const [seqSteps, setSeqSteps] = useState<FollowUpStep[]>([emptyStep(1)]);
  const [deleteSeqTarget, setDeleteSeqTarget] = useState<FollowUpSequenceItem | null>(null);

  // Re-engagement state
  const [reSegment, setReSegment] = useState('WARM_LEADS');
  const [reTag, setReTag] = useState('');
  const [reTemplateId, setReTemplateId] = useState('');
  const [reSequenceId, setReSequenceId] = useState('');
  const [reCustomPreview, setReCustomPreview] = useState('');
  const [reResult, setReResult] = useState<ReengagementLaunchResponse | null>(null);

  const tasksQuery = useQuery({
    queryKey: ['followup-tasks', statusFilter],
    queryFn: () => {
      const qs = statusFilter !== 'ALL' ? `?status=${encodeURIComponent(statusFilter)}` : '';
      return apiFetch<FollowUpTaskListResponse>(`/api/v1/followups/tasks${qs}`);
    },
  });

  const sequencesQuery = useQuery({
    queryKey: ['followup-sequences'],
    queryFn: () => apiFetch<FollowUpSequenceItem[]>('/api/v1/followups/sequences'),
  });

  const contactsQuery = useQuery({
    queryKey: ['contacts-for-followups'],
    queryFn: () => apiFetch<{ items: ContactItem[]; total: number }>('/api/v1/contacts'),
  });

  const templatesQuery = useQuery({
    queryKey: ['templates-for-followups'],
    queryFn: () => apiFetch<WhatsAppTemplateItem[]>('/api/v1/templates'),
  });

  const approvedTemplates = useMemo(
    () => (templatesQuery.data || []).filter((t) => t.approvalStatus === 'APPROVED'),
    [templatesQuery.data]
  );

  const selectedReTemplate = useMemo(
    () => approvedTemplates.find((t) => t.id === reTemplateId) || approvedTemplates[0] || null,
    [approvedTemplates, reTemplateId]
  );

  const createTaskMut = useMutation({
    mutationFn: () =>
      apiFetch<FollowUpTaskItem>('/api/v1/followups/tasks', {
        method: 'POST',
        body: JSON.stringify({
          contact_id: taskContactId,
          title: taskTitle.trim(),
          due_at: new Date(taskDueAt).toISOString(),
          template_id: taskTemplateId || null,
          message_body: taskMessage.trim(),
        }),
      }),
    onSuccess: () => {
      toast.success('Follow-up reminder scheduled');
      qc.invalidateQueries({ queryKey: ['followup-tasks'] });
      setTaskDialogOpen(false);
      setTaskTitle('');
      setTaskMessage('');
      setTaskTemplateId('');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to create follow-up task'),
  });

  const executeTaskMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<FollowUpTaskItem>(`/api/v1/followups/tasks/${id}/execute`, { method: 'POST' }),
    onSuccess: (task) => {
      qc.invalidateQueries({ queryKey: ['followup-tasks'] });
      if (task.status === 'SENT') {
        toast.success(`Follow-up sent to ${task.contact_name || task.contact_phone}`);
      } else {
        toast.warning(task.error_reason || `Task marked ${task.status}`);
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to execute task'),
  });

  const updateTaskStatusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: FollowUpTaskItem['status'] }) =>
      apiFetch<FollowUpTaskItem>(`/api/v1/followups/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      toast.success('Follow-up task updated');
      qc.invalidateQueries({ queryKey: ['followup-tasks'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update task'),
  });

  const processDueMut = useMutation({
    mutationFn: () =>
      apiFetch<FollowUpTaskListResponse>('/api/v1/followups/tasks/process-due', { method: 'POST' }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['followup-tasks'] });
      toast.success(
        `Processed due tasks · ${res.counts.sent} sent, ${res.counts.skipped} compliance-skipped`
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to process due tasks'),
  });

  const saveSeqMut = useMutation({
    mutationFn: async () => {
      const payload = {
        name: seqName.trim(),
        description: seqDescription.trim(),
        trigger_event: seqTrigger,
        target_segment: seqSegment,
        respect_24h_window: seqRespect24h,
        require_opt_in_outside_window: seqRequireOptIn,
        steps: seqSteps.map((s, idx) => ({
          ...s,
          step_order: idx + 1,
          template_name:
            s.template_id
              ? approvedTemplates.find((t) => t.id === s.template_id)?.name || s.template_name
              : null,
        })),
      };
      if (editingSeq) {
        return apiFetch<FollowUpSequenceItem>(`/api/v1/followups/sequences/${editingSeq.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<FollowUpSequenceItem>('/api/v1/followups/sequences', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      toast.success(editingSeq ? 'Follow-up sequence updated' : 'Follow-up sequence created');
      qc.invalidateQueries({ queryKey: ['followup-sequences'] });
      setSeqDialogOpen(false);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to save sequence'),
  });

  const toggleSeqActiveMut = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      apiFetch<FollowUpSequenceItem>(`/api/v1/followups/sequences/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active }),
      }),
    onSuccess: (seq) => {
      qc.invalidateQueries({ queryKey: ['followup-sequences'] });
      toast.success(`${seq.name} ${seq.is_active ? 'activated' : 'paused'}`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update sequence'),
  });

  const deleteSeqMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ ok: boolean }>(`/api/v1/followups/sequences/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Follow-up sequence removed');
      setDeleteSeqTarget(null);
      qc.invalidateQueries({ queryKey: ['followup-sequences'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to delete sequence'),
  });

  const launchReengagementMut = useMutation({
    mutationFn: () => {
      const effectiveTemplateId = selectedReTemplate?.id || '';
      return apiFetch<ReengagementLaunchResponse>('/api/v1/followups/reengagement', {
        method: 'POST',
        body: JSON.stringify({
          segment: reSegment,
          tag: reSegment === 'TAG' ? reTag.trim() : undefined,
          template_id: effectiveTemplateId,
          sequence_id: reSequenceId || undefined,
          message_preview: reCustomPreview.trim() || undefined,
        }),
      });
    },
    onSuccess: (res) => {
      setReResult(res);
      qc.invalidateQueries({ queryKey: ['followup-tasks'] });
      toast.success(
        `Re-engagement complete: ${res.queued_count} queued, ${res.skipped_suppressed_count} suppressed skipped`
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Re-engagement failed'),
  });

  function openNewSequence() {
    setEditingSeq(null);
    setSeqName('');
    setSeqDescription('');
    setSeqTrigger('INCOMPLETE_ENQUIRY');
    setSeqSegment('INCOMPLETE_ENQUIRIES');
    setSeqRespect24h(true);
    setSeqRequireOptIn(true);
    setSeqSteps([emptyStep(1)]);
    setSeqDialogOpen(true);
  }

  function openEditSequence(seq: FollowUpSequenceItem) {
    setEditingSeq(seq);
    setSeqName(seq.name);
    setSeqDescription(seq.description);
    setSeqTrigger(seq.trigger_event);
    setSeqSegment(seq.target_segment);
    setSeqRespect24h(seq.respect_24h_window);
    setSeqRequireOptIn(seq.require_opt_in_outside_window);
    setSeqSteps(seq.steps.length > 0 ? seq.steps.map((s) => ({ ...s })) : [emptyStep(1)]);
    setSeqDialogOpen(true);
  }

  const counts = tasksQuery.data?.counts ?? { pending: 0, sent: 0, completed: 0, skipped: 0 };
  const tasks = tasksQuery.data?.items ?? [];
  const sequences = sequencesQuery.data ?? [];
  const contacts = contactsQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Follow-up Automation
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Automated reminder queues, multi-step follow-up sequences, and opt-in compliant customer re-engagement.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            disabled={processDueMut.isPending}
            onClick={() => processDueMut.mutate()}
          >
            <Play className="w-4 h-4 mr-1.5 text-emerald-700" />
            {processDueMut.isPending ? 'Processing...' : 'Process Due Tasks'}
          </Button>
          <Button
            type="button"
            onClick={() => {
              if (!taskContactId && contacts.length > 0) setTaskContactId(contacts[0].id);
              setTaskDialogOpen(true);
            }}
            className="bg-[#16a34a] hover:bg-[#15803d] text-white"
          >
            <Plus className="w-4 h-4 mr-1.5" />
            Schedule Reminder
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pending Reminders</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {counts.pending}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Follow-ups Sent</span>
            <Send className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-emerald-700 tabular-nums">
            {counts.sent}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Completed</span>
            <CheckCircle2 className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-slate-900 tabular-nums">
            {counts.completed}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Compliance Skipped</span>
            <ShieldAlert className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-rose-700 tabular-nums">
            {counts.skipped}
          </div>
        </div>
      </div>

      <Tabs defaultValue="tasks" className="space-y-5">
        <TabsList>
          <TabsTrigger value="tasks">Follow-up Queue</TabsTrigger>
          <TabsTrigger value="sequences">Sequences ({sequences.length})</TabsTrigger>
          <TabsTrigger value="reengagement">Re-engagement Campaigns</TabsTrigger>
        </TabsList>

        {/* Tab 1: Follow-up Tasks */}
        <TabsContent value="tasks" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-medium text-slate-600">Status:</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white"
              >
                {STATUS_FILTER_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === 'ALL' ? 'All Statuses' : opt.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              {tasksQuery.data?.total ?? 0} follow-up record(s) · Enforces STOP suppression &amp; 24h Meta window
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {tasksQuery.isLoading ? (
              <div className="p-6 space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : tasksQuery.error ? (
              <div className="p-6 text-sm text-rose-700 bg-rose-50">
                {tasksQuery.error instanceof Error
                  ? tasksQuery.error.message
                  : 'Failed to load follow-up tasks.'}
              </div>
            ) : tasks.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Repeat className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-800">No follow-up tasks found</div>
                <p className="text-xs text-slate-500">
                  Schedule a follow-up reminder or launch a re-engagement campaign to populate the queue.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Contact</th>
                      <th className="py-2.5 px-4">Task &amp; Message</th>
                      <th className="py-2.5 px-4">Due At</th>
                      <th className="py-2.5 px-4">Status &amp; Guardrail</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {tasks.map((task) => (
                      <tr key={task.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">
                            {task.contact_name || 'Unnamed Contact'}
                          </div>
                          <div className="font-mono text-xs text-slate-500 tabular-nums">
                            {task.contact_phone || task.contact_id}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-md">
                          <div className="font-medium text-slate-900 text-xs">{task.title}</div>
                          <div className="text-xs text-slate-600 line-clamp-2 mt-0.5">
                            {task.message_body || 'No custom message body'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap">
                          {new Date(task.due_at).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <div className={`font-semibold ${statusTextClass(task.status)}`}>
                            {task.status.replace(/_/g, ' ')}
                          </div>
                          {task.error_reason && (
                            <div className="text-[11px] text-rose-600 mt-0.5 max-w-xs">
                              {task.error_reason}
                            </div>
                          )}
                          {!task.error_reason && (
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Mode: {task.delivery_mode.replace(/_/g, ' ')}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          {task.status === 'PENDING' && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={executeTaskMut.isPending}
                                onClick={() => executeTaskMut.mutate(task.id)}
                                className="h-7 text-xs"
                              >
                                <Send className="w-3 h-3 mr-1" />
                                Execute
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  updateTaskStatusMut.mutate({ id: task.id, status: 'COMPLETED' })
                                }
                                className="h-7 text-xs text-emerald-700"
                              >
                                Complete
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  updateTaskStatusMut.mutate({ id: task.id, status: 'CANCELLED' })
                                }
                                className="h-7 text-xs text-slate-500"
                              >
                                Cancel
                              </Button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>

        {/* Tab 2: Sequences */}
        <TabsContent value="sequences" className="space-y-4">
          <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl p-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Multi-Step Follow-up Sequences
              </h2>
              <p className="text-xs text-slate-500">
                Automate timed follow-ups for incomplete enquiries, new leads, and post-demo follow-ups.
              </p>
            </div>
            <Button
              type="button"
              onClick={openNewSequence}
              className="bg-[#16a34a] hover:bg-[#15803d] text-white"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              New Sequence
            </Button>
          </div>

          {sequencesQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-xl" />
              <Skeleton className="h-28 w-full rounded-xl" />
            </div>
          ) : sequences.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              No follow-up sequences configured yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {sequences.map((seq) => (
                <div
                  key={seq.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-base font-semibold text-slate-900">
                          {seq.name}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {seq.trigger_event.replace(/_/g, ' ')} · Target:{' '}
                          {seq.target_segment.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          toggleSeqActiveMut.mutate({ id: seq.id, is_active: !seq.is_active })
                        }
                        className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${
                          seq.is_active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                        }`}
                      >
                        {seq.is_active ? 'Active' : 'Paused'}
                      </button>
                    </div>
                    {seq.description && <p className="text-xs text-slate-600">{seq.description}</p>}

                    <div className="text-[11px] text-slate-500 pt-1">
                      {seq.respect_24h_window
                        ? 'Enforces 24h Meta customer-care window'
                        : 'Direct send mode'}{' '}
                      ·{' '}
                      {seq.require_opt_in_outside_window
                        ? 'Verified opt-in + template required outside 24h'
                        : 'Custom window rule'}
                    </div>
                  </div>

                  <div className="border-t border-slate-100 pt-3 space-y-2">
                    <div className="text-xs font-semibold text-slate-700">
                      Sequence Steps ({seq.steps.length})
                    </div>
                    <div className="space-y-1.5">
                      {seq.steps.map((st) => (
                        <div
                          key={st.step_order}
                          className="text-xs text-slate-600 flex items-start justify-between gap-3 py-1 border-b border-slate-50 last:border-0"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-semibold text-slate-900">
                              Step {st.step_order} (+{st.delay_hours}h):
                            </span>{' '}
                            <span>{st.message_body}</span>
                          </div>
                          {st.template_name && (
                            <span className="font-mono text-[11px] text-emerald-700 shrink-0">
                              {st.template_name}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditSequence(seq)}
                    >
                      <Edit2 className="w-3.5 h-3.5 mr-1" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-rose-600 hover:text-rose-700"
                      onClick={() => setDeleteSeqTarget(seq)}
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1" />
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tab 3: Re-engagement Campaigns */}
        <TabsContent value="reengagement" className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Launch Segmented Re-engagement Campaign
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Re-engage dormant or incomplete leads using only Meta-approved WhatsApp templates.
                </p>
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 flex items-start gap-2.5 text-xs text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong>Compliance Enforcement:</strong> Opted-out / STOP contacts are automatically suppressed.
                  Contacts without verified WhatsApp opt-in consent are skipped.
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Customer Segment
                  </label>
                  <select
                    value={reSegment}
                    onChange={(e) => setReSegment(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {SEGMENTS.map((seg) => (
                      <option key={seg.value} value={seg.value}>
                        {seg.label}
                      </option>
                    ))}
                  </select>
                </div>

                {reSegment === 'TAG' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Contact Tag Filter
                    </label>
                    <Input
                      value={reTag}
                      onChange={(e) => setReTag(e.target.value)}
                      placeholder="e.g. demo-requested, pricing"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Attach Follow-up Sequence (Optional)
                    </label>
                    <select
                      value={reSequenceId}
                      onChange={(e) => setReSequenceId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="">None (One-time campaign)</option>
                      {sequences.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Approved WhatsApp Template (Required)
                </label>
                {approvedTemplates.length === 0 ? (
                  <div className="p-3 border border-rose-200 bg-rose-50 rounded-lg text-xs text-rose-700">
                    No APPROVED templates found. Approve a template in the Templates screen before launching re-engagement.
                  </div>
                ) : (
                  <select
                    value={selectedReTemplate?.id || ''}
                    onChange={(e) => setReTemplateId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {approvedTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({tpl.category} · {tpl.language.toUpperCase()})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Custom Message Note / Preview Override (Optional)
                </label>
                <textarea
                  rows={3}
                  value={reCustomPreview}
                  onChange={(e) => setReCustomPreview(e.target.value)}
                  placeholder={selectedReTemplate?.bodyText || 'Uses approved template body text by default...'}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  type="button"
                  disabled={
                    launchReengagementMut.isPending ||
                    approvedTemplates.length === 0 ||
                    (reSegment === 'TAG' && !reTag.trim())
                  }
                  onClick={() => launchReengagementMut.mutate()}
                  className="bg-[#16a34a] hover:bg-[#15803d] text-white"
                >
                  <Send className="w-4 h-4 mr-1.5" />
                  {launchReengagementMut.isPending ? 'Dispatching...' : 'Launch Re-engagement'}
                </Button>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-slate-900">
                Compliance &amp; Dispatch Summary
              </h3>
              {selectedReTemplate && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Selected Template Body
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {selectedReTemplate.bodyText}
                  </p>
                </div>
              )}

              {reResult ? (
                <div className="space-y-3 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <div className="text-[11px] text-emerald-700">Dispatched</div>
                      <div className="font-mono text-lg font-bold text-emerald-800 tabular-nums">
                        {reResult.queued_count}
                      </div>
                    </div>
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg">
                      <div className="text-[11px] text-rose-700">Suppressed</div>
                      <div className="font-mono text-lg font-bold text-rose-800 tabular-nums">
                        {reResult.skipped_suppressed_count}
                      </div>
                    </div>
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                      <div className="text-[11px] text-amber-700">No Consent</div>
                      <div className="font-mono text-lg font-bold text-amber-800 tabular-nums">
                        {reResult.skipped_no_consent_count}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500">
                    Dispatched records have been logged to the Follow-up Queue above.
                  </p>
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg">
                  Select a segment and approved template to preview and launch your re-engagement campaign.
                </div>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Create Follow-Up Reminder Dialog */}
      <Dialog open={taskDialogOpen} onOpenChange={setTaskDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Follow-up Reminder</DialogTitle>
            <DialogDescription>
              Create a timed reminder or automated WhatsApp message for a CRM contact.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact</label>
              <select
                value={taskContactId}
                onChange={(e) => setTaskContactId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select contact...</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName || 'Unnamed'} · {c.phoneE164 || c.phoneRaw}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reminder Title</label>
              <Input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Call back regarding Annual Plan pricing"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Due Date &amp; Time</label>
                <Input
                  type="datetime-local"
                  value={taskDueAt}
                  onChange={(e) => setTaskDueAt(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Approved Template (If outside 24h)
                </label>
                <select
                  value={taskTemplateId}
                  onChange={(e) => setTaskTemplateId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">In-window free text only</option>
                  {approvedTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Follow-up Message</label>
              <textarea
                rows={3}
                value={taskMessage}
                onChange={(e) => setTaskMessage(e.target.value)}
                placeholder="Hi {{name}}, following up on your WhatsApp enquiry..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTaskDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!taskContactId || !taskTitle.trim() || createTaskMut.isPending}
              onClick={() => createTaskMut.mutate()}
              className="bg-[#16a34a] hover:bg-[#15803d] text-white"
            >
              {createTaskMut.isPending ? 'Saving...' : 'Create Reminder'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Sequence Editor Dialog */}
      <Dialog open={seqDialogOpen} onOpenChange={setSeqDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingSeq ? 'Edit Follow-up Sequence' : 'Create Follow-up Sequence'}</DialogTitle>
            <DialogDescription>
              Configure timed follow-up messages and WhatsApp 24-hour window compliance guardrails.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sequence Name</label>
                <Input
                  value={seqName}
                  onChange={(e) => setSeqName(e.target.value)}
                  placeholder="e.g. Incomplete Lead Nurture"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Trigger Event</label>
                <select
                  value={seqTrigger}
                  onChange={(e) => setSeqTrigger(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {TRIGGER_EVENTS.map((ev) => (
                    <option key={ev.value} value={ev.value}>
                      {ev.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Segment</label>
                <select
                  value={seqSegment}
                  onChange={(e) => setSeqSegment(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {SEGMENTS.map((seg) => (
                    <option key={seg.value} value={seg.value}>
                      {seg.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <Input
                  value={seqDescription}
                  onChange={(e) => setSeqDescription(e.target.value)}
                  placeholder="Optional internal note"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seqRespect24h}
                  onChange={(e) => setSeqRespect24h(e.target.checked)}
                />
                <span>Enforce 24-hour customer service window</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={seqRequireOptIn}
                  onChange={(e) => setSeqRequireOptIn(e.target.checked)}
                />
                <span>Require verified opt-in + approved template outside 24h</span>
              </label>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800">Sequence Steps</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setSeqSteps((prev) => [...prev, emptyStep(prev.length + 1)])}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Add Step
                </Button>
              </div>

              {seqSteps.map((st, idx) => (
                <div
                  key={idx}
                  className="p-3 border border-slate-200 rounded-lg space-y-2.5 bg-slate-50/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800">Step {idx + 1}</span>
                    {seqSteps.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSeqSteps((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Delay (Hours after trigger)
                      </label>
                      <Input
                        type="number"
                        min={1}
                        value={st.delay_hours}
                        onChange={(e) => {
                          const val = Math.max(1, Number(e.target.value) || 1);
                          setSeqSteps((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, delay_hours: val } : row))
                          );
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Fallback Approved Template
                      </label>
                      <select
                        value={st.template_id || ''}
                        onChange={(e) => {
                          const tid = e.target.value || null;
                          setSeqSteps((prev) =>
                            prev.map((row, i) => (i === idx ? { ...row, template_id: tid } : row))
                          );
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">None (only within 24h window)</option>
                        {approvedTemplates.map((tpl) => (
                          <option key={tpl.id} value={tpl.id}>
                            {tpl.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Message Body
                    </label>
                    <textarea
                      rows={2}
                      value={st.message_body}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSeqSteps((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, message_body: val } : row))
                        );
                      }}
                      placeholder="Hi {{name}}, would you like to book a quick demo this week?"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setSeqDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                !seqName.trim() ||
                seqSteps.some((s) => !s.message_body.trim()) ||
                saveSeqMut.isPending
              }
              onClick={() => saveSeqMut.mutate()}
              className="bg-[#16a34a] hover:bg-[#15803d] text-white"
            >
              {saveSeqMut.isPending ? 'Saving...' : 'Save Sequence'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Sequence Confirmation Dialog */}
      <Dialog open={Boolean(deleteSeqTarget)} onOpenChange={(o) => !o && setDeleteSeqTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Follow-up Sequence</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete &ldquo;{deleteSeqTarget?.name}&rdquo;? Existing queued tasks will remain in history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteSeqTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteSeqMut.isPending}
              onClick={() => deleteSeqTarget && deleteSeqMut.mutate(deleteSeqTarget.id)}
            >
              {deleteSeqMut.isPending ? 'Deleting...' : 'Delete Sequence'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
