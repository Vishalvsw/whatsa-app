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
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Plug,
  Plus,
  Search,
  Send,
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
import { Button } from '@/components/ui/button';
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
  group: 'core' | 'roadmap';
}

const NAV_ITEMS: NavItem[] = [
  { to: '/app/overview', label: 'Overview', icon: LayoutDashboard, group: 'core' },
  { to: '/app/contacts', label: 'Contacts & Import', icon: Users, group: 'core' },
  { to: '/app/consent', label: 'Consent & Opt-Outs', icon: ShieldCheck, group: 'core' },
  { to: '/app/templates', label: 'Templates', icon: FileText, group: 'core' },
  { to: '/app/campaigns', label: 'Campaigns', icon: Send, group: 'core' },
  { to: '/app/ai', label: 'AI Assistant', icon: Sparkles, group: 'core' },
  { to: '/app/whatsapp', label: 'WhatsApp Setup', icon: Plug, group: 'core' },
  { to: '/app/settings/workspace', label: 'Workspace & Team', icon: Settings, group: 'core' },
  { to: '/app/inbox', label: 'Team Inbox', icon: Inbox, group: 'roadmap' },
  { to: '/app/automation', label: 'Automation Builder', icon: Workflow, group: 'roadmap' },
  { to: '/app/analytics', label: 'Analytics', icon: BarChart3, group: 'roadmap' },
  { to: '/app/billing', label: 'Billing & Plans', icon: CreditCard, group: 'roadmap' },
  { to: '/app/admin', label: 'Super Admin', icon: ShieldAlert, group: 'roadmap' },
];

const MOBILE_TABS = [
  { to: '/app/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/app/contacts', label: 'Contacts', icon: Users },
  { to: '/app/campaigns', label: 'Campaigns', icon: Send },
  { to: '/app/templates', label: 'Templates', icon: FileText },
  { to: '/app/settings/workspace', label: 'Workspace', icon: Settings },
];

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

  const renderNavLinks = (isCollapsed = false, onNavigate?: () => void) => (
    <div className="space-y-4">
      <div className="space-y-1">
        {!isCollapsed && (
          <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Active Workspace
          </div>
        )}
        {filteredNav
          .filter((i) => i.group === 'core')
          .map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                title={isCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
      </div>

      <div className="space-y-1 pt-2 border-t border-slate-200">
        {!isCollapsed && (
          <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Upcoming Phases
          </div>
        )}
        {filteredNav
          .filter((i) => i.group === 'roadmap')
          .map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                title={isCollapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-900'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-slate-50 border-r border-slate-200 transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="h-14 px-3 border-b border-slate-200 flex items-center justify-between bg-white">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-700 flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4 text-white" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-display font-semibold text-sm text-slate-900 truncate">
                  VSW Campaign AI
                </div>
                <div className="text-[11px] text-slate-500 truncate">VSW Data Solutions</div>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            {collapsed ? <ChevronsRight className="w-4 h-4" /> : <ChevronsLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 px-2.5 py-4 overflow-y-auto">{renderNavLinks(collapsed)}</nav>

        {!collapsed && (
          <div className="px-4 py-3 border-t border-slate-200 bg-white space-y-2">
            <div className="grid grid-cols-2 gap-1.5 text-[11px] font-medium text-slate-600">
              <Link to="/" className="hover:text-slate-900">
                Product
              </Link>
              <Link to="/pricing" className="hover:text-slate-900">
                Pricing
              </Link>
              <Link to="/about" className="hover:text-slate-900">
                About
              </Link>
              <Link to="/policies" className="hover:text-slate-900">
                Policies
              </Link>
            </div>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        {/* Top Navigation Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {/* Mobile Drawer Trigger */}
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger
                aria-label="Open menu"
                className="md:hidden inline-flex items-center justify-center rounded-md h-9 w-9 text-slate-700 hover:bg-slate-100"
              >
                <Menu className="w-5 h-5" />
              </SheetTrigger>
              <SheetContent side="left" className="w-68 p-0 bg-slate-50">
                <div className="h-14 px-4 border-b border-slate-200 flex items-center gap-2.5 bg-white">
                  <div className="w-8 h-8 rounded-lg bg-emerald-700 flex items-center justify-center">
                    <MessageSquare className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <div className="font-semibold text-sm text-slate-900">VSW Campaign AI</div>
                    <div className="text-[11px] text-slate-500">VSW Data Solutions</div>
                  </div>
                </div>
                <div className="p-3 overflow-y-auto h-[calc(100vh-3.5rem)]">
                  {renderNavLinks(false, () => setMobileMenuOpen(false))}
                </div>
              </SheetContent>
            </Sheet>

            {/* Workspace Switcher */}
            {user && activeWorkspace ? (
              <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-900 max-w-[200px] sm:max-w-[260px]">
                  <Building2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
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
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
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
            ) : (
              <div className="text-xs font-medium text-slate-700 truncate">
                VSW Retail Hub <span className="text-slate-400">· Demo Workspace</span>
              </div>
            )}

            {/* Breadcrumbs */}
            <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-400 pl-2 border-l border-slate-200">
              <span>Workspace</span>
              <span>/</span>
              <span className="font-medium text-slate-800">{currentNav?.label || 'Dashboard'}</span>
            </div>
          </div>

          {/* Right Controls: Search + PWA + Notifications + Profile */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="relative hidden md:block w-48 lg:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter navigation..."
                className="h-8 pl-8 text-xs bg-slate-50 border-slate-200"
              />
            </div>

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
                  <DropdownMenuTrigger className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs">
                    <span className="w-6 h-6 rounded-md bg-slate-900 text-white font-semibold flex items-center justify-center text-[11px]">
                      {user.fullName.charAt(0).toUpperCase()}
                    </span>
                    <span className="hidden sm:inline font-medium text-slate-800 max-w-[110px] truncate">
                      {user.fullName}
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
                <Link
                  to="/auth/register"
                  className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  Get Started
                </Link>
              </div>
            )}
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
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
                  isActive ? 'text-emerald-700' : 'text-slate-500'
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
