import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Building2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { BUSINESS_TYPE_LABELS } from '../../packages/shared/index';
import { CreateWorkspaceSchema, type CreateWorkspaceInput } from '../../packages/validation/index';
import type { BusinessType } from '../../packages/types/index';
import { useAuth } from '../contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function OnboardingPage() {
  const navigate = useNavigate();
  const { createWorkspace } = useAuth();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateWorkspaceInput>({
    resolver: zodResolver(CreateWorkspaceSchema),
    defaultValues: {
      businessType: 'SCHOOL',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      countryCode: 'IN',
    },
  });

  async function onSubmit(values: CreateWorkspaceInput) {
    try {
      const ws = await createWorkspace(values);
      toast.success(`Switched to ${ws.name}`);
      navigate('/app/overview');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to create workspace');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <Card className="max-w-lg w-full border-slate-200">
        <CardHeader>
          <div className="flex items-center gap-2 text-emerald-700 mb-1">
            <Building2 className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase tracking-wide">Workspace Onboarding</span>
          </div>
          <CardTitle className="text-xl">Create a new business workspace</CardTitle>
          <CardDescription className="text-xs">
            Each workspace isolates its own WhatsApp accounts, contacts, templates, and campaigns.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ws-name">Workspace name</Label>
              <Input id="ws-name" placeholder="Iqbal Patel School" {...register('name')} />
              {errors.name && <p className="text-xs text-red-600">{errors.name.message}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="ws-type">Business type</Label>
                <select
                  id="ws-type"
                  {...register('businessType')}
                  className="flex h-9 w-full rounded-md border border-input bg-white px-3 py-1 text-sm shadow-xs"
                >
                  {(Object.keys(BUSINESS_TYPE_LABELS) as BusinessType[]).map((bt) => (
                    <option key={bt} value={bt}>
                      {BUSINESS_TYPE_LABELS[bt]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ws-country">Default country code</Label>
                <Input id="ws-country" placeholder="IN" {...register('countryCode')} />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="ws-tz">Timezone</Label>
                <Input id="ws-tz" {...register('timezone')} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ws-phone">Support phone (optional)</Label>
                <Input id="ws-phone" placeholder="+91 98450 00000" {...register('supportPhone')} />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate('/app/overview')}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 bg-emerald-700 hover:bg-emerald-800 text-white"
              >
                {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
                Create Workspace
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
