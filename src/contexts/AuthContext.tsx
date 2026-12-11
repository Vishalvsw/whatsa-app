import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthUser, WorkspaceWithRole } from '../../packages/types/index';
import type {
  BootstrapDemoInput,
  CreateWorkspaceInput,
  LoginInput,
  RegisterInput,
} from '../../packages/validation/index';
import { apiFetch, setAuthRequestContext } from '../lib/api';
import { signInWithGooglePopup, signOutFirebase, testFirestoreConnection } from '../lib/firebase';

interface AuthSessionResponse {
  user: AuthUser;
  token?: string;
  csrfToken: string;
  sessionId: string;
  activeWorkspaceId: string | null;
  workspaces: WorkspaceWithRole[];
  emailVerification?: {
    sent: boolean;
    deliveryMode: string;
    previewToken?: string;
  };
}

interface AuthContextValue {
  user: AuthUser | null;
  workspaces: WorkspaceWithRole[];
  activeWorkspace: WorkspaceWithRole | null;
  loading: boolean;
  firestoreConnected: boolean;
  login: (input: LoginInput) => Promise<void>;
  bootstrapDemo: (input: BootstrapDemoInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<AuthSessionResponse['emailVerification']>;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  switchWorkspace: (workspaceId: string) => Promise<void>;
  createWorkspace: (input: CreateWorkspaceInput) => Promise<WorkspaceWithRole>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceWithRole[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [firestoreConnected, setFirestoreConnected] = useState(false);

  const applyAuthResponse = useCallback((data: AuthSessionResponse) => {
    setUser(data.user);
    setWorkspaces(data.workspaces);
    const nextWsId = data.activeWorkspaceId || data.workspaces[0]?.id || null;
    setActiveWorkspaceId(nextWsId);
    setAuthRequestContext({
      token: data.token !== undefined ? data.token : undefined,
      csrfToken: data.csrfToken,
      workspaceId: nextWsId,
    });
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiFetch<AuthSessionResponse>('/api/v1/auth/me');
      applyAuthResponse(data);
    } catch {
      setUser(null);
      setWorkspaces([]);
      setActiveWorkspaceId(null);
      setAuthRequestContext({ token: null, csrfToken: null, workspaceId: null });
    } finally {
      setLoading(false);
    }
  }, [applyAuthResponse]);

  useEffect(() => {
    testFirestoreConnection().then(setFirestoreConnected).catch(() => setFirestoreConnected(false));
    refreshSession();
  }, [refreshSession]);

  const login = async (input: LoginInput) => {
    const data = await apiFetch<AuthSessionResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    applyAuthResponse(data);
  };

  const bootstrapDemo = async (input: BootstrapDemoInput) => {
    const data = await apiFetch<AuthSessionResponse>('/api/v1/auth/bootstrap-demo', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    applyAuthResponse(data);
  };

  const register = async (input: RegisterInput) => {
    const data = await apiFetch<AuthSessionResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    applyAuthResponse(data);
    return data.emailVerification;
  };

  const loginWithGoogle = async () => {
    const fbUser = await signInWithGooglePopup();
    const data = await apiFetch<AuthSessionResponse>('/api/v1/auth/google', {
      method: 'POST',
      body: JSON.stringify({
        firebaseUid: fbUser.uid,
        email: fbUser.email,
        fullName: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
        emailVerified: fbUser.emailVerified,
      }),
    });
    applyAuthResponse(data);
  };

  const logout = async () => {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout network error
    }
    await signOutFirebase();
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceId(null);
    setAuthRequestContext({ token: null, csrfToken: null, workspaceId: null });
  };

  const switchWorkspace = async (workspaceId: string) => {
    await apiFetch(`/api/v1/workspaces/${workspaceId}/switch`, { method: 'POST' });
    setActiveWorkspaceId(workspaceId);
    setAuthRequestContext({ workspaceId });
  };

  const createWorkspace = async (input: CreateWorkspaceInput) => {
    const created = await apiFetch<WorkspaceWithRole>('/api/v1/workspaces', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setWorkspaces((prev) => [created, ...prev]);
    setActiveWorkspaceId(created.id);
    setAuthRequestContext({ workspaceId: created.id });
    return created;
  };

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0] || null;

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        activeWorkspace,
        loading,
        firestoreConnected,
        login,
        bootstrapDemo,
        register,
        loginWithGoogle,
        logout,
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
