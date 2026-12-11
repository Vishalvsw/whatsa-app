import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  KeyRound,
  Loader2,
  MessageSquare,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch } from '../../lib/api';
import { useAuth, type DummyPersona } from '../../contexts/AuthContext';

interface DummyAccountOption {
  persona: DummyPersona;
  title: string;
  roleLabel: string;
  email: string;
  password: string;
  scopeSummary: string;
}

interface BootstrapStatusResponse {
  hasUsers: boolean;
  showcaseWorkspaceName: string;
  dummyLoginEnabled?: boolean;
  dummyLoginRequiresSecret?: boolean;
}

const DUMMY_ACCOUNTS: DummyAccountOption[] = [
  {
    persona: 'owner',
    title: 'Rahul Sharma',
    roleLabel: 'Business Owner',
    email: 'owner.demo@vswcampaign.ai',
    password: 'DemoPass123',
    scopeSummary: 'Full access · Credits & billing · Campaigns · Team logins',
  },
  {
    persona: 'manager',
    title: 'Priya Nair',
    roleLabel: 'Campaign Manager',
    email: 'manager.demo@vswcampaign.ai',
    password: 'DemoPass123',
    scopeSummary: 'Contacts import · Templates · Bulk dispatch · Approvals',
  },
  {
    persona: 'agent',
    title: 'Kiran Patel',
    roleLabel: 'Support Agent',
    email: 'agent.demo@vswcampaign.ai',
    password: 'DemoPass123',
    scopeSummary: 'Read workspace · Contacts · Templates · AI FAQ support',
  },
];

export function DummyLoginPage() {
  const navigate = useNavigate();
  const { loginDummy } = useAuth();
  const [loadingPersona, setLoadingPersona] = useState<DummyPersona | null>(null);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dummyEnabled, setDummyEnabled] = useState<boolean | null>(null);
  const [requiresPasscode, setRequiresPasscode] = useState(false);
  const [passcode, setPasscode] = useState('');

  useEffect(() => {
    let active = true;
    apiFetch<BootstrapStatusResponse>('/api/v1/auth/bootstrap-status')
      .then((status) => {
        if (!active) return;
        setDummyEnabled(status.dummyLoginEnabled !== false);
        setRequiresPasscode(Boolean(status.dummyLoginRequiresSecret));
      })
      .catch(() => {
        if (!active) return;
        setDummyEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleDummySignIn(persona: DummyPersona) {
    if (!dummyEnabled) return;
    if (requiresPasscode && !passcode.trim()) {
      const msg = 'Enter the demo authorization passcode configured on the server.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setLoadingPersona(persona);
    setErrorMsg(null);
    try {
      await loginDummy(persona, passcode);
      toast.success('Signed in with dummy demo account');
      navigate('/app/overview');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to start dummy session';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoadingPersona(null);
    }
  }

  async function handleCopyCredentials(account: DummyAccountOption) {
    const text = `VSW Campaign AI — Dummy Login\nURL: ${window.location.origin}/auth/login\nEmail: ${account.email}\nPassword: ${account.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedEmail(account.email);
      toast.success(`Copied credentials for ${account.roleLabel}`);
      setTimeout(() => setCopiedEmail(null), 2000);
    } catch {
      toast.error('Clipboard access unavailable');
    }
  }

  function handleUseOnLoginForm(account: DummyAccountOption) {
    navigate('/auth/login', {
      state: { email: account.email, password: account.password },
    });
  }

  return (
    <div className="min-h-screen w-full bg-slate-50 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg border border-slate-200 bg-emerald-50 flex items-center justify-center">
              <MessageSquare className="w-4 h-4 text-emerald-700" />
            </div>
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900">
              VSW Campaign AI
            </span>
          </Link>

          <Link
            to="/auth/login"
            className="min-h-[40px] px-3 py-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Standard Login</span>
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
        <div className="max-w-2xl space-y-2">
          <div className="text-xs font-medium text-emerald-700">
            Demo Access · VSW Retail Hub Workspace
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
            Dummy Login Page
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Pick a preset dummy account to open the live dashboard immediately, or copy the email and password to test the standard login screen.
          </p>
        </div>

        {dummyEnabled === false && (
          <div
            role="status"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-950"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-700" />
              <div className="space-y-1">
                <div className="font-semibold">Dummy login is disabled in production</div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  Create a real workspace account or sign in with your email and password. To authorize demo access in production, set ENABLE_DUMMY_LOGIN=true and DUMMY_LOGIN_SECRET in your server environment variables.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/auth/register"
                className="min-h-[40px] px-4 py-2 inline-flex items-center justify-center rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap"
              >
                Create Account
              </Link>
              <Link
                to="/auth/login"
                className="min-h-[40px] px-4 py-2 inline-flex items-center justify-center rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap"
              >
                Sign In
              </Link>
            </div>
          </div>
        )}

        {dummyEnabled === true && requiresPasscode && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 max-w-md space-y-2">
            <Label htmlFor="dummy-passcode" className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-emerald-700" />
              <span>Demo Authorization Passcode</span>
            </Label>
            <Input
              id="dummy-passcode"
              type="password"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter server-configured demo passcode"
              className="h-11 sm:h-10 rounded-lg border-slate-200 focus-visible:border-emerald-700 focus-visible:ring-emerald-700/20"
            />
            <p className="text-xs text-slate-500">
              Required in production to authorize demo workspace access.
            </p>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {DUMMY_ACCOUNTS.map((account) => {
            const isLoading = loadingPersona === account.persona;
            const isCopied = copiedEmail === account.email;

            return (
              <div
                key={account.persona}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6"
              >
                <div className="space-y-4">
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-emerald-700">{account.roleLabel}</div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      {account.title}
                    </h2>
                    <p className="text-xs text-slate-500 leading-relaxed">{account.scopeSummary}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Email</span>
                      <span className="font-mono text-slate-800 truncate">{account.email}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500 shrink-0">Password</span>
                      <span className="font-mono text-slate-800 tabular-nums">{account.password}</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Button
                    type="button"
                    disabled={dummyEnabled !== true || loadingPersona !== null}
                    onClick={() => handleDummySignIn(account.persona)}
                    className="w-full min-h-[44px] sm:min-h-[40px] bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg"
                  >
                    {isLoading ? (
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                      <ArrowRight className="w-4 h-4 mr-2" />
                    )}
                    <span>Sign In Now</span>
                  </Button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleUseOnLoginForm(account)}
                      className="min-h-[40px] sm:min-h-[36px] px-2.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      Fill on Login
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyCredentials(account)}
                      className="min-h-[40px] sm:min-h-[36px] px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
