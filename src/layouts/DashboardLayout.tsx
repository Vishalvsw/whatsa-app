import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Building2,
  Check,
  ChevronsLeft,
  ChevronsRight,
  CreditCard,
  FileText,
  Inbox,
  LayoutGrid,
  ListChecks,
  LogOut,
  Menu,
  Plug,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
} from 'lucide-react';
import { toast } from 'sonner';
import { BUSINESS_TYPE_LABELS, ROLE_LABELS } from '../../packages/shared/index';
import type { AppNotification } from '../../packages/types/index';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspaceSocket } from '../hooks/useSocket';
import { apiFetch } from '../lib/api';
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
  { to: '/app/settings/workspace', label: 'Workspace & Team', icon: Settings, section: 'account' },
  { to: '/app/analytics', label: 'Analytics', icon: BarChart3, section: 'account' },
  { to: '/app/billing', label: 'Billing & Plans', icon: CreditCard, section: 'account' },
  { to: '/app/inbox', label: 'Team Inbox', icon: Inbox, section: 'account' },
  { to: '/app/automation', label: 'Automation', icon: Workflow, section: 'account' },
  { to: '/app/admin', label: 'Super Admin', icon: ShieldAlert, section: 'account' },
];

const MOBILE_TABS = [
  { to: '/app/overview', label: 'Dashboard', icon: LayoutGrid },
  { to: '/app/bulk-sender', label: 'New', icon: Plus },
  { to: '/app/campaigns', label: 'Campaigns', icon: ListChecks },
  { to: '/app/templates', label: 'Templates', icon: FileText },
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

  const currentNav = NAV_ITEMS.find((n) => location.pathname.startsWith(n.to));
  const filteredNav = searchQuery.trim()
    ? NAV_ITEMS.filter((i) => i.label.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : NAV_ITEMS;

  const renderSection = (
    sectionKey: NavItem['section'],
    heading: string | null,
    isCollapsed: boolean,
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
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onNavigate}
              title={isCollapsed ? item.label : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 text-[13px] font-medium rounded-lg transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-white/6 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!isCollapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </div>
    );
  };

  const renderSidebarNav = (isCollapsed = false, onNavigate?: () => void) => (
    <div className="space-y-4">
      {renderSection('top', null, isCollapsed, onNavigate)}
      {renderSection('campaigns', 'Campaigns', isCollapsed, onNavigate)}
      {renderSection('whatsapp', 'WhatsApp', isCollapsed, onNavigate)}
      {renderSection('account', 'Account', isCollapsed, onNavigate)}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#f8fafc] text-slate-900">
      {/* Desktop Deep Navy Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-[#111526] text-slate-200 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        <div className="px-4 pt-5 pb-4 border-b border-white/10 flex items-start justify-between gap-2">
          <Link to="/" className="min-w-0">
            {collapsed ? (
              <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center font-display font-bold text-white text-sm">
                VS
              </div>
            ) : (
              <div>
                <div className="font-display font-bold text-lg tracking-tight text-white truncate">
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
            className="p-1.5 rounded-md text-slate-400 hover:bg-white/10 hover:text-white shrink-0"
          >
            {collapsed ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 overflow-y-auto">{renderSidebarNav(collapsed)}</nav>

        {!collapsed && (
          <div className="px-4 py-3 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between">
            <Link to="/" className="hover:text-white transition-colors">
              Product
            </Link>
            <Link to="/pricing" className="hover:text-white transition-colors">
              Pricing
            </Link>
            <Link to="/policies" className="hover:text-white transition-colors">
              Policies
            </Link>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        {/* Clean White Top Header */}
        <header className="h-16 bg-white border-b border-slate-200/80 px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {/* Mobile Drawer Trigger */}
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger
                aria-label="Open menu"
                className="md:hidden inline-flex items-center justify-center rounded-md h-9 w-9 text-slate-700 hover:bg-slate-100"
              >
                <Menu className="w-5 h-5" />
              </SheetTrigger>
              <SheetContent side="left" className="w-64 p-0 bg-[#111526] text-slate-200 border-r-0">
                <div className="px-4 pt-5 pb-4 border-b border-white/10">
                  <div className="font-display font-bold text-lg text-white">VSW Campaign AI</div>
                  <div className="text-[11px] text-slate-400">Marketing Platform</div>
                </div>
                <div className="p-3 overflow-y-auto h-[calc(100vh-4.5rem)]">
                  {renderSidebarNav(false, () => setMobileMenuOpen(false))}
                </div>
              </SheetContent>
            </Sheet>

            {/* Workspace Switcher */}
            {user && activeWorkspace ? (
              <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-100 text-xs font-medium text-slate-900 max-w-[190px] sm:max-w-[240px]">
                  <Building2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate">{activeWorkspace.name}</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-64">
                  <DropdownMenuLabel className="text-xs text-slate-500">
                    Workspaces ({workspaces.length})
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {workspaces.map((ws) => (
                    <DropdownMenuItem
                      key={ws.id}
                      onClick={() => switchWorkspace(ws.id)}
                      className="flex items-center justify-between text-xs cursor-pointer"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="font-medium text-slate-900 truncate">{ws.name}</div>
                        <div className="text-[11px] text-slate-500">
                          {BUSINESS_TYPE_LABELS[ws.businessType]} · {ROLE_LABELS[ws.role]}
                        </div>
                      </div>
                      {ws.id === activeWorkspace.id && (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      )}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => navigate('/onboarding')}
                    className="text-xs font-medium text-emerald-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 mr-2" />
                    Create New Workspace
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}

            {/* Breadcrumbs */}
            <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-400 pl-2 border-l border-slate-200">
              <span>Workspace</span>
              <span>/</span>
              <span className="font-medium text-slate-800">{currentNav?.label || 'Dashboard'}</span>
            </div>

            <div className="relative hidden xl:block w-52 ml-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search navigation..."
                className="h-8 pl-8 text-xs bg-slate-50 border-slate-200"
              />
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <Link
              to="/app/bulk-sender"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Campaign</span>
            </Link>

            <PWAInstallButton />

            {user ? (
              <>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label="Notifications"
                    className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Bell className="w-4 h-4" />
                    {(notificationsQuery.data?.unreadCount || 0) > 0 && (
                      <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-600" />
                    )}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-80">
                    <DropdownMenuLabel className="text-xs flex items-center justify-between">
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
                          className="flex flex-col items-start gap-0.5 py-2 cursor-pointer"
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
                  <DropdownMenuTrigger className="flex items-center gap-2.5 pl-1 py-1 rounded-lg hover:bg-slate-50 text-left">
                    <div className="hidden sm:block text-right leading-tight">
                      <div className="text-xs font-semibold text-slate-900 max-w-[120px] truncate">
                        {user.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 max-w-[120px] truncate">
                        {activeWorkspace ? ROLE_LABELS[activeWorkspace.role] : user.email}
                      </div>
                    </div>
                    <span className="w-9 h-9 rounded-full bg-[#111526] text-white font-bold flex items-center justify-center text-xs shrink-0">
                      {getInitials(user.fullName)}
                    </span>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel className="text-xs">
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
                      onClick={() => navigate('/app/settings/workspace')}
                      className="text-xs cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 mr-2" />
                      Workspace & Security
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => navigate('/onboarding')}
                      className="text-xs cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 mr-2" />
                      New Workspace
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={async () => {
                        await logout();
                        navigate('/auth/login');
                      }}
                      className="text-xs text-red-600 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5 mr-2" />
                      Sign out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/auth/login"
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900"
                >
                  Sign in
                </Link>
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:px-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 h-14 bg-white border-t border-slate-200 grid grid-cols-5">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                  isActive ? 'text-emerald-600' : 'text-slate-500'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <OfflineIndicator />
    </div>
  );
}
