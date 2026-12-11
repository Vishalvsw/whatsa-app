import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  MessageSquare,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  BootstrapDemoSchema,
  LoginSchema,
  type BootstrapDemoInput,
  type LoginInput,
} from '../../../packages/validation/index';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { WhatsAppPhoneMockup } from '../../components/WhatsAppPhoneMockup';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { generateStrongClientPassword } from '../../lib/passwordGenerator';

interface BootstrapStatusResponse {
  hasUsers: boolean;
  showcaseWorkspaceName: string;
}

export function LoginPage() {
  const navigate = useNavigate();
  const { login, bootstrapDemo, loginWithGoogle } = useAuth();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showBootstrapPassword, setShowBootstrapPassword] = useState(true);
  const [bootstrapAvailable, setBootstrapAvailable] = useState(false);
  const [showcaseName, setShowcaseName] = useState('VSW Retail Hub');
  const [mode, setMode] = useState<'signin' | 'bootstrap'>('signin');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(LoginSchema),
  });

  const bootstrapForm = useForm<BootstrapDemoInput>({
    resolver: zodResolver(BootstrapDemoSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      workspaceName: 'VSW Retail Hub',
    },
  });

  useEffect(() => {
    let active = true;
    apiFetch<BootstrapStatusResponse>('/api/v1/auth/bootstrap-status')
      .then((res) => {
        if (!active) return;
        const canBootstrap = !res.hasUsers;
        setBootstrapAvailable(canBootstrap);
        if (res.showcaseWorkspaceName) {
          setShowcaseName(res.showcaseWorkspaceName);
          bootstrapForm.setValue('workspaceName', res.showcaseWorkspaceName);
        }
        if (canBootstrap) {
          setMode('bootstrap');
        }
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to reach authentication server';
        setAuthError(`Demo setup check failed: ${msg}`);
      });
    return () => {
      active = false;
    };
  }, [bootstrapForm]);

  async function onSubmit(values: LoginInput) {
    setAuthError(null);
    try {
      await login(values);
      toast.success('Signed in to VSW Campaign AI');
      navigate('/app/overview');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in';
      setAuthError(msg);
      toast.error(msg);
    }
  }

  async function onBootstrapSubmit(values: BootstrapDemoInput) {
    setAuthError(null);
    try {
      await bootstrapDemo(values);
      toast.success('Demo login created and workspace opened');
      navigate('/app/overview');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create demo login';
      setAuthError(msg);
      toast.error(msg);
    }
  }

  async function handleGoogleLogin() {
    setGoogleLoading(true);
    setAuthError(null);
    try {
      await loginWithGoogle();
      toast.success('Signed in with Google');
      navigate('/app/overview');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed';
      setAuthError(message);
      toast.error(message);
    } finally {
      setGoogleLoading(false);
    }
  }

  function handleGenerateBootstrapPassword() {
    const generated = generateStrongClientPassword();
    bootstrapForm.setValue('password', generated, { shouldValidate: true });
    setShowBootstrapPassword(true);
  }

  async function handleCopyBootstrapCredentials() {
    const email = bootstrapForm.getValues('email').trim();
    const password = bootstrapForm.getValues('password');
    if (!email || !password) {
      toast.error('Enter an email and password before copying credentials.');
      return;
    }
    const loginUrl = `${window.location.origin}/auth/login`;
    const summary = `VSW Campaign AI — Product Demo Access\nURL: ${loginUrl}\nEmail: ${email}\nPassword: ${password}`;
    try {
      await navigator.clipboard.writeText(summary);
      toast.success('Demo credentials copied');
    } catch {
      toast.error('Clipboard access unavailable');
    }
  }

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-white">
      {/* Left Showcase Column */}
      <section className="relative hidden lg:flex flex-col items-center justify-center px-10 py-12 overflow-hidden bg-[linear-gradient(to_right,rgba(15,23,42,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,23,42,0.03)_1px,transparent_1px)] [background-size:44px_44px] bg-slate-50/40">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_58%,rgba(22,163,74,0.14),transparent_60%)]" />

        <div className="relative z-10 max-w-lg text-center space-y-4 mb-10">
          <h1 className="font-display text-4xl xl:text-[42px] font-bold tracking-tight text-slate-900 leading-[1.15] text-balance">
            AI-Based <span className="text-emerald-600">WhatsApp</span>
            <br />
            Marketing Platform
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-2.5 text-sm font-medium text-slate-700">
            <span>Personal</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-emerald-700 font-semibold">Virtual Button</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span>Brand Name</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-emerald-700 font-semibold">International</span>
          </div>
        </div>

        <div className="relative z-10">
          <WhatsAppPhoneMockup
            tilted
            businessName="VSW Style Hub"
            subtitle="Business account"
            promoBannerTitle="WEEKEND SALE"
            promoBannerHighlight="20% OFF"
            bodyText="New arrivals are in. Visit us this weekend."
            ctaText="Call Now"
            secondaryCtaText="Visit Us"
            timestamp="10:30 AM"
          />
        </div>
      </section>

      {/* Right Sign-In Column with Crisp Emerald Vertical Divider */}
      <section className="relative flex flex-col items-center justify-center px-5 py-10 sm:px-10 lg:border-l-2 lg:border-emerald-500 bg-[linear-gradient(to_right,rgba(15,23,42,0.025)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,23,42,0.025)_1px,transparent_1px)] [background-size:44px_44px] bg-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_82%,rgba(22,163,74,0.10),transparent_55%)]" />

        <div className="relative z-10 w-full max-w-[430px] rounded-2xl bg-white border border-slate-200/90 shadow-[0_18px_50px_-15px_rgba(15,23,42,0.14)] p-6 sm:p-9 space-y-5">
          {/* Brand Lockup */}
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full border-2 border-slate-900 bg-white flex items-center justify-center">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              VSW Campaign AI
            </span>
          </Link>

          {bootstrapAvailable && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setMode('bootstrap');
                }}
                className={`min-h-[40px] sm:min-h-[34px] px-3 text-xs font-semibold rounded-md transition-colors touch-manipulation ${
                  mode === 'bootstrap'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Demo Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setMode('signin');
                }}
                className={`min-h-[40px] sm:min-h-[34px] px-3 text-xs font-semibold rounded-md transition-colors touch-manipulation ${
                  mode === 'signin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
            </div>
          )}

          {mode === 'bootstrap' && bootstrapAvailable ? (
            <>
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Set up demo login
                </h2>
                <p className="text-sm text-slate-500">
                  Create your login and password to unlock the {showcaseName} showcase and create client accounts.
                </p>
              </div>

              <form onSubmit={bootstrapForm.handleSubmit(onBootstrapSubmit)} className="space-y-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="boot-name" className="text-xs font-semibold text-slate-800">
                    Your Name or Client Name
                  </Label>
                  <Input
                    id="boot-name"
                    placeholder="e.g. Raj Sharma (Demo Owner)"
                    className="h-11 sm:h-10 rounded-lg border-slate-200 focus-visible:border-emerald-600 focus-visible:ring-emerald-600/20"
                    {...bootstrapForm.register('fullName')}
                  />
                  {bootstrapForm.formState.errors.fullName && (
                    <p className="text-xs text-red-600">
                      {bootstrapForm.formState.errors.fullName.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="boot-email" className="text-xs font-semibold text-slate-800">
                    Login Email
                  </Label>
                  <Input
                    id="boot-email"
                    type="email"
                    autoComplete="email"
                    placeholder="demo@vswclient.com"
                    className="h-11 sm:h-10 rounded-lg border-slate-200 focus-visible:border-emerald-600 focus-visible:ring-emerald-600/20"
                    {...bootstrapForm.register('email')}
                  />
                  {bootstrapForm.formState.errors.email && (
                    <p className="text-xs text-red-600">
                      {bootstrapForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="boot-password" className="text-xs font-semibold text-slate-800">
                      Password
                    </Label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateBootstrapPassword}
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline py-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Generate
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyBootstrapCredentials}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 py-1"
                      >
                        <Copy className="w-3 h-3" />
                        Copy
                      </button>
                    </div>
                  </div>
                  <div className="relative">
                    <Input
                      id="boot-password"
                      type={showBootstrapPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Min 8 chars, 1 uppercase, 1 number"
                      className="h-11 sm:h-10 pr-11 rounded-lg border-slate-200 font-mono text-xs focus-visible:border-emerald-600 focus-visible:ring-emerald-600/20"
                      {...bootstrapForm.register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowBootstrapPassword((v) => !v)}
                      aria-label={showBootstrapPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
                    >
                      {showBootstrapPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {bootstrapForm.formState.errors.password && (
                    <p className="text-xs text-red-600">
                      {bootstrapForm.formState.errors.password.message}
                    </p>
                  )}
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 text-xs text-emerald-900 leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                    <span>{authError}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={bootstrapForm.formState.isSubmitting}
                  className="w-full h-11 sm:h-10 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
                >
                  {bootstrapForm.formState.isSubmitting ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <KeyRound className="w-4 h-4 mr-2" />
                  )}
                  Create Login & Launch Demo
                </Button>
              </form>
            </>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
                  Welcome back
                </h2>
                <p className="text-sm text-slate-500">Sign in to your account</p>
              </div>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-xs font-semibold text-slate-800">
                    Work Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    className="h-11 sm:h-10 rounded-lg border-slate-200 focus-visible:border-emerald-600 focus-visible:ring-emerald-600/20"
                    {...register('email')}
                  />
                  {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password" className="text-xs font-semibold text-slate-800">
                      Password
                    </Label>
                    <Link
                      to="/auth/forgot-password"
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      className="h-11 sm:h-10 pr-11 rounded-lg border-slate-200 focus-visible:border-emerald-600 focus-visible:ring-emerald-600/20"
                      {...register('password')}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {errors.password && (
                    <p className="text-xs text-red-600">{errors.password.message}</p>
                  )}
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 text-xs text-emerald-900 leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                    <span>{authError}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={isSubmitting || googleLoading}
                  className="w-full h-11 sm:h-10 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                  Sign in
                </Button>
              </form>
            </>
          )}

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-[11px]">
              <span className="bg-white px-2.5 text-slate-400">Or continue with</span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleGoogleLogin}
            disabled={googleLoading || isSubmitting || bootstrapForm.formState.isSubmitting}
            className="w-full h-11 sm:h-10 border-slate-200 text-slate-700 hover:bg-slate-50 rounded-lg"
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            )}
            Continue with Google
          </Button>

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>New client workspace?</span>
            <Link to="/auth/register" className="font-semibold text-emerald-700 hover:underline py-1">
              Create organization
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
