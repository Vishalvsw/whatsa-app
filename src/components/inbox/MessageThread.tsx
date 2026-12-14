import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  PanelRight,
  RotateCcw,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { TEAM_AGENTS } from './mockInboxData';
import type { ConversationStatus, InboxConversation, TeamAgent } from './types';

interface MessageThreadProps {
  conversation: InboxConversation;
  currentUserName: string;
  teamAgents?: TeamAgent[];
  showDesktopInspector: boolean;
  onBackToList: () => void;
  onToggleInspector: () => void;
  onTakeOver: (conversationId: string) => void;
  onHandBackToAi: (conversationId: string) => void;
  onAssignAgent: (conversationId: string, agentName: string) => void;
  onChangeStatus: (conversationId: string, status: ConversationStatus) => void;
  onOpenInboundTest?: () => void;
  children?: React.ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export function MessageThread({
  conversation,
  currentUserName,
  teamAgents,
  showDesktopInspector,
  onBackToList,
  onToggleInspector,
  onTakeOver,
  onHandBackToAi,
  onAssignAgent,
  onChangeStatus,
  onOpenInboundTest,
  children,
}: MessageThreadProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const { contact } = conversation;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [conversation.id, conversation.messages.length]);

  const activeAgents = teamAgents && teamAgents.length > 0 ? teamAgents : TEAM_AGENTS;
  const agentOptions = Array.from(
    new Set([currentUserName, ...activeAgents.map((a) => a.name)])
  ).filter(Boolean);

  const windowExpired = conversation.windowHoursRemaining <= 0;
  const windowCritical = !windowExpired && conversation.windowHoursRemaining <= 4;

  return (
    <div className="flex flex-col h-full bg-[#f8fafc] min-w-0">
      {/* Thread Header */}
      <header className="bg-white border-b border-slate-200 px-3 sm:px-5 py-3 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {/* Mobile Back Button */}
          <button
            type="button"
            onClick={onBackToList}
            aria-label="Back to conversations"
            className="lg:hidden h-11 w-11 -ml-1 inline-flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100 active:bg-slate-200 touch-manipulation shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="w-9 h-9 rounded-full bg-[#111526] text-white font-bold text-xs flex items-center justify-center shrink-0">
            {getInitials(contact.name)}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base text-slate-900 truncate">
                {contact.name}
              </h2>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline font-mono tabular-nums text-xs text-slate-500 shrink-0">
                {contact.phone}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 truncate mt-0.5">
              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium shrink-0">
                <MessageSquare className="w-3 h-3" />
                WhatsApp ({conversation.whatsappPhoneDisplay})
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1 font-mono tabular-nums shrink-0 ${
                  windowExpired
                    ? 'text-rose-600 font-semibold'
                    : windowCritical
                      ? 'text-amber-700 font-semibold'
                      : 'text-slate-600'
                }`}
              >
                <Clock className="w-3 h-3" />
                {windowExpired
                  ? '24h window closed'
                  : `${conversation.windowHoursRemaining.toFixed(1)}h care window`}
              </span>
            </div>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onOpenInboundTest && (
            <button
              type="button"
              onClick={onOpenInboundTest}
              title="Simulate incoming customer WhatsApp reply"
              className="hidden sm:inline-flex h-8 px-2.5 items-center gap-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              <span>Test Inbound</span>
            </button>
          )}

          <select
            value={conversation.status}
            onChange={(e) =>
              onChangeStatus(conversation.id, e.target.value as ConversationStatus)
            }
            aria-label="Conversation status"
            className="h-10 lg:h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-emerald-600"
          >
            <option value="NEEDS_HUMAN">Needs Human</option>
            <option value="AI_ACTIVE">AI Active</option>
            <option value="HUMAN_ACTIVE">Human Active</option>
            <option value="RESOLVED">Resolved</option>
          </select>

          <button
            type="button"
            onClick={onToggleInspector}
            aria-label={showDesktopInspector ? 'Hide contact details' : 'Show contact details'}
            title={showDesktopInspector ? 'Hide contact details' : 'Show contact details'}
            className={`h-10 w-10 lg:h-8 lg:w-auto lg:px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-medium transition-colors touch-manipulation shrink-0 ${
              showDesktopInspector
                ? 'border-slate-300 bg-slate-100 text-slate-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <PanelRight className="w-4 h-4" />
            <span className="hidden lg:inline">Contact</span>
          </button>
        </div>
      </header>

      {/* Human Takeover & Assignment Control Strip */}
      {conversation.status === 'RESOLVED' ? (
        <div className="bg-slate-100 border-b border-slate-200 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-slate-700 font-medium">
            <CheckCircle2 className="w-4 h-4 text-slate-500 shrink-0" />
            <span>
              Conversation resolved
              {conversation.assignedAgent ? ` · Handled by ${conversation.assignedAgent}` : ''}
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onChangeStatus(conversation.id, 'HUMAN_ACTIVE')}
            className="h-8 text-xs bg-white"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reopen Chat
          </Button>
        </div>
      ) : conversation.handlerMode === 'AI' ? (
        <div
          className={`border-b px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 ${
            conversation.status === 'NEEDS_HUMAN'
              ? 'bg-amber-50/90 border-amber-200/80'
              : 'bg-indigo-50/70 border-indigo-200/70'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            {conversation.status === 'NEEDS_HUMAN' ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            ) : (
              <Bot className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5 sm:mt-0" />
            )}
            <div className="min-w-0">
              <span
                className={`font-semibold ${
                  conversation.status === 'NEEDS_HUMAN' ? 'text-amber-950' : 'text-indigo-950'
                }`}
              >
                {conversation.status === 'NEEDS_HUMAN'
                  ? 'AI Escalated — Human Takeover Requested'
                  : 'AI Receptionist is actively responding'}
              </span>
              {conversation.handoffReason && (
                <span className="hidden md:inline text-amber-800 ml-1.5">
                  · {conversation.handoffReason}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              onClick={() => onTakeOver(conversation.id)}
              className="min-h-[38px] lg:min-h-[32px] px-3 bg-[#16a34a] hover:bg-[#15803d] text-white text-xs font-semibold"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Take Over from AI
            </Button>
          </div>
        </div>
      ) : (
        <div className="bg-emerald-50/70 border-b border-emerald-200/70 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-emerald-950">
            <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-semibold">Human Takeover Active</span>
            <span className="text-emerald-700 hidden sm:inline">· AI paused</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span className="hidden sm:inline text-[11px] font-medium">Assignee:</span>
              <select
                value={conversation.assignedAgent || currentUserName}
                onChange={(e) => onAssignAgent(conversation.id, e.target.value)}
                aria-label="Assign team agent"
                className="h-8 rounded-md border border-emerald-300/80 bg-white px-2 text-xs font-medium text-slate-800 outline-none focus:border-emerald-600"
              >
                {agentOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onHandBackToAi(conversation.id)}
              className="h-8 text-xs bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Bot className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Return to AI</span>
              <span className="sm:hidden">AI</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onChangeStatus(conversation.id, 'RESOLVED')}
              className="h-8 text-xs bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100/50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Resolve
            </Button>
          </div>
        </div>
      )}

      {/* Scrollable Message History */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-3">
        {conversation.messages.map((msg, idx) => {
          const prev = idx > 0 ? conversation.messages[idx - 1] : null;
          const showDateDivider = !prev || prev.dateGroup !== msg.dateGroup;

          return (
            <React.Fragment key={msg.id}>
              {showDateDivider && (
                <div className="flex items-center gap-3 py-1">
                  <div className="flex-1 h-px bg-slate-200" />
                  <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                    {msg.dateGroup}
                  </span>
                  <div className="flex-1 h-px bg-slate-200" />
                </div>
              )}

              {msg.direction === 'SYSTEM' ? (
                <div className="flex justify-center py-1">
                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-slate-200/70 px-3 py-1 text-[11px] text-slate-600 text-center max-w-lg">
                    <span>{msg.body}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">
                      {msg.timestamp}
                    </span>
                  </div>
                </div>
              ) : msg.direction === 'NOTE' ? (
                <div className="flex justify-end">
                  <div className="max-w-[88%] sm:max-w-[72%] rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-amber-950">
                    <div className="flex items-center justify-between gap-4 text-[11px] text-amber-800 mb-1">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Lock className="w-3 h-3" />
                        Internal Note · {msg.senderName}
                      </span>
                      <span className="font-mono tabular-nums">{msg.timestamp}</span>
                    </div>
                    <p className="text-[13px] leading-relaxed whitespace-pre-wrap">{msg.body}</p>
                  </div>
                </div>
              ) : msg.direction === 'INBOUND' ? (
                <div className="flex justify-start">
                  <div className="max-w-[88%] sm:max-w-[72%] rounded-2xl rounded-tl-sm bg-white border border-slate-200 px-3.5 py-2.5 text-slate-900">
                    <div className="text-[11px] font-semibold text-slate-500 mb-1">
                      {msg.senderName}
                    </div>
                    <p className="text-[13px] leading-relaxed whitespace-pre-wrap">{msg.body}</p>
                    <div className="mt-1.5 flex items-center justify-end gap-1.5 text-[10px] font-mono tabular-nums text-slate-400">
                      <span>{msg.timestamp}</span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <div
                    className={`max-w-[88%] sm:max-w-[72%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-white ${
                      msg.senderType === 'AI_RECEPTIONIST' ? 'bg-[#111526]' : 'bg-[#047857]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3 text-[11px] text-white/80 mb-1">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        {msg.senderType === 'AI_RECEPTIONIST' && <Bot className="w-3 h-3" />}
                        {msg.senderName}
                      </span>
                      {msg.templateName && (
                        <span className="font-mono text-[10px] text-white/70 truncate">
                          tpl:{msg.templateName}
                        </span>
                      )}
                    </div>

                    {msg.attachment && (
                      <div className="mb-2 flex items-center gap-2 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs">
                        {msg.attachment.type === 'PDF' ? (
                          <FileText className="w-4 h-4 shrink-0 text-emerald-200" />
                        ) : (
                          <ImageIcon className="w-4 h-4 shrink-0 text-emerald-200" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium">{msg.attachment.name}</div>
                          <div className="text-[10px] text-white/70 font-mono tabular-nums">
                            {msg.attachment.type} · {msg.attachment.sizeLabel}
                          </div>
                        </div>
                      </div>
                    )}

                    <p className="text-[13px] leading-relaxed whitespace-pre-wrap">{msg.body}</p>

                    <div className="mt-1.5 flex items-center justify-between gap-3 text-[10px] text-white/75">
                      {msg.kbSource ? (
                        <span className="truncate font-mono">KB: {msg.kbSource}</span>
                      ) : (
                        <span />
                      )}
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums shrink-0">
                        {msg.timestamp}
                        {msg.deliveryStatus === 'READ' ? (
                          <CheckCheck className="w-3.5 h-3.5 text-sky-300" />
                        ) : msg.deliveryStatus === 'DELIVERED' ? (
                          <CheckCheck className="w-3.5 h-3.5 text-white/75" />
                        ) : (
                          <Check className="w-3.5 h-3.5 text-white/75" />
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Composer Slot */}
      {children}
    </div>
  );
}
