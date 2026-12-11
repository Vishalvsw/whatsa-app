import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, MessageSquare } from 'lucide-react';
import { toast } from 'sonner';
import { LoginSchema, type LoginInput } from '../../../packages/validation/index';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { WhatsAppPhoneMockup } from '../../components/WhatsAppPhoneMockup';
import { useAuth } from '../../contexts/AuthContext';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const prefill = (location.state as { email?: string; password?: string } | null) || null;

  const [authError, setAuthError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(LoginSchema),
    defaultValues: {
      email: prefill?.email || '',
      password: prefill?.password || '',
    },
  });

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

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-white">
      {/* Left Brand & Product Showcase */}
      <section className="relative hidden lg:flex flex-col items-center justify-center px-10 py-12 overflow-hidden bg-slate-50 border-r border-slate-200">
        <div className="relative z-10 max-w-lg text-center space-y-4 mb-10">
          <h1 className="font-display text-4xl xl:text-[42px] font-bold tracking-tight text-slate-900 leading-[1.15] text-balance">
            AI-Based <span className="text-emerald-700">WhatsApp</span>
            <br />
            Marketing Platform
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-2.5 text-sm font-medium text-slate-600">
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

      {/* Right Fresh Sign-In Column */}
      <section className="flex flex-col items-center justify-center px-5 py-10 sm:px-10 bg-white">
        <div className="w-full max-w-[420px] rounded-xl bg-white border border-slate-200 p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <Link to="/" className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <div className="w-9 h-9 rounded-lg border border-slate-200 bg-emerald-50 flex items-center justify-center">
                <MessageSquare className="w-4 h-4 text-emerald-700" />
              </div>
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                VSW Campaign AI
              </span>
            </Link>
            <Link
              to="/"
              className="text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0"
            >
              Back to site
            </Link>
          </div>

          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900 text-balance">
              Sign in to workspace
            </h2>
            <p className="text-sm text-slate-500">
              Enter your account email and password, or launch the dummy login page for product demos.
            </p>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-semibold text-slate-800">
                Email Address
              </Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="you@company.com"
                className="h-11 sm:h-10 rounded-lg border-slate-200 focus-visible:border-emerald-700 focus-visible:ring-emerald-700/20"
                {...register('email')}
              />
              {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs font-semibold text-slate-800">
                Password
              </Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  className="h-11 sm:h-10 pr-11 rounded-lg border-slate-200 focus-visible:border-emerald-700 focus-visible:ring-emerald-700/20"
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
              {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
            </div>

            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>{authError}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-xs">
              <Link
                to="/auth/forgot-password"
                className="font-medium text-slate-500 hover:text-slate-900"
              >
                Forgot password?
              </Link>
              <Link
                to="/auth/register"
                className="font-semibold text-emerald-700 hover:text-emerald-800"
              >
                Create workspace
              </Link>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-11 sm:h-10 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg transition-colors"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              <span>Sign In</span>
            </Button>
          </form>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span>Testing or presenting a client demo?</span>
            </div>
            <Link
              to="/auth/dummy-login"
              className="w-full min-h-[44px] sm:min-h-[40px] px-4 py-2 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-900 transition-colors whitespace-nowrap"
            >
              <span>Go to Dummy Login</span>
              <ArrowRight className="w-4 h-4 text-emerald-700" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
