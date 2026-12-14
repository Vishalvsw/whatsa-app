import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { MessageSquare, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { ContactDetailsPanel } from '../components/inbox/ContactDetailsPanel';
import { ConversationSidebar } from '../components/inbox/ConversationSidebar';
import { MessageComposer } from '../components/inbox/MessageComposer';
import { MessageThread } from '../components/inbox/MessageThread';
import {
  APPROVED_WHATSAPP_TEMPLATES,
  INITIAL_INBOX_CONVERSATIONS,
  TEAM_AGENTS,
} from '../components/inbox/mockInboxData';
import type {
  ApprovedTemplate,
  ConversationStatus,
  InboxAttachment,
  InboxConversation,
  InboxFilter,
  IndustryCategory,
  TeamAgent,
} from '../components/inbox/types';

interface InboxListResponse {
  conversations: InboxConversation[];
  teamAgents: TeamAgent[];
  approvedTemplates: ApprovedTemplate[];
  whatsappMode: 'MOCK' | 'LIVE';
  whatsappPhoneDisplay: string;
}

interface InboxMutationResponse {
  conversation: InboxConversation;
  optOutTriggered?: boolean;
  aiReplied?: boolean;
  escalated?: boolean;
}

const SAMPLE_INBOUND_PROMPTS = [
  'What are your school admission dates and timings?',
  'Can I get a 15% discount on annual cleaning package?',
  'STOP',
];

export function InboxPage() {
  const { user, activeWorkspace } = useAuth();
  const queryClient = useQueryClient();
  const currentUserName = user?.fullName || 'Rahul Sharma';
  const workspaceId = activeWorkspace?.id || 'ws_vsw_retail_hub';
  const queryKey = useMemo(() => ['inbox-conversations', workspaceId], [workspaceId]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'thread'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<InboxFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<IndustryCategory>('ALL');
  const [showDesktopInspector, setShowDesktopInspector] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const [inboundDialogOpen, setInboundDialogOpen] = useState(false);
  const [inboundDraft, setInboundDraft] = useState('');

  const { data } = useQuery<InboxListResponse>({
    queryKey,
    queryFn: () => apiFetch<InboxListResponse>('/api/v1/inbox/conversations'),
    staleTime: 10_000,
    retry: 1,
  });

  const conversations = data?.conversations ?? INITIAL_INBOX_CONVERSATIONS;
  const teamAgents = data?.teamAgents ?? TEAM_AGENTS;
  const approvedTemplates = data?.approvedTemplates ?? APPROVED_WHATSAPP_TEMPLATES;

  useEffect(() => {
    if (!conversations.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !conversations.some((c) => c.id === selectedId)) {
      setSelectedId(conversations[0].id);
    }
  }, [conversations, selectedId]);

  // Real-time Socket.IO subscription with capped reconnect attempts for serverless safety
  useEffect(() => {
    if (!workspaceId) return;
    const socket: Socket = io('/', {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      withCredentials: true,
      reconnectionAttempts: 2,
      reconnectionDelay: 1500,
    });

    socket.on('connect', () => {
      socket.emit('join-workspace', workspaceId);
    });

    socket.on('inbox:conversation-updated', () => {
      queryClient.invalidateQueries({ queryKey });
    });

    let failures = 0;
    socket.on('connect_error', () => {
      failures += 1;
      if (failures >= 2) {
        socket.disconnect();
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [workspaceId, queryClient, queryKey]);

  const upsertConversationInCache = (updated: InboxConversation) => {
    queryClient.setQueryData<InboxListResponse>(queryKey, (prev) => {
      if (!prev) return prev;
      const exists = prev.conversations.some((c) => c.id === updated.id);
      const nextList = exists
        ? prev.conversations.map((c) => (c.id === updated.id ? updated : c))
        : [updated, ...prev.conversations];
      return {
        ...prev,
        conversations: nextList,
      };
    });
  };

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId]
  );

  const markReadMutation = useMutation({
    mutationFn: (conversationId: string) =>
      apiFetch<InboxMutationResponse>(`/api/v1/inbox/conversations/${conversationId}/read`, {
        method: 'POST',
      }),
    onSuccess: (res) => upsertConversationInCache(res.conversation),
  });

  const takeoverMutation = useMutation({
    mutationFn: (conversationId: string) =>
      apiFetch<InboxMutationResponse>(`/api/v1/inbox/conversations/${conversationId}/takeover`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      upsertConversationInCache(res.conversation);
      toast.success(`Human takeover active — assigned to ${res.conversation.assignedAgent || currentUserName}`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to take over conversation'),
  });

  const handbackMutation = useMutation({
    mutationFn: (conversationId: string) =>
      apiFetch<InboxMutationResponse>(`/api/v1/inbox/conversations/${conversationId}/handback-ai`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      upsertConversationInCache(res.conversation);
      toast.info('Returned conversation to AI Receptionist');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to return chat to AI'),
  });

  const assignAgentMutation = useMutation({
    mutationFn: ({ conversationId, agentName }: { conversationId: string; agentName: string }) =>
      apiFetch<InboxMutationResponse>(`/api/v1/inbox/conversations/${conversationId}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({ agentName }),
      }),
    onSuccess: (res) => {
      upsertConversationInCache(res.conversation);
      toast.success(`Assigned to ${res.conversation.assignedAgent}`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to assign agent'),
  });

  const changeStatusMutation = useMutation({
    mutationFn: ({ conversationId, status }: { conversationId: string; status: ConversationStatus }) =>
      apiFetch<InboxMutationResponse>(`/api/v1/inbox/conversations/${conversationId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: (res) => {
      upsertConversationInCache(res.conversation);
      toast.success(`Conversation marked ${res.conversation.status.replace('_', ' ').toLowerCase()}`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update status'),
  });

  const sendMessageMutation = useMutation({
    mutationFn: ({
      conversationId,
      payload,
    }: {
      conversationId: string;
      payload: {
        mode: 'WHATSAPP' | 'NOTE';
        body: string;
        attachment?: InboxAttachment;
        templateName?: string;
      };
    }) =>
      apiFetch<InboxMutationResponse>(`/api/v1/inbox/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res, vars) => {
      upsertConversationInCache(res.conversation);
      if (vars.payload.mode === 'NOTE') {
        toast.success('Internal note added');
      } else if (vars.payload.templateName) {
        toast.success(`Template "${vars.payload.templateName}" dispatched`);
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to send message'),
  });

  const addTagMutation = useMutation({
    mutationFn: ({ conversationId, tag }: { conversationId: string; tag: string }) =>
      apiFetch<InboxMutationResponse>(`/api/v1/inbox/conversations/${conversationId}/tags`, {
        method: 'POST',
        body: JSON.stringify({ tag }),
      }),
    onSuccess: (res, vars) => {
      upsertConversationInCache(res.conversation);
      toast.success(`Tag "${vars.tag}" added`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to add tag'),
  });

  const removeTagMutation = useMutation({
    mutationFn: ({ conversationId, tag }: { conversationId: string; tag: string }) =>
      apiFetch<InboxMutationResponse>(
        `/api/v1/inbox/conversations/${conversationId}/tags/${encodeURIComponent(tag)}`,
        { method: 'DELETE' }
      ),
    onSuccess: (res) => upsertConversationInCache(res.conversation),
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to remove tag'),
  });

  const updateCrmNoteMutation = useMutation({
    mutationFn: ({ conversationId, crmNote }: { conversationId: string; crmNote: string }) =>
      apiFetch<InboxMutationResponse>(`/api/v1/inbox/conversations/${conversationId}/notes`, {
        method: 'PATCH',
        body: JSON.stringify({ crmNote }),
      }),
    onSuccess: (res) => {
      upsertConversationInCache(res.conversation);
      toast.success('Contact CRM note saved');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to save CRM note'),
  });

  const toggleConsentMutation = useMutation({
    mutationFn: (conversationId: string) =>
      apiFetch<InboxMutationResponse>(`/api/v1/inbox/conversations/${conversationId}/consent`, {
        method: 'PATCH',
      }),
    onSuccess: (res) => {
      upsertConversationInCache(res.conversation);
      const isWithdrawn = res.conversation.contact.consentStatus === 'WITHDRAWN';
      toast.info(
        isWithdrawn
          ? 'Contact marked opted-out (STOP). Outbound WhatsApp paused.'
          : 'Contact WhatsApp opt-in restored.'
      );
      queryClient.invalidateQueries({ queryKey: ['consent'] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update consent'),
  });

  const simulateInboundMutation = useMutation({
    mutationFn: ({ conversationId, text }: { conversationId: string; text: string }) =>
      apiFetch<InboxMutationResponse>('/api/v1/inbox/simulate-inbound', {
        method: 'POST',
        body: JSON.stringify({ conversationId, text }),
      }),
    onSuccess: (res) => {
      upsertConversationInCache(res.conversation);
      setInboundDialogOpen(false);
      setInboundDraft('');
      if (res.optOutTriggered) {
        toast.info('STOP opt-out keyword detected — contact suppressed & thread resolved.');
      } else if (res.escalated) {
        toast.warning('Inbound query escalated to Needs Human.');
      } else if (res.aiReplied) {
        toast.success('AI Receptionist responded from workspace Knowledge Base.');
      } else {
        toast.success('Inbound customer message logged.');
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Inbound simulation failed'),
  });

  const handleSelectConversation = (id: string) => {
    setSelectedId(id);
    setMobilePane('thread');
    const target = conversations.find((c) => c.id === id);
    if (target && target.unreadCount > 0) {
      upsertConversationInCache({ ...target, unreadCount: 0 });
      markReadMutation.mutate(id);
    }
  };

  const handleToggleInspector = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      setMobileSheetOpen(true);
    } else {
      setShowDesktopInspector((prev) => !prev);
    }
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setCategoryFilter('ALL');
  };

  const handleSimulateInboundSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConversation || !inboundDraft.trim() || simulateInboundMutation.isPending) return;
    simulateInboundMutation.mutate({
      conversationId: selectedConversation.id,
      text: inboundDraft.trim(),
    });
  };

  return (
    <div className="h-[calc(100dvh-10.25rem)] md:h-[calc(100dvh-7.5rem)] min-h-[540px] rounded-xl border border-slate-200 bg-white overflow-hidden flex">
      {/* Left: Conversation List Sidebar */}
      <section
        aria-label="Conversations list"
        className={`${
          mobilePane === 'list' ? 'flex' : 'hidden'
        } lg:flex flex-col w-full lg:w-[320px] xl:w-[340px] shrink-0 border-r border-slate-200 h-full`}
      >
        <ConversationSidebar
          conversations={conversations}
          selectedId={selectedId}
          searchQuery={searchQuery}
          statusFilter={statusFilter}
          categoryFilter={categoryFilter}
          currentUserName={currentUserName}
          onSelectConversation={handleSelectConversation}
          onSearchChange={setSearchQuery}
          onStatusFilterChange={setStatusFilter}
          onCategoryFilterChange={setCategoryFilter}
          onResetFilters={handleResetFilters}
        />
      </section>

      {/* Center: Active Message Thread + Composer */}
      <section
        aria-label="Active WhatsApp thread"
        className={`${
          mobilePane === 'thread' ? 'flex' : 'hidden'
        } lg:flex flex-1 min-w-0 flex-col h-full`}
      >
        {selectedConversation ? (
          <MessageThread
            conversation={selectedConversation}
            currentUserName={currentUserName}
            teamAgents={teamAgents}
            showDesktopInspector={showDesktopInspector}
            onBackToList={() => setMobilePane('list')}
            onToggleInspector={handleToggleInspector}
            onTakeOver={(id) => takeoverMutation.mutate(id)}
            onHandBackToAi={(id) => handbackMutation.mutate(id)}
            onAssignAgent={(conversationId, agentName) =>
              assignAgentMutation.mutate({ conversationId, agentName })
            }
            onChangeStatus={(conversationId, status) =>
              changeStatusMutation.mutate({ conversationId, status })
            }
            onOpenInboundTest={() => setInboundDialogOpen(true)}
          >
            <MessageComposer
              conversation={selectedConversation}
              approvedTemplates={approvedTemplates}
              onSendMessage={(conversationId, payload) =>
                sendMessageMutation.mutate({ conversationId, payload })
              }
            />
          </MessageThread>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#f8fafc]">
            <div className="w-12 h-12 rounded-full bg-white border border-slate-200 flex items-center justify-center text-slate-400 mb-3">
              <MessageSquare className="w-5 h-5" />
            </div>
            <h2 className="font-display font-bold text-base text-slate-900">
              Select a WhatsApp conversation
            </h2>
            <p className="text-xs text-slate-500 mt-1 max-w-sm">
              Pick any conversation from the sidebar to review AI Receptionist replies, take over manually, or send an approved WhatsApp message.
            </p>
          </div>
        )}
      </section>

      {/* Right: Desktop Contact Info Inspector (xl+ screens) */}
      {selectedConversation && showDesktopInspector && (
        <aside
          aria-label="Contact details"
          className="hidden xl:flex flex-col w-[310px] shrink-0 border-l border-slate-200 h-full"
        >
          <ContactDetailsPanel
            conversation={selectedConversation}
            onAddTag={(conversationId, tag) => addTagMutation.mutate({ conversationId, tag })}
            onRemoveTag={(conversationId, tag) => removeTagMutation.mutate({ conversationId, tag })}
            onUpdateCrmNote={(conversationId, crmNote) =>
              updateCrmNoteMutation.mutate({ conversationId, crmNote })
            }
            onToggleConsent={(id) => toggleConsentMutation.mutate(id)}
          />
        </aside>
      )}

      {/* Tablet & Mobile Contact Info Drawer (< xl screens) */}
      <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
        <SheetContent
          side="right"
          className="w-[90vw] max-w-[360px] p-0 flex flex-col gap-0"
        >
          <SheetHeader className="border-b border-slate-200 px-4 py-3.5 shrink-0">
            <SheetTitle className="font-display text-sm font-bold text-slate-900">
              Contact Details
            </SheetTitle>
          </SheetHeader>
          {selectedConversation && (
            <div className="flex-1 overflow-y-auto">
              <ContactDetailsPanel
                conversation={selectedConversation}
                onAddTag={(conversationId, tag) => addTagMutation.mutate({ conversationId, tag })}
                onRemoveTag={(conversationId, tag) => removeTagMutation.mutate({ conversationId, tag })}
                onUpdateCrmNote={(conversationId, crmNote) =>
                  updateCrmNoteMutation.mutate({ conversationId, crmNote })
                }
                onToggleConsent={(id) => toggleConsentMutation.mutate(id)}
              />
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Simulate Inbound Customer WhatsApp Reply Modal */}
      <Dialog open={inboundDialogOpen} onOpenChange={setInboundDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display text-base">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              Simulate Inbound Customer Reply
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Send a test customer message from{' '}
              <span className="font-medium text-slate-800">
                {selectedConversation?.contact.name}
              </span>{' '}
              through the backend webhook pipeline (STOP suppression, Automation escalation, and Gemini Knowledge Base AI Receptionist).
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSimulateInboundSubmit} className="space-y-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">
                Quick Test Prompts
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_INBOUND_PROMPTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setInboundDraft(preset)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-emerald-500 hover:bg-emerald-50 text-left"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              rows={3}
              required
              value={inboundDraft}
              onChange={(e) => setInboundDraft(e.target.value)}
              placeholder="Type a customer WhatsApp reply (e.g., admission timing question, price discount, or STOP)..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600"
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setInboundDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!inboundDraft.trim() || simulateInboundMutation.isPending}
                className="bg-[#16a34a] hover:bg-[#15803d] text-white"
              >
                <Send className="w-3.5 h-3.5" />
                {simulateInboundMutation.isPending ? 'Processing...' : 'Simulate Inbound'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
