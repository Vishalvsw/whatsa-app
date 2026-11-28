import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { MessageSquare, ArrowRight, Loader2, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { BUSINESS_TYPE_LABELS } from '../../../packages/shared/index';
import { RegisterSchema, type RegisterInput } from '../../../packages/validation/index';
import type { BusinessType } from '../../../packages/types/index';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-lg mb-6 flex flex-col items-center">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-emerald-700 flex items-center justify-center">
            <MessageSquare className="w-5 h-5 text-white" />
          </div>
          <div>
            <div className="font-display font-bold text-base text-slate-900">VSW Campaign AI</div>
            <div className="text-[11px] text-slate-500">VSW Data Solutions</div>
          </div>
        </Link>
      </div>

      <Card className="sm:mx-auto sm:w-full sm:max-w-lg border-slate-200 shadow-sm">
        <CardHeader className="space-y-1">
          <CardTitle className="text-xl font-semibold text-slate-900">Create your organization</CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Launch an isolated multi-tenant workspace for your business
          </CardDescription>
        </CardHeader>
        <CardContent>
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
                  className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white"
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
                  <Label htmlFor="fullName">Full name</Label>
                  <Input id="fullName" placeholder="Aarav Sharma" {...register('fullName')} />
                  {errors.fullName && <p className="text-xs text-red-600">{errors.fullName.message}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email">Work email</Label>
                  <Input id="email" type="email" placeholder="aarav@school.edu" {...register('email')} />
                  {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label htmlFor="organizationName">Business / Organization name</Label>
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
                  <Label htmlFor="businessType">Industry type</Label>
                  <select
                    id="businessType"
                    {...register('businessType')}
                    className="flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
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
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="Min 8 chars, 1 uppercase & 1 number"
                    {...register('password')}
                  />
                  {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="timezone">Timezone</Label>
                  <Input id="timezone" {...register('timezone')} />
                  {errors.timezone && <p className="text-xs text-red-600">{errors.timezone.message}</p>}
                </div>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-10 bg-emerald-700 hover:bg-emerald-800 text-white mt-2"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Create Organization & Workspace
                <ArrowRight className="w-4 h-4 ml-2" />
              </Button>
            </form>
          )}

          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Already have an account?</span>
            <Link to="/auth/login" className="font-semibold text-emerald-700 hover:underline">
              Sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
