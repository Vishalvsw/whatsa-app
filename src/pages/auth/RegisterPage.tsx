import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, CheckCircle2, Loader2, MessageSquare } from 'lucide-react';
import { toast } from 'sonner';
import { BUSINESS_TYPE_LABELS } from '../../../packages/shared/index';
import { RegisterSchema, type RegisterInput } from '../../../packages/validation/index';
import type { BusinessType } from '../../../packages/types/index';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { WhatsAppPhoneMockup } from '../../components/WhatsAppPhoneMockup';
import { useAuth } from '../../contexts/AuthContext';

export function RegisterPage() {
  const navigate = useNavigate();
  const { register: registerAccount } = useAuth();
  const [verifyTokenPreview, setVerifyTokenPreview] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(RegisterSchema),
    defaultValues: {
      businessType: 'RETAIL',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
    },
  });

  async function onSubmit(values: RegisterInput) {
    try {
      const verifyMeta = await registerAccount(values);
      toast.success('Organization and workspace created');
      if (verifyMeta?.previewToken) {
        setVerifyTokenPreview(verifyMeta.previewToken);
      } else {
        navigate('/app/overview');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Registration failed');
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

      {/* Right Registration Card Column */}
      <section className="relative flex flex-col items-center justify-center px-5 py-10 sm:px-10 lg:border-l-2 lg:border-emerald-500 bg-[linear-gradient(to_right,rgba(15,23,42,0.025)_1px,transparent_1px),linear-gradient(to_bottom,rgba(15,23,42,0.025)_1px,transparent_1px)] [background-size:44px_44px] bg-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_82%,rgba(22,163,74,0.10),transparent_55%)]" />

        <div className="relative z-10 w-full max-w-lg rounded-2xl bg-white border border-slate-200/90 shadow-[0_18px_50px_-15px_rgba(15,23,42,0.14)] p-7 sm:p-8 space-y-5">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full border-2 border-slate-900 bg-white flex items-center justify-center">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              VSW Campaign AI
            </span>
          </Link>

          <div className="space-y-1">
            <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
              Create your organization
            </h2>
            <p className="text-sm text-slate-500">
              Launch an isolated multi-tenant workspace for your business
            </p>
          </div>

          {verifyTokenPreview ? (
            <div className="space-y-4 py-2">
              <div className="flex items-start gap-3 p-4 rounded-lg bg-emerald-50 border border-emerald-200">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-slate-700">
                  <div className="font-semibold text-slate-900">Account created — verify your email</div>
                  <p>
                    SMTP email delivery is not configured in this sandbox. Use this verification token to
                    verify your account:
                  </p>
                  <code className="block p-2 rounded bg-white border border-emerald-200 font-mono text-[11px] break-all text-slate-900">
                    {verifyTokenPreview}
                  </code>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  type="button"
                  onClick={() => navigate(`/auth/verify-email?token=${encodeURIComponent(verifyTokenPreview)}`)}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  Verify Email Now
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => navigate('/app/overview')}
                  className="flex-1"
                >
                  Continue to Workspace
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="fullName" className="text-xs font-semibold text-slate-800">
                    Full name
                  </Label>
                  <Input id="fullName" placeholder="Aarav Sharma" {...register('fullName')} />
                  {errors.fullName && <p className="text-xs text-red-600">{errors.fullName.message}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="text-xs font-semibold text-slate-800">
                    Work email
                  </Label>
                  <Input id="email" type="email" placeholder="aarav@school.edu" {...register('email')} />
                  {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="organizationName" className="text-xs font-semibold text-slate-800">
                    Organization name
                  </Label>
                  <Input
                    id="organizationName"
                    placeholder="Iqbal Patel School"
                    {...register('organizationName')}
                  />
                  {errors.organizationName && (
                    <p className="text-xs text-red-600">{errors.organizationName.message}</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="businessType" className="text-xs font-semibold text-slate-800">
                    Industry type
                  </Label>
                  <select
                    id="businessType"
                    {...register('businessType')}
                    className="flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-emerald-600"
                  >
                    {(Object.keys(BUSINESS_TYPE_LABELS) as BusinessType[]).map((bt) => (
                      <option key={bt} value={bt}>
                        {BUSINESS_TYPE_LABELS[bt]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="password" className="text-xs font-semibold text-slate-800">
                    Password
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="Min 8 chars, 1 upper & 1 number"
                    {...register('password')}
                  />
                  {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="timezone" className="text-xs font-semibold text-slate-800">
                    Timezone
                  </Label>
                  <Input id="timezone" {...register('timezone')} />
                  {errors.timezone && <p className="text-xs text-red-600">{errors.timezone.message}</p>}
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-10 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Create Workspace
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </form>
          )}

          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Already have an account?</span>
            <Link to="/auth/login" className="font-semibold text-emerald-700 hover:underline">
              Sign in
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
