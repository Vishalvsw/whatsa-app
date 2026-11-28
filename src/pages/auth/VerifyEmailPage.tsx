import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const [token, setToken] = useState(params.get('token') || '');
  const [submitting, setSubmitting] = useState(false);
  const [verified, setVerified] = useState(false);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/api/v1/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      await refreshSession();
      setVerified(true);
      toast.success('Email verified successfully');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <Card className="max-w-md w-full border-slate-200">
        <CardHeader>
          <CardTitle className="text-lg">Verify your work email</CardTitle>
          <CardDescription className="text-xs">
            Confirm your verification token to activate workspace compliance controls.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {verified ? (
            <div className="space-y-3 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
              <p className="text-sm font-medium text-slate-900">Your email is verified.</p>
              <Button
                type="button"
                onClick={() => navigate('/app/overview')}
                className="w-full bg-emerald-700 hover:bg-emerald-800 text-white"
              >
                Open Workspace
              </Button>
            </div>
          ) : (
            <form onSubmit={handleVerify} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="verify-token">Verification token</Label>
                <Input
                  id="verify-token"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste verification token"
                  required
                />
              </div>
              <Button
                type="submit"
                disabled={submitting}
                className="w-full bg-emerald-700 hover:bg-emerald-800 text-white"
              >
                {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Verify Email
              </Button>
            </form>
          )}
          <div className="text-center text-xs">
            <Link to="/app/overview" className="text-slate-600 hover:underline">
              Return to workspace
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
