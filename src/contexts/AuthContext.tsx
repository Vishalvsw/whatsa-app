import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthUser, WorkspaceWithRole } from '../../packages/types/index';
import type { CreateWorkspaceInput } from '../../packages/validation/index';
import { apiFetch, setAuthRequestContext } from '../lib/api';
import { testFirestoreConnection } from '../lib/firebase';

interface WorkspaceSessionResponse {
  user: AuthUser;
  token?: string;
  csrfToken?: string;
  sessionId?: string;
  activeWorkspaceId: string | null;
  workspaces: WorkspaceWithRole[];
}

interface AuthContextValue {
  user: AuthUser;
  workspaces: WorkspaceWithRole[];
  activeWorkspace: WorkspaceWithRole;
  loading: boolean;
  firestoreConnected: boolean;
  switchWorkspace: (workspaceId: string) => Promise<void>;
  createWorkspace: (input: CreateWorkspaceInput) => Promise<WorkspaceWithRole>;
  refreshSession: () => Promise<void>;
}

const ACTIVE_WORKSPACE_STORAGE_KEY = 'vsw_active_workspace_id';

const DEFAULT_USER: AuthUser = {
  id: 'usr_vsw_owner',
  email: 'owner@vswretailhub.in',
  fullName: 'Rahul Sharma',
  emailVerified: true,
  authProvider: 'PASSWORD',
  firebaseUid: null,
  timezone: 'Asia/Kolkata',
  platformRole: 'USER',
  createdAt: '2026-01-01T00:00:00.000Z',
};

const DEFAULT_WORKSPACE: WorkspaceWithRole = {
  id: 'ws_vsw_retail_hub',
  organizationId: 'org_vsw_default',
  name: 'VSW Retail Hub',
  businessType: 'RETAIL',
  timezone: 'Asia/Kolkata',
  countryCode: 'IN',
  website: 'https://vswdatasolutions.example.com',
  supportPhone: '+91 80 4123 9000',
  isDemo: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  role: 'BUSINESS_OWNER',
  planTier: 'GROWTH',
  organizationName: 'VSW Data Solutions Demo Org',
};

function readStoredWorkspaceId(): string | null {
  try {
    return window.localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function persistWorkspaceId(workspaceId: string | null) {
  try {
    if (workspaceId) {
      window.localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, workspaceId);
    }
  } catch {
    // Ignore storage errors
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialWsId = readStoredWorkspaceId() || DEFAULT_WORKSPACE.id;
  const [user, setUser] = useState<AuthUser>(DEFAULT_USER);
  const [workspaces, setWorkspaces] = useState<WorkspaceWithRole[]>([DEFAULT_WORKSPACE]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(initialWsId);
  const [loading, setLoading] = useState(true);
  const [firestoreConnected, setFirestoreConnected] = useState(false);

  setAuthRequestContext({ workspaceId: activeWorkspaceId });

  const applyWorkspaceResponse = useCallback((data: WorkspaceSessionResponse) => {
    const resolvedUser = data.user || DEFAULT_USER;
    const resolvedWorkspaces =
      data.workspaces && data.workspaces.length > 0 ? data.workspaces : [DEFAULT_WORKSPACE];
    const storedId = readStoredWorkspaceId();
    const preferredId =
      (storedId && resolvedWorkspaces.some((w) => w.id === storedId) ? storedId : null) ||
      (data.activeWorkspaceId && resolvedWorkspaces.some((w) => w.id === data.activeWorkspaceId)
        ? data.activeWorkspaceId
        : null) ||
      resolvedWorkspaces[0].id;

    setUser(resolvedUser);
    setWorkspaces(resolvedWorkspaces);
    setActiveWorkspaceId(preferredId);
    persistWorkspaceId(preferredId);
    setAuthRequestContext({
      token: data.token !== undefined ? data.token : undefined,
      csrfToken: data.csrfToken || null,
      workspaceId: preferredId,
    });
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiFetch<WorkspaceSessionResponse>('/api/v1/auth/me');
      applyWorkspaceResponse(data);
    } catch {
      setUser(DEFAULT_USER);
      setWorkspaces([DEFAULT_WORKSPACE]);
      setActiveWorkspaceId(DEFAULT_WORKSPACE.id);
      setAuthRequestContext({ token: null, csrfToken: null, workspaceId: DEFAULT_WORKSPACE.id });
    } finally {
      setLoading(false);
    }
  }, [applyWorkspaceResponse]);

  useEffect(() => {
    testFirestoreConnection().then(setFirestoreConnected).catch(() => setFirestoreConnected(false));
    refreshSession();
  }, [refreshSession]);

  const switchWorkspace = async (workspaceId: string) => {
    setActiveWorkspaceId(workspaceId);
    persistWorkspaceId(workspaceId);
    setAuthRequestContext({ workspaceId });
    try {
      await apiFetch(`/api/v1/workspaces/${workspaceId}/switch`, { method: 'POST' });
    } catch {
      // Keep client workspace selection even if serverless state was reset
    }
  };

  const createWorkspace = async (input: CreateWorkspaceInput) => {
    const created = await apiFetch<WorkspaceWithRole>('/api/v1/workspaces', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setWorkspaces((prev) => [created, ...prev.filter((w) => w.id !== created.id)]);
    setActiveWorkspaceId(created.id);
    persistWorkspaceId(created.id);
    setAuthRequestContext({ workspaceId: created.id });
    return created;
  };

  const activeWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || DEFAULT_WORKSPACE;

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        activeWorkspace,
        loading,
        firestoreConnected,
        switchWorkspace,
        createWorkspace,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
