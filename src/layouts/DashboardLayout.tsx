import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  CreditCard,
  FileText,
  LayoutGrid,
  ListChecks,
  LogOut,
  Menu,
  MoreHorizontal,
  Plug,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { BUSINESS_TYPE_LABELS, ROLE_LABELS } from '../../packages/shared/index';
import type { AppNotification } from '../../packages/types/index';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspaceSocket } from '../hooks/useSocket';
import { apiFetch } from '../lib/api';
import type { OverviewMetrics } from '../types';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';
import { OfflineIndicator } from '../components/pwa/OfflineIndicator';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  section: 'top' | 'campaigns' | 'whatsapp' | 'account';
  matchFn?: (pathname: string, search: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/app/overview', label: 'Dashboard', icon: LayoutGrid, section: 'top' },
  { to: '/app/bulk-sender', label: 'New Campaign', icon: Plus, section: 'campaigns' },
  { to: '/app/campaigns', label: 'Campaigns', icon: ListChecks, section: 'campaigns' },
  { to: '/app/templates', label: 'Templates', icon: FileText, section: 'campaigns' },
  { to: '/app/contacts', label: 'Contacts', icon: Users, section: 'campaigns' },
  { to: '/app/consent', label: 'Consent & Opt-Outs', icon: ShieldCheck, section: 'whatsapp' },
  { to: '/app/whatsapp', label: 'WhatsApp Setup', icon: Plug, section: 'whatsapp' },
  { to: '/app/ai', label: 'AI Assistant', icon: Sparkles, section: 'whatsapp' },
  { to: '/app/billing', label: 'Credit Balance', icon: CreditCard, section: 'account' },
  {
    to: '/app/settings/workspace',
    label: 'Profile',
    icon: UserIcon,
    section: 'account',
    matchFn: (pathname, search) =>
      pathname.startsWith('/app/settings/workspace') && !search.includes('tab=team'),
  },
  {
    to: '/app/settings/workspace?tab=team',
    label: 'Client Logins',
    icon: Users,
    section: 'account',
    matchFn: (pathname, search) =>
      pathname.startsWith('/app/settings/workspace') && search.includes('tab=team'),
  },
  { to: '/policies', label: 'Policies', icon: FileText, section: 'account' },
];

const MOBILE_PRIMARY_TABS = [
  { to: '/app/overview', label: 'Dashboard', icon: LayoutGrid },
  { to: '/app/campaigns', label: 'Campaigns', icon: ListChecks },
  { to: '/app/bulk-sender', label: 'New', icon: Plus, isPrimary: true },
  { to: '/app/contacts', label: 'Contacts', icon: Users },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export function DashboardLayout() {
  const { user, workspaces, activeWorkspace, switchWorkspace, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const wsId = activeWorkspace?.id;

  const overviewQuery = useQuery({
    queryKey: ['overview-metrics'],
    enabled: Boolean(user),
    queryFn: () => apiFetch<OverviewMetrics>('/api/v1/overview'),
  });

  const notificationsQuery = useQuery({
    queryKey: ['workspace-notifications', wsId],
    enabled: Boolean(wsId && user),
    queryFn: () =>
      apiFetch<{ items: AppNotification[]; unreadCount: number }>(
        `/api/v1/workspaces/${wsId}/notifications`
      ),
  });

  useWorkspaceSocket(wsId, (incoming) => {
    toast.info(incoming.title, { description: incoming.message });
    qc.invalidateQueries({ queryKey: ['workspace-notifications', wsId] });
  });

  const markReadMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/workspaces/${wsId}/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workspace-notifications', wsId] }),
  });

  const filteredNav = searchQuery.trim()
    ? NAV_ITEMS.filter((i) => i.label.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : NAV_ITEMS;

  const currentNav = NAV_ITEMS.find((n) =>
    n.matchFn
      ? n.matchFn(location.pathname, location.search)
      : location.pathname.startsWith(n.to)
  );
  const isMoreTabActive = !MOBILE_PRIMARY_TABS.some((tab) => location.pathname.startsWith(tab.to));
  const lowBalance = Boolean(overviewQuery.data?.credits?.lowBalance);

  const renderSection = (
    sectionKey: NavItem['section'],
    heading: string | null,
    isCollapsed: boolean,
    isTouchDrawer = false,
    onNavigate?: () => void
  ) => {
    const items = filteredNav.filter((i) => i.section === sectionKey);
    if (items.length === 0) return null;

    return (
      <div className="space-y-1">
        {heading && !isCollapsed && (
          <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            {heading}
          </div>
        )}
        {items.map((item) => {
          const Icon = item.icon;
          const customActive = item.matchFn
            ? item.matchFn(location.pathname, location.search)
            : undefined;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              title={isCollapsed ? item.label : undefined}
              className={({ isActive }) => {
                const active = customActive !== undefined ? customActive : isActive;
                return `flex items-center gap-3 px-3 rounded-lg font-medium transition-colors whitespace-nowrap touch-manipulation active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  isTouchDrawer ? 'min-h-[44px] py-2.5 text-sm' : 'min-h-[40px] py-2 text-[13px]'
                } ${
                  active
                    ? 'bg-[#16a34a] text-white shadow-xs'
                    : 'text-slate-300 hover:bg-white/6 hover:text-white active:bg-white/10'
                }`;
              }}
            >
              <Icon className={isTouchDrawer ? 'w-[18px] h-[18px] shrink-0' : 'w-4 h-4 shrink-0'} />
              {!isCollapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </div>
    );
  };

  const renderSidebarNav = (
    isCollapsed = false,
    isTouchDrawer = false,
    onNavigate?: () => void
  ) => (
    <div className="space-y-4">
      {renderSection('top', null, isCollapsed, isTouchDrawer, onNavigate)}
      {renderSection('campaigns', 'CAMPAIGNS', isCollapsed, isTouchDrawer, onNavigate)}
      {renderSection('whatsapp', 'WHATSAPP', isCollapsed, isTouchDrawer, onNavigate)}
      {renderSection('account', 'ACCOUNT', isCollapsed, isTouchDrawer, onNavigate)}
      {filteredNav.length === 0 && (
        <div className="px-3 py-6 text-xs text-slate-400 text-center">
          No pages match &ldquo;{searchQuery}&rdquo;.
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f8fafc] text-slate-900 overflow-x-hidden">
      {/* Desktop Midnight Navy Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-[#111526] text-slate-200 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        <div className="px-4 pt-5 pb-4 border-b border-white/10 flex items-start justify-between gap-2">
          <Link
            to="/app/overview"
            className="min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-md"
          >
            {collapsed ? (
              <div className="w-9 h-9 rounded-lg bg-[#16a34a] flex items-center justify-center font-display font-bold text-white text-sm">
                VS
              </div>
            ) : (
              <div>
                <div className="font-display font-bold text-[19px] tracking-tight text-white truncate leading-snug">
                  VSW Campaign AI
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  Marketing Platform
                </div>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="h-9 w-9 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            {collapsed ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav aria-label="Primary sidebar navigation" className="flex-1 px-3 py-4 overflow-y-auto">
          {renderSidebarNav(collapsed, false)}
        </nav>

        {!collapsed && (
          <div className="px-4 py-3 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between">
            <Link to="/" className="py-1 hover:text-white transition-colors">
              Product
            </Link>
            <Link to="/pricing" className="py-1 hover:text-white transition-colors">
              Pricing
            </Link>
            <Link to="/about" className="py-1 hover:text-white transition-colors">
              About
            </Link>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
        {/* Sticky Responsive Top Header */}
        <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-2.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            {/* Mobile Drawer Trigger (44x44 touch target) */}
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger
                aria-label="Open navigation menu"
                className="md:hidden inline-flex items-center justify-center rounded-lg h-11 w-11 text-slate-700 hover:bg-slate-100 active:bg-slate-200 active:scale-95 transition-transform touch-manipulation shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <Menu className="w-5 h-5" />
              </SheetTrigger>
              <SheetContent
                side="left"
                showCloseButton={false}
                className="w-[82vw] max-w-[310px] p-0 bg-[#111526] text-slate-200 border-r border-white/10 flex flex-col gap-0"
              >
                <div className="px-4 pt-4 pb-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                  <Link
                    to="/app/overview"
                    onClick={() => setMobileMenuOpen(false)}
                    className="min-w-0"
                  >
                    <div className="font-display font-bold text-lg text-white truncate">
                      VSW Campaign AI
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">Marketing Platform</div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close navigation menu"
                    className="h-11 w-11 inline-flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 active:bg-white/15 touch-manipulation shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Touch-friendly Mobile Nav Search */}
                <div className="px-3 pt-3 pb-2 shrink-0">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search pages..."
                      aria-label="Search navigation pages"
                      className="h-11 pl-9 pr-9 text-sm bg-white/6 border-white/15 text-white placeholder:text-slate-400 focus-visible:ring-emerald-500"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <nav
                  aria-label="Mobile drawer navigation"
                  className="flex-1 px-3 py-2 overflow-y-auto overscroll-contain"
                >
                  {renderSidebarNav(false, true, () => setMobileMenuOpen(false))}
                </nav>

                {/* Mobile Drawer Footer Actions */}
                <div className="p-3 border-t border-white/10 space-y-2 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                  <div className="flex items-center justify-between gap-1 text-xs text-slate-300">
                    <Link
                      to="/"
                      onClick={() => setMobileMenuOpen(false)}
                      className="min-h-[44px] px-2.5 inline-flex items-center rounded-lg hover:bg-white/8 hover:text-white touch-manipulation"
                    >
                      Product
                    </Link>
                    <Link
                      to="/pricing"
                      onClick={() => setMobileMenuOpen(false)}
                      className="min-h-[44px] px-2.5 inline-flex items-center rounded-lg hover:bg-white/8 hover:text-white touch-manipulation"
                    >
                      Pricing
                    </Link>
                    <Link
                      to="/policies"
                      onClick={() => setMobileMenuOpen(false)}
                      className="min-h-[44px] px-2.5 inline-flex items-center rounded-lg hover:bg-white/8 hover:text-white touch-manipulation"
                    >
                      Policies
                    </Link>
                  </div>
                  <div className="flex items-center gap-2">
                    <PWAInstallButton />
                    {user && (
                      <button
                        type="button"
                        onClick={async () => {
                          setMobileMenuOpen(false);
                          await logout();
                          navigate('/auth/login');
                        }}
                        className="flex-1 min-h-[44px] px-3 inline-flex items-center justify-center gap-2 rounded-lg bg-white/8 hover:bg-red-500/20 text-xs font-medium text-red-300 transition-colors touch-manipulation"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Sign out</span>
                      </button>
                    )}
                  </div>
                </div>
              </SheetContent>
            </Sheet>

            {/* Workspace Switcher */}
            {user && activeWorkspace ? (
              <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 min-h-[44px] md:min-h-[36px] rounded-lg border border-slate-200/90 bg-slate-50/70 hover:bg-slate-100 active:bg-slate-200/70 text-xs font-medium text-slate-900 max-w-[160px] sm:max-w-[230px] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">
                  <Building2 className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#16a34a] shrink-0" />
                  <span className="truncate">{activeWorkspace.name}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-68 max-w-[calc(100vw-1rem)]">
                  <DropdownMenuLabel className="text-xs text-slate-500 py-1.5">
                    Workspaces ({workspaces.length})
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {workspaces.map((ws) => (
                    <DropdownMenuItem
                      key={ws.id}
                      onClick={() => switchWorkspace(ws.id)}
                      className="flex items-center justify-between text-xs cursor-pointer min-h-[44px] md:min-h-[38px] py-2"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-medium text-slate-900 truncate">{ws.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {BUSINESS_TYPE_LABELS[ws.businessType]} · {ROLE_LABELS[ws.role]}
                        </div>
                      </div>
                      {ws.id === activeWorkspace.id && (
                        <Check className="w-4 h-4 text-[#16a34a] shrink-0" />
                      )}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => navigate('/onboarding')}
                    className="text-xs font-medium text-emerald-700 cursor-pointer min-h-[44px] md:min-h-[36px] py-2"
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Create New Workspace
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <span className="md:hidden font-display font-bold text-sm text-slate-900 truncate">
                {currentNav?.label || 'VSW Campaign AI'}
              </span>
            )}
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {lowBalance && (
              <Link
                to="/app/billing"
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-xs font-medium text-amber-800 transition-colors whitespace-nowrap"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Low balance</span>
              </Link>
            )}

            <Link
              to="/app/bulk-sender"
              aria-label="New Campaign"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] md:min-h-[38px] px-3 sm:px-4 rounded-lg bg-[#16a34a] hover:bg-[#15803d] active:scale-[0.98] text-white text-xs font-semibold transition-all whitespace-nowrap shrink-0 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-1"
            >
              <Plus className="w-4 h-4 md:w-3.5 md:h-3.5" />
              <span className="hidden sm:inline">New Campaign</span>
              <span className="sm:hidden">New</span>
            </Link>

            {user ? (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Notifications"
                    className="relative min-h-[44px] min-w-[44px] md:min-h-[36px] md:min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 active:bg-slate-200/70 hover:text-slate-900 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    <Bell className="w-[18px] h-[18px] md:w-4 md:h-4" />
                    {(notificationsQuery.data?.unreadCount || 0) > 0 && (
                      <span className="absolute top-2.5 right-2.5 md:top-1.5 md:right-1.5 w-2 h-2 rounded-full bg-[#16a34a]" />
                    )}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-1rem)]">
                    <DropdownMenuLabel className="text-xs flex items-center justify-between py-1.5">
                      <span>Workspace Notifications</span>
                      <span className="text-slate-400 tabular-nums">
                        {notificationsQuery.data?.unreadCount || 0} unread
                      </span>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    {(notificationsQuery.data?.items || []).length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">
                        No notifications yet.
                      </div>
                    ) : (
                      (notificationsQuery.data?.items || []).slice(0, 5).map((ntf) => (
                        <DropdownMenuItem
                          key={ntf.id}
                          onClick={() => !ntf.read && markReadMut.mutate(ntf.id)}
                          className="flex flex-col items-start gap-0.5 py-2.5 min-h-[44px] cursor-pointer"
                        >
                          <div className="flex items-center justify-between w-full text-xs">
                            <span className={ntf.read ? 'text-slate-600' : 'font-semibold text-slate-900'}>
                              {ntf.title}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 line-clamp-2">{ntf.message}</span>
                        </DropdownMenuItem>
                      ))
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>

                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Account menu"
                    className="flex items-center justify-center gap-2.5 min-h-[44px] min-w-[44px] md:min-h-[38px] px-0.5 sm:pl-2 sm:pr-1 rounded-lg hover:bg-slate-50 active:bg-slate-100 text-left touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
                  >
                    {activeWorkspace && (
                      <span className="hidden lg:inline text-[11px] font-medium text-slate-500 whitespace-nowrap">
                        {ROLE_LABELS[activeWorkspace.role]}
                      </span>
                    )}
                    <div className="hidden sm:block text-right leading-tight">
                      <div className="text-xs font-semibold text-slate-900 max-w-[130px] truncate">
                        {user.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 max-w-[130px] truncate">
                        {user.email}
                      </div>
                    </div>
                    <span className="w-9 h-9 rounded-full bg-[#111526] text-white font-bold flex items-center justify-center text-xs shrink-0">
                      {getInitials(user.fullName)}
                    </span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-60 max-w-[calc(100vw-1rem)]">
                    <DropdownMenuLabel className="text-xs py-1.5">
                      <div className="font-semibold text-slate-900 truncate">{user.fullName}</div>
                      <div className="text-[11px] font-normal text-slate-500 truncate">{user.email}</div>
                      {activeWorkspace && (
                        <div className="text-[11px] font-medium text-emerald-700 mt-0.5">
                          {ROLE_LABELS[activeWorkspace.role]}
                        </div>
                      )}
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => navigate('/app/billing')}
                      className="text-xs cursor-pointer min-h-[44px] md:min-h-[36px] py-2"
                    >
                      <CreditCard className="w-4 h-4 mr-2 text-violet-600" />
                      Credit Balance
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => navigate('/app/settings/workspace')}
                      className="text-xs cursor-pointer min-h-[44px] md:min-h-[36px] py-2"
                    >
                      <UserIcon className="w-4 h-4 mr-2" />
                      Profile &amp; Security
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => navigate('/app/settings/workspace?tab=team')}
                      className="text-xs cursor-pointer min-h-[44px] md:min-h-[36px] py-2"
                    >
                      <Users className="w-4 h-4 mr-2 text-emerald-700" />
                      Client Demo Logins
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => navigate('/onboarding')}
                      className="text-xs cursor-pointer min-h-[44px] md:min-h-[36px] py-2"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      New Workspace
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={async () => {
                        await logout();
                        navigate('/auth/login');
                      }}
                      className="text-xs text-red-600 cursor-pointer min-h-[44px] md:min-h-[36px] py-2"
                    >
                      <LogOut className="w-4 h-4 mr-2" />
                      Sign out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/auth/login"
                  className="min-h-[44px] md:min-h-[36px] px-3 inline-flex items-center text-xs font-medium text-slate-700 hover:text-slate-900"
                >
                  Sign in
                </Link>
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 p-3.5 sm:p-6 lg:px-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Thumb-Zone Navigation (4 primary destinations + drawer trigger) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-15">
          {MOBILE_PRIMARY_TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] font-medium transition-transform active:scale-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 ${
                    tab.isPrimary
                      ? isActive
                        ? 'text-emerald-700 font-semibold'
                        : 'text-emerald-600 font-semibold'
                      : isActive
                        ? 'text-emerald-600 font-semibold'
                        : 'text-slate-500 hover:text-slate-800'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 w-7 h-0.5 rounded-full bg-[#16a34a]"
                      />
                    )}
                    {tab.isPrimary ? (
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                          isActive ? 'bg-[#15803d] text-white' : 'bg-[#16a34a] text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                    ) : (
                      <Icon className="w-5 h-5" />
                    )}
                    <span className="leading-none">{tab.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="More navigation options"
            aria-expanded={mobileMenuOpen}
            className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] text-[11px] font-medium transition-transform active:scale-95 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 ${
              isMoreTabActive || mobileMenuOpen
                ? 'text-emerald-600 font-semibold'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {(isMoreTabActive || mobileMenuOpen) && (
              <span
                aria-hidden="true"
                className="absolute top-0 w-7 h-0.5 rounded-full bg-[#16a34a]"
              />
            )}
            <MoreHorizontal className="w-5 h-5" />
            <span className="leading-none">More</span>
          </button>
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
