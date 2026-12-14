import React from 'react';
import { Bot, CheckCircle2, MessageSquare, Search, UserCheck, AlertCircle, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { CATEGORY_LABELS } from './mockInboxData';
import type { InboxConversation, InboxFilter, IndustryCategory } from './types';

interface ConversationSidebarProps {
  conversations: InboxConversation[];
  selectedId: string | null;
  searchQuery: string;
  statusFilter: InboxFilter;
  categoryFilter: IndustryCategory;
  currentUserName: string;
  onSelectConversation: (id: string) => void;
  onSearchChange: (q: string) => void;
  onStatusFilterChange: (filter: InboxFilter) => void;
  onCategoryFilterChange: (category: IndustryCategory) => void;
  onResetFilters: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

function getStatusAccent(conv: InboxConversation) {
  switch (conv.status) {
    case 'NEEDS_HUMAN':
      return {
        dot: 'bg-amber-500',
        label: 'Needs Human',
        textClass: 'text-amber-700',
        icon: AlertCircle,
      };
    case 'HUMAN_ACTIVE':
      return {
        dot: 'bg-emerald-600',
        label: conv.assignedAgent ? conv.assignedAgent.split(' ')[0] : 'Human',
        textClass: 'text-emerald-700',
        icon: UserCheck,
      };
    case 'AI_ACTIVE':
      return {
        dot: 'bg-indigo-600',
        label: 'AI Active',
        textClass: 'text-indigo-700',
        icon: Bot,
      };
    case 'RESOLVED':
      return {
        dot: 'bg-slate-400',
        label: 'Resolved',
        textClass: 'text-slate-500',
        icon: CheckCircle2,
      };
  }
}

export function ConversationSidebar({
  conversations,
  selectedId,
  searchQuery,
  statusFilter,
  categoryFilter,
  currentUserName,
  onSelectConversation,
  onSearchChange,
  onStatusFilterChange,
  onCategoryFilterChange,
  onResetFilters,
}: ConversationSidebarProps) {
  const counts = {
    ALL: conversations.length,
    NEEDS_HUMAN: conversations.filter((c) => c.status === 'NEEDS_HUMAN').length,
    AI_ACTIVE: conversations.filter((c) => c.status === 'AI_ACTIVE').length,
    ASSIGNED: conversations.filter(
      (c) => c.assignedAgent && c.assignedAgent.toLowerCase() === currentUserName.toLowerCase()
    ).length,
    RESOLVED: conversations.filter((c) => c.status === 'RESOLVED').length,
  };

  const filtered = conversations.filter((conv) => {
    if (statusFilter === 'NEEDS_HUMAN' && conv.status !== 'NEEDS_HUMAN') return false;
    if (statusFilter === 'AI_ACTIVE' && conv.status !== 'AI_ACTIVE') return false;
    if (statusFilter === 'RESOLVED' && conv.status !== 'RESOLVED') return false;
    if (
      statusFilter === 'ASSIGNED' &&
      (!conv.assignedAgent ||
        conv.assignedAgent.toLowerCase() !== currentUserName.toLowerCase())
    ) {
      return false;
    }

    if (categoryFilter !== 'ALL' && conv.contact.category !== categoryFilter) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const latestBody = conv.messages[conv.messages.length - 1]?.body.toLowerCase() || '';
      const matchesName = conv.contact.name.toLowerCase().includes(q);
      const matchesPhone = conv.contact.phone.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''));
      const matchesCity = conv.contact.city.toLowerCase().includes(q);
      const matchesSnippet = latestBody.includes(q);
      if (!matchesName && !matchesPhone && !matchesCity && !matchesSnippet) return false;
    }

    return true;
  });

  const filterTabs: { id: InboxFilter; label: string; count: number }[] = [
    { id: 'ALL', label: 'All', count: counts.ALL },
    { id: 'NEEDS_HUMAN', label: 'Needs Human', count: counts.NEEDS_HUMAN },
    { id: 'AI_ACTIVE', label: 'AI Active', count: counts.AI_ACTIVE },
    { id: 'ASSIGNED', label: 'Mine', count: counts.ASSIGNED },
    { id: 'RESOLVED', label: 'Resolved', count: counts.RESOLVED },
  ];

  const totalUnread = conversations.reduce((sum, c) => sum + c.unreadCount, 0);

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Sidebar Header */}
      <div className="px-4 pt-4 pb-3 border-b border-slate-200 space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-display font-bold text-base text-slate-900 tracking-tight leading-none">
              Live Inbox
            </h1>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              {totalUnread} unread · {counts.NEEDS_HUMAN} awaiting human takeover
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 whitespace-nowrap">
            <MessageSquare className="w-3.5 h-3.5" />
            WhatsApp API
          </span>
        </div>

        {/* Search & Category Select */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search name, phone, message..."
              aria-label="Search conversations"
              className="h-10 lg:h-9 pl-8 pr-8 text-sm bg-slate-50/80 border-slate-200 focus-visible:bg-white"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear conversation search"
                className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => onCategoryFilterChange(e.target.value as IndustryCategory)}
            aria-label="Filter by business category"
            className="h-10 lg:h-9 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-emerald-600 focus:bg-white max-w-[125px]"
          >
            <option value="ALL">All Sectors</option>
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {/* Interactive Status Filter Bar */}
        <div
          role="tablist"
          aria-label="Conversation status filter"
          className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar"
        >
          {filterTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onStatusFilterChange(tab.id)}
                className={`min-h-[36px] lg:min-h-[30px] px-2.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors touch-manipulation inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#111526] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono tabular-nums text-[11px] ${
                    active ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Search className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-900">No conversations match</p>
              <p className="text-xs text-slate-500 mt-1">
                Try clearing your active status tab, sector filter, or search query.
              </p>
            </div>
            <button
              type="button"
              onClick={onResetFilters}
              className="min-h-[40px] px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset filters
            </button>
          </div>
        ) : (
          filtered.map((conv) => {
            const isSelected = conv.id === selectedId;
            const lastMsg = conv.messages[conv.messages.length - 1];
            const statusMeta = getStatusAccent(conv);
            const StatusIcon = statusMeta.icon;

            const snippetPrefix =
              lastMsg?.direction === 'NOTE'
                ? 'Note: '
                : lastMsg?.senderType === 'AI_RECEPTIONIST'
                  ? 'AI: '
                  : lastMsg?.direction === 'OUTBOUND'
                    ? 'You: '
                    : '';

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelectConversation(conv.id)}
                className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors touch-manipulation min-h-[76px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 ${
                  isSelected
                    ? 'bg-emerald-50/60'
                    : 'bg-white hover:bg-slate-50/90 active:bg-slate-100/70'
                }`}
              >
                {/* Avatar with Status Indicator */}
                <div className="relative shrink-0 mt-0.5">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold ${
                      isSelected
                        ? 'bg-[#111526] text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {getInitials(conv.contact.name)}
                  </div>
                  <span
                    aria-hidden="true"
                    className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-white ${statusMeta.dot}`}
                  />
                </div>

                {/* Conversation Summary */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`text-sm truncate ${
                        conv.unreadCount > 0 || isSelected
                          ? 'font-semibold text-slate-900'
                          : 'font-medium text-slate-800'
                      }`}
                    >
                      {conv.contact.name}
                    </span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                      {conv.lastMessageAt}
                    </span>
                  </div>

                  <p
                    className={`text-xs truncate mt-0.5 ${
                      conv.unreadCount > 0 ? 'text-slate-800 font-medium' : 'text-slate-500'
                    }`}
                  >
                    {snippetPrefix}
                    {lastMsg?.body || 'No messages yet'}
                  </p>

                  {/* Unboxed Typographic Metadata Line */}
                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 min-w-0 truncate">
                      <span
                        className={`inline-flex items-center gap-1 font-medium shrink-0 ${statusMeta.textClass}`}
                      >
                        <StatusIcon className="w-3 h-3" />
                        {statusMeta.label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{CATEGORY_LABELS[conv.contact.category]}</span>
                      {conv.windowHoursRemaining <= 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-rose-600 font-medium shrink-0">24h Closed</span>
                        </>
                      )}
                    </div>

                    {conv.unreadCount > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#16a34a] text-white font-mono tabular-nums text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
