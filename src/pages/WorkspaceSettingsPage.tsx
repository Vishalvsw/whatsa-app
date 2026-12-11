import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Building2,
  History,
  Loader2,
  MailPlus,
  Trash2,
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
} from '../../packages/types/index';
import {
  InviteMemberSchema,
  UpdateWorkspaceSchema,
  type InviteMemberInput,
  type UpdateWorkspaceInput,
} from '../../packages/validation/index';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';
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

export function WorkspaceSettingsPage() {
  const { activeWorkspace, user, refreshSession } = useAuth();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const validTabs = ['profile', 'team', 'audit'];
  const [tab, setTab] = useState(initialTab && validTabs.includes(initialTab) ? initialTab : 'profile');

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && validTabs.includes(t) && t !== tab) {
      setTab(t);
    }
  }, [searchParams, tab]);

  const wsId = activeWorkspace?.id;
  const tz = user?.timezone || activeWorkspace?.timezone || 'Asia/Kolkata';

  const canManageTeam = hasPermission(activeWorkspace?.role, 'team:invite');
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

  const membersQuery = useQuery({
    queryKey: ['workspace-members', wsId],
    enabled: Boolean(wsId),
    queryFn: () =>
      apiFetch<{ members: MemberRow[]; invitations: TeamInvitation[] }>(
        `/api/v1/workspaces/${wsId}/members`
      ),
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
        <h1 className="text-xl font-semibold text-slate-900">Workspace Settings</h1>
        <p className="text-xs text-slate-500 mt-1">
          Manage business identity, team roles, and audit trails for{' '}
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
            Team &amp; Roles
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

          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base">Workspace Members</CardTitle>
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
                        <TableHead>Member</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Joined</TableHead>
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

        <TabsContent value="audit">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base">Workspace Audit Log</CardTitle>
              <CardDescription className="text-xs">
                Immutable workspace and campaign actions recorded in UTC and rendered in {tz}.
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
