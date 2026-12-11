import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Building2,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Laptop,
  Loader2,
  MailPlus,
  RefreshCw,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  BUSINESS_TYPE_LABELS,
  ROLE_LABELS,
  formatTimestampInTimezone,
  hasPermission,
} from '../../packages/shared/index';
import type {
  AuditLogEntry,
  BusinessType,
  TeamInvitation,
  UserRole,
  UserSessionInfo,
} from '../../packages/types/index';
import {
  CreateClientAccountSchema,
  InviteMemberSchema,
  ResetMemberPasswordSchema,
  UpdateWorkspaceSchema,
  type CreateClientAccountInput,
  type InviteMemberInput,
  type ResetMemberPasswordInput,
  type UpdateWorkspaceInput,
} from '../../packages/validation/index';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
import { generateStrongClientPassword } from '../lib/passwordGenerator';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface MemberRow {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  role: UserRole;
  status: string;
  createdAt: string;
}

interface ShareableCredentialSummary {
  fullName: string;
  email: string;
  password: string;
  roleLabel: string;
  workspaceName: string;
}

export function WorkspaceSettingsPage() {
  const { activeWorkspace, user, refreshSession } = useAuth();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const validTabs = ['profile', 'team', 'sessions', 'audit'];
  const [tab, setTab] = useState(initialTab && validTabs.includes(initialTab) ? initialTab : 'profile');
  const [showClientPassword, setShowClientPassword] = useState(true);
  const [latestCredentials, setLatestCredentials] = useState<ShareableCredentialSummary | null>(null);
  const [resetTarget, setResetTarget] = useState<MemberRow | null>(null);
  const [showResetPassword, setShowResetPassword] = useState(true);

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && validTabs.includes(t) && t !== tab) {
      setTab(t);
    }
  }, [searchParams, tab]);

  const wsId = activeWorkspace?.id;
  const tz = user?.timezone || activeWorkspace?.timezone || 'Asia/Kolkata';

  const canManageTeam = hasPermission(activeWorkspace?.role, 'team:invite');
  const canManageAccounts = hasPermission(activeWorkspace?.role, 'team:manage');
  const canUpdateWorkspace = hasPermission(activeWorkspace?.role, 'workspace:update');
  const canViewAudit = hasPermission(activeWorkspace?.role, 'audit:read');

  const profileForm = useForm<UpdateWorkspaceInput>({
    resolver: zodResolver(UpdateWorkspaceSchema),
    values: activeWorkspace
      ? {
          name: activeWorkspace.name,
          businessType: activeWorkspace.businessType,
          timezone: activeWorkspace.timezone,
          countryCode: activeWorkspace.countryCode,
          website: activeWorkspace.website || '',
          supportPhone: activeWorkspace.supportPhone || '',
        }
      : undefined,
  });

  const inviteForm = useForm<InviteMemberInput>({
    resolver: zodResolver(InviteMemberSchema),
    defaultValues: { email: '', role: 'CAMPAIGN_MANAGER' },
  });

  const clientAccountForm = useForm<CreateClientAccountInput>({
    resolver: zodResolver(CreateClientAccountSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      role: 'CAMPAIGN_MANAGER',
    },
  });

  const resetPasswordForm = useForm<ResetMemberPasswordInput>({
    resolver: zodResolver(ResetMemberPasswordSchema),
    defaultValues: { password: '' },
  });

  const membersQuery = useQuery({
    queryKey: ['workspace-members', wsId],
    enabled: Boolean(wsId),
    queryFn: () =>
      apiFetch<{ members: MemberRow[]; invitations: TeamInvitation[] }>(
        `/api/v1/workspaces/${wsId}/members`
      ),
  });

  const sessionsQuery = useQuery({
    queryKey: ['auth-sessions'],
    queryFn: () => apiFetch<UserSessionInfo[]>('/api/v1/auth/sessions'),
  });

  const auditQuery = useQuery({
    queryKey: ['workspace-audit', wsId],
    enabled: Boolean(wsId) && canViewAudit,
    queryFn: () => apiFetch<AuditLogEntry[]>(`/api/v1/workspaces/${wsId}/audit-logs`),
  });

  const updateWorkspaceMut = useMutation({
    mutationFn: (values: UpdateWorkspaceInput) =>
      apiFetch(`/api/v1/workspaces/${wsId}`, {
        method: 'PATCH',
        body: JSON.stringify(values),
      }),
    onSuccess: async () => {
      await refreshSession();
      toast.success('Workspace profile updated');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const createClientAccountMut = useMutation({
    mutationFn: (values: CreateClientAccountInput) =>
      apiFetch<{ workspaceName: string }>(`/api/v1/workspaces/${wsId}/client-accounts`, {
        method: 'POST',
        body: JSON.stringify(values),
      }),
    onSuccess: (res, vars) => {
      setLatestCredentials({
        fullName: vars.fullName,
        email: vars.email.toLowerCase(),
        password: vars.password,
        roleLabel: ROLE_LABELS[vars.role],
        workspaceName: res.workspaceName || activeWorkspace?.name || 'VSW Campaign AI',
      });
      clientAccountForm.reset({ fullName: '', email: '', password: '', role: 'CAMPAIGN_MANAGER' });
      qc.invalidateQueries({ queryKey: ['workspace-members', wsId] });
      qc.invalidateQueries({ queryKey: ['workspace-audit', wsId] });
      toast.success(`Client login created for ${vars.email}`);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const resetMemberPasswordMut = useMutation({
    mutationFn: ({ memberId, password }: { memberId: string; password: string }) =>
      apiFetch<{ ok: boolean; email: string }>(
        `/api/v1/workspaces/${wsId}/members/${memberId}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify({ password }),
        }
      ),
    onSuccess: (_res, vars) => {
      if (resetTarget) {
        setLatestCredentials({
          fullName: resetTarget.fullName,
          email: resetTarget.email,
          password: vars.password,
          roleLabel: ROLE_LABELS[resetTarget.role],
          workspaceName: activeWorkspace?.name || 'VSW Campaign AI',
        });
      }
      setResetTarget(null);
      resetPasswordForm.reset({ password: '' });
      qc.invalidateQueries({ queryKey: ['workspace-audit', wsId] });
      toast.success('Password updated for login account');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const inviteMut = useMutation({
    mutationFn: (values: InviteMemberInput) =>
      apiFetch(`/api/v1/workspaces/${wsId}/invitations`, {
        method: 'POST',
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      inviteForm.reset({ email: '', role: 'CAMPAIGN_MANAGER' });
      qc.invalidateQueries({ queryKey: ['workspace-members', wsId] });
      toast.success('Team invitation created');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeInviteMut = useMutation({
    mutationFn: (inviteId: string) =>
      apiFetch(`/api/v1/workspaces/${wsId}/invitations/${inviteId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['workspace-members', wsId] });
      toast.success('Invitation revoked');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeSessionMut = useMutation({
    mutationFn: (sessionId: string) =>
      apiFetch(`/api/v1/auth/sessions/${sessionId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['auth-sessions'] });
      toast.success('Device session revoked');
    },
    onError: (err: Error) => toast.error(err.message),
  });

  async function copyCredentials(creds: ShareableCredentialSummary) {
    const loginUrl = `${window.location.origin}/auth/login`;
    const text = [
      `VSW Campaign AI — Product Demo Credentials`,
      `Workspace: ${creds.workspaceName} (${creds.roleLabel})`,
      `Login URL: ${loginUrl}`,
      `Email: ${creds.email}`,
      `Password: ${creds.password}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      toast.success('Login URL, email, and password copied');
    } catch {
      toast.error('Clipboard access unavailable');
    }
  }

  if (!activeWorkspace) {
    return (
      <Card className="border-slate-200">
        <CardContent className="p-8 text-center text-sm text-slate-600">
          Select or create a workspace to configure settings.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Workspace & Security Settings</h1>
        <p className="text-xs text-slate-500 mt-1">
          Manage business identity, client demo logins & passwords, RBAC team members, and audit trails for{' '}
          <span className="font-medium text-slate-800">{activeWorkspace.name}</span>.
        </p>
      </div>

      <Tabs
        value={tab}
        onValueChange={(next) => {
          setTab(next);
          setSearchParams({ tab: next }, { replace: true });
        }}
        className="space-y-4"
      >
        <TabsList className="bg-slate-100 w-full sm:w-auto flex overflow-x-auto justify-start">
          <TabsTrigger value="profile" className="text-xs min-h-[40px] sm:min-h-0 shrink-0">
            <Building2 className="w-3.5 h-3.5 mr-1.5" />
            Business Profile
          </TabsTrigger>
          <TabsTrigger value="team" className="text-xs min-h-[40px] sm:min-h-0 shrink-0">
            <Users className="w-3.5 h-3.5 mr-1.5" />
            Client Logins & Team
          </TabsTrigger>
          <TabsTrigger value="sessions" className="text-xs min-h-[40px] sm:min-h-0 shrink-0">
            <Laptop className="w-3.5 h-3.5 mr-1.5" />
            Devices & Sessions
          </TabsTrigger>
          <TabsTrigger value="audit" className="text-xs min-h-[40px] sm:min-h-0 shrink-0">
            <History className="w-3.5 h-3.5 mr-1.5" />
            Audit Logs
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base">Workspace Profile</CardTitle>
              <CardDescription className="text-xs">
                Timezone is used for displaying campaign timestamps and audit events.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={profileForm.handleSubmit((v) => updateWorkspaceMut.mutate(v))}
                className="space-y-4 max-w-2xl"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="p-name">Workspace name</Label>
                    <Input
                      id="p-name"
                      disabled={!canUpdateWorkspace}
                      {...profileForm.register('name')}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-type">Business type</Label>
                    <select
                      id="p-type"
                      disabled={!canUpdateWorkspace}
                      {...profileForm.register('businessType')}
                      className="flex h-10 sm:h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm"
                    >
                      {(Object.keys(BUSINESS_TYPE_LABELS) as BusinessType[]).map((bt) => (
                        <option key={bt} value={bt}>
                          {BUSINESS_TYPE_LABELS[bt]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="p-tz">Timezone</Label>
                    <Input
                      id="p-tz"
                      disabled={!canUpdateWorkspace}
                      {...profileForm.register('timezone')}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-cc">Country code</Label>
                    <Input
                      id="p-cc"
                      disabled={!canUpdateWorkspace}
                      {...profileForm.register('countryCode')}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-phone">Support phone</Label>
                    <Input
                      id="p-phone"
                      disabled={!canUpdateWorkspace}
                      {...profileForm.register('supportPhone')}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="p-web">Website</Label>
                  <Input
                    id="p-web"
                    disabled={!canUpdateWorkspace}
                    {...profileForm.register('website')}
                  />
                </div>

                {canUpdateWorkspace && (
                  <Button
                    type="submit"
                    disabled={updateWorkspaceMut.isPending}
                    className="min-h-[44px] sm:min-h-[38px] bg-emerald-700 hover:bg-emerald-800 text-white"
                  >
                    {updateWorkspaceMut.isPending ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : null}
                    Save Workspace Profile
                  </Button>
                )}
              </form>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="team" className="space-y-4">
          {canManageAccounts && (
            <Card className="border-slate-200">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-emerald-700" />
                  Create Client Demo Login &amp; Password
                </CardTitle>
                <CardDescription className="text-xs">
                  Provision direct email and password credentials so a client can sign in at{' '}
                  <span className="font-mono text-slate-700">/auth/login</span> and explore{' '}
                  <span className="font-medium text-slate-800">{activeWorkspace.name}</span>.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  onSubmit={clientAccountForm.handleSubmit((v) => createClientAccountMut.mutate(v))}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="cli-name">Client full name</Label>
                      <Input
                        id="cli-name"
                        placeholder="e.g. Priya Mehta (Client Demo)"
                        className="h-11 sm:h-9"
                        {...clientAccountForm.register('fullName')}
                      />
                      {clientAccountForm.formState.errors.fullName && (
                        <p className="text-xs text-red-600">
                          {clientAccountForm.formState.errors.fullName.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cli-email">Client login email</Label>
                      <Input
                        id="cli-email"
                        type="email"
                        placeholder="client@company.com"
                        className="h-11 sm:h-9"
                        {...clientAccountForm.register('email')}
                      />
                      {clientAccountForm.formState.errors.email && (
                        <p className="text-xs text-red-600">
                          {clientAccountForm.formState.errors.email.message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="cli-password">Client password</Label>
                        <button
                          type="button"
                          onClick={() => {
                            clientAccountForm.setValue('password', generateStrongClientPassword(), {
                              shouldValidate: true,
                            });
                            setShowClientPassword(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline py-0.5"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Generate password
                        </button>
                      </div>
                      <div className="relative">
                        <Input
                          id="cli-password"
                          type={showClientPassword ? 'text' : 'password'}
                          placeholder="Min 8 chars, 1 uppercase, 1 number"
                          className="h-11 sm:h-9 pr-11 font-mono text-xs"
                          {...clientAccountForm.register('password')}
                        />
                        <button
                          type="button"
                          onClick={() => setShowClientPassword((v) => !v)}
                          aria-label={showClientPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
                        >
                          {showClientPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      {clientAccountForm.formState.errors.password && (
                        <p className="text-xs text-red-600">
                          {clientAccountForm.formState.errors.password.message}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="cli-role">Demo access role</Label>
                      <select
                        id="cli-role"
                        {...clientAccountForm.register('role')}
                        className="flex h-11 sm:h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm"
                      >
                        <option value="CAMPAIGN_MANAGER">
                          Campaign Manager — Interactive Product Demo
                        </option>
                        <option value="VIEWER">Viewer — Read-Only Walkthrough</option>
                        <option value="AGENT">Support Agent — Inbox &amp; Contacts</option>
                        <option value="BUSINESS_ADMIN">Business Admin — Full Settings</option>
                      </select>
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={createClientAccountMut.isPending}
                    className="min-h-[44px] sm:min-h-[38px] bg-emerald-700 hover:bg-emerald-800 text-white"
                  >
                    {createClientAccountMut.isPending ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4 mr-2" />
                    )}
                    Create Client Login
                  </Button>
                </form>

                {latestCredentials && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>Shareable Client Credentials Ready</span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => copyCredentials(latestCredentials)}
                        className="min-h-[40px] sm:min-h-[34px] bg-emerald-700 hover:bg-emerald-800 text-white text-xs"
                      >
                        <Copy className="w-3.5 h-3.5 mr-1.5" />
                        Copy Client Credentials
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="rounded-md bg-white border border-emerald-200/80 px-3 py-2">
                        <div className="text-[11px] text-slate-500">Client · Role</div>
                        <div className="font-medium text-slate-900 truncate mt-0.5">
                          {latestCredentials.fullName} · {latestCredentials.roleLabel}
                        </div>
                      </div>
                      <div className="rounded-md bg-white border border-emerald-200/80 px-3 py-2">
                        <div className="text-[11px] text-slate-500">Login Email</div>
                        <div className="font-mono text-slate-900 truncate mt-0.5">
                          {latestCredentials.email}
                        </div>
                      </div>
                      <div className="rounded-md bg-white border border-emerald-200/80 px-3 py-2">
                        <div className="text-[11px] text-slate-500">Password (shown once)</div>
                        <div className="font-mono font-semibold text-slate-900 truncate mt-0.5">
                          {latestCredentials.password}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {canManageTeam && (
            <Card className="border-slate-200">
              <CardHeader>
                <CardTitle className="text-base">Invite Team Member</CardTitle>
                <CardDescription className="text-xs">
                  Assign scoped RBAC permissions for campaign operations or support inbox handling.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={inviteForm.handleSubmit((v) => inviteMut.mutate(v))}
                  className="flex flex-col sm:flex-row gap-3 items-start sm:items-end"
                >
                  <div className="flex-1 w-full space-y-1.5">
                    <Label htmlFor="inv-email">Team member email</Label>
                    <Input
                      id="inv-email"
                      type="email"
                      placeholder="manager@company.com"
                      className="h-11 sm:h-9"
                      {...inviteForm.register('email')}
                    />
                  </div>
                  <div className="w-full sm:w-52 space-y-1.5">
                    <Label htmlFor="inv-role">Role</Label>
                    <select
                      id="inv-role"
                      {...inviteForm.register('role')}
                      className="flex h-11 sm:h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm"
                    >
                      <option value="BUSINESS_ADMIN">Business Admin</option>
                      <option value="CAMPAIGN_MANAGER">Campaign Manager</option>
                      <option value="AGENT">Support Agent</option>
                      <option value="VIEWER">Viewer</option>
                    </select>
                  </div>
                  <Button
                    type="submit"
                    disabled={inviteMut.isPending}
                    className="min-h-[44px] sm:min-h-[36px] w-full sm:w-auto bg-emerald-700 hover:bg-emerald-800 text-white whitespace-nowrap"
                  >
                    <MailPlus className="w-4 h-4 mr-2" />
                    Send Invite
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {resetTarget && canManageAccounts && (
            <Card className="border-emerald-300 bg-emerald-50/40">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">
                  Set New Password for {resetTarget.fullName} ({resetTarget.email})
                </CardTitle>
                <CardDescription className="text-xs">
                  Existing active sessions for this user will be signed out automatically.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={resetPasswordForm.handleSubmit((v) =>
                    resetMemberPasswordMut.mutate({ memberId: resetTarget.id, password: v.password })
                  )}
                  className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
                >
                  <div className="flex-1 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="rst-password">New password</Label>
                      <button
                        type="button"
                        onClick={() => {
                          resetPasswordForm.setValue('password', generateStrongClientPassword(), {
                            shouldValidate: true,
                          });
                          setShowResetPassword(true);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Generate
                      </button>
                    </div>
                    <div className="relative">
                      <Input
                        id="rst-password"
                        type={showResetPassword ? 'text' : 'password'}
                        placeholder="Min 8 chars, 1 uppercase, 1 number"
                        className="h-11 sm:h-9 pr-11 font-mono text-xs bg-white"
                        {...resetPasswordForm.register('password')}
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetPassword((v) => !v)}
                        aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
                      >
                        {showResetPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    {resetPasswordForm.formState.errors.password && (
                      <p className="text-xs text-red-600">
                        {resetPasswordForm.formState.errors.password.message}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="submit"
                      disabled={resetMemberPasswordMut.isPending}
                      className="min-h-[44px] sm:min-h-[36px] bg-emerald-700 hover:bg-emerald-800 text-white"
                    >
                      {resetMemberPasswordMut.isPending ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      ) : null}
                      Save Password
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setResetTarget(null);
                        resetPasswordForm.reset({ password: '' });
                      }}
                      className="min-h-[44px] sm:min-h-[36px]"
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base">Active Members &amp; Client Logins</CardTitle>
            </CardHeader>
            <CardContent>
              {membersQuery.isLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : (
                <div className="space-y-6">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Member / Client</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Joined</TableHead>
                        {canManageAccounts && <TableHead className="text-right">Credentials</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(membersQuery.data?.members || []).map((m) => (
                        <TableRow key={m.id}>
                          <TableCell className="font-medium text-slate-900">{m.fullName}</TableCell>
                          <TableCell className="font-mono text-xs text-slate-600">{m.email}</TableCell>
                          <TableCell className="text-xs font-medium text-emerald-800">
                            {ROLE_LABELS[m.role]}
                          </TableCell>
                          <TableCell className="text-xs text-slate-500 tabular-nums">
                            {formatTimestampInTimezone(m.createdAt, tz)}
                          </TableCell>
                          {canManageAccounts && (
                            <TableCell className="text-right">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setResetTarget(m);
                                  resetPasswordForm.reset({ password: '' });
                                }}
                                className="min-h-[36px] text-xs"
                              >
                                <KeyRound className="w-3.5 h-3.5 mr-1.5" />
                                Set Password
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>

                  {(membersQuery.data?.invitations.length || 0) > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Pending Invitations
                      </h3>
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                        {membersQuery.data?.invitations.map((inv) => (
                          <div
                            key={inv.id}
                            className="flex items-center justify-between px-4 py-2.5 text-xs"
                          >
                            <div>
                              <span className="font-medium text-slate-900">{inv.email}</span>
                              <span className="text-slate-400 mx-2">·</span>
                              <span className="text-slate-600">{ROLE_LABELS[inv.role]}</span>
                            </div>
                            {canManageTeam && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => revokeInviteMut.mutate(inv.id)}
                                className="text-red-600 hover:text-red-700 h-8 text-xs"
                              >
                                <Trash2 className="w-3.5 h-3.5 mr-1" />
                                Revoke
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-700" />
                Active Device Sessions
              </CardTitle>
              <CardDescription className="text-xs">
                Review devices currently authenticated with your VSW Campaign AI account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {sessionsQuery.isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Device</TableHead>
                      <TableHead>IP Address</TableHead>
                      <TableHead>Last Active</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(sessionsQuery.data || []).map((ses) => (
                      <TableRow key={ses.id}>
                        <TableCell className="font-medium text-slate-900">
                          {ses.deviceLabel}
                          {ses.isCurrent && (
                            <span className="ml-2 text-[11px] font-medium text-emerald-700">
                              (Current)
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-slate-600">
                          {ses.ipAddress}
                        </TableCell>
                        <TableCell className="text-xs text-slate-500 tabular-nums">
                          {formatTimestampInTimezone(ses.lastSeenAt, tz)}
                        </TableCell>
                        <TableCell className="text-right">
                          {!ses.isCurrent && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => revokeSessionMut.mutate(ses.id)}
                              className="h-8 text-xs text-red-600"
                            >
                              Revoke
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base">Workspace Audit Log</CardTitle>
              <CardDescription className="text-xs">
                Immutable security and administrative actions recorded in UTC and rendered in {tz}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!canViewAudit ? (
                <p className="text-xs text-slate-500">
                  Audit logs require Business Owner or Business Admin permissions.
                </p>
              ) : auditQuery.isLoading ? (
                <Skeleton className="h-32 w-full" />
              ) : (auditQuery.data?.length || 0) === 0 ? (
                <p className="text-xs text-slate-500">No audit events recorded for this workspace yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Timestamp</TableHead>
                      <TableHead>Actor</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Resource</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(auditQuery.data || []).map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-xs text-slate-500 tabular-nums">
                          {formatTimestampInTimezone(log.createdAt, tz)}
                        </TableCell>
                        <TableCell className="text-xs text-slate-800">{log.actorEmail}</TableCell>
                        <TableCell className="font-mono text-xs font-medium text-slate-900">
                          {log.action}
                        </TableCell>
                        <TableCell className="text-xs text-slate-600">{log.resourceType}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
