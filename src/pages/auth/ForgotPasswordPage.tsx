import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2, MailCheck } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';
import { ForgotPasswordSchema } from '../../../packages/validation/index';
import { apiFetch } from '../../lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type FormValues = z.infer<typeof ForgotPasswordSchema>;

export function ForgotPasswordPage() {
  const [result, setResult] = useState<{ message: string; previewToken?: string } | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(ForgotPasswordSchema) });

  async function onSubmit(values: FormValues) {
    try {
      const res = await apiFetch<{ ok: boolean; message: string; previewToken?: string }>(
        '/api/v1/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify(values),
        }
      );
      setResult(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Request failed');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <Card className="max-w-md w-full border-slate-200">
        <CardHeader>
          <CardTitle className="text-lg">Reset your password</CardTitle>
          <CardDescription className="text-xs">
            Enter your work email to generate a secure password reset token.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {result ? (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-slate-700 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-emerald-900">
                  <MailCheck className="w-4 h-4" />
                  Reset Instructions
                </div>
                <p>{result.message}</p>
                {result.previewToken && (
                  <code className="block p-2 rounded bg-white border border-emerald-200 font-mono text-[11px] break-all">
                    {result.previewToken}
                  </code>
                )}
              </div>
              {result.previewToken && (
                <Link
                  to={`/auth/reset-password?token=${encodeURIComponent(result.previewToken)}`}
                  className="inline-flex w-full items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  Continue to Reset Password
                </Link>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="forgot-email">Work email</Label>
                <Input id="forgot-email" type="email" placeholder="you@company.com" {...register('email')} />
                {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
              </div>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-emerald-700 hover:bg-emerald-800 text-white"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Request Reset Token
              </Button>
            </form>
          )}
          <div className="text-center text-xs">
            <Link to="/auth/login" className="text-emerald-700 font-medium hover:underline">
              Back to Sign in
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
