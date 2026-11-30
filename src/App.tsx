import React from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from './contexts/AuthContext';
import { DashboardLayout } from './layouts/DashboardLayout';
import { PublicLayout } from './components/PublicLayout';
import { ProductPage } from './components/ProductPage';
import { PricingPage } from './components/PricingPage';
import { AboutPage } from './components/AboutPage';
import { PoliciesPage } from './components/PoliciesPage';
import { OverviewView } from './components/OverviewView';
import { ContactsImportView } from './components/ContactsImportView';
import { ConsentView } from './components/ConsentView';
import { TemplatesView } from './components/TemplatesView';
import { CampaignsView } from './components/CampaignsView';
import { BulkCampaignSenderView } from './components/BulkCampaignSenderView';
import { AiAssistantView } from './components/AiAssistantView';
import { WhatsAppView } from './components/WhatsAppView';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { ForgotPasswordPage } from './pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/auth/ResetPasswordPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { WorkspaceSettingsPage } from './pages/WorkspaceSettingsPage';
import { PhasePlaceholderPage } from './pages/PhasePlaceholderPage';
import type { NavSection, PublicPage } from './types';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-8">
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-28 w-full" />
        </div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/auth/login" replace />;
  }
  return <>{children}</>;
}

function PublicRouteShell({ page }: { page: PublicPage }) {
  const navigate = useNavigate();

  function handleSelectPage(next: PublicPage) {
    const pathMap: Record<PublicPage, string> = {
      product: '/',
      pricing: '/pricing',
      about: '/about',
      policies: '/policies',
    };
    navigate(pathMap[next]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <PublicLayout
      activePage={page}
      onSelectPage={handleSelectPage}
      onOpenWorkspace={() => navigate('/app/overview')}
    >
      {page === 'product' && (
        <ProductPage
          onOpenWorkspace={() => navigate('/app/overview')}
          onNavigatePage={handleSelectPage}
        />
      )}
      {page === 'pricing' && (
        <PricingPage
          onOpenWorkspace={() => navigate('/app/overview')}
          onNavigatePage={handleSelectPage}
        />
      )}
      {page === 'about' && (
        <AboutPage
          onOpenWorkspace={() => navigate('/app/overview')}
          onNavigatePage={handleSelectPage}
        />
      )}
      {page === 'policies' && (
        <PoliciesPage onOpenWorkspace={() => navigate('/app/consent')} />
      )}
    </PublicLayout>
  );
}

export default function App() {
  const navigate = useNavigate();
  const notify = (msg: string) => toast.success(msg);

  const navigateSection = (section: NavSection) => {
    navigate(`/app/${section}`);
  };

  return (
    <Routes>
      {/* Public Marketing & Policy Routes */}
      <Route path="/" element={<PublicRouteShell page="product" />} />
      <Route path="/pricing" element={<PublicRouteShell page="pricing" />} />
      <Route path="/about" element={<PublicRouteShell page="about" />} />
      <Route path="/policies" element={<PublicRouteShell page="policies" />} />

      {/* Auth Routes */}
      <Route path="/auth/login" element={<LoginPage />} />
      <Route path="/auth/register" element={<RegisterPage />} />
      <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
      <Route path="/auth/verify-email" element={<VerifyEmailPage />} />

      {/* Protected Onboarding */}
      <Route
        path="/onboarding"
        element={
          <ProtectedRoute>
            <OnboardingPage />
          </ProtectedRoute>
        }
      />

      {/* Protected Multi-Tenant SaaS Workspace */}
      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <DashboardLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/app/overview" replace />} />
        <Route path="overview" element={<OverviewView onNavigate={navigateSection} />} />
        <Route path="contacts" element={<ContactsImportView onNotify={notify} />} />
        <Route path="consent" element={<ConsentView onNotify={notify} />} />
        <Route path="templates" element={<TemplatesView onNotify={notify} />} />
        <Route path="campaigns" element={<CampaignsView onNotify={notify} />} />
        <Route path="bulk-sender" element={<BulkCampaignSenderView onNotify={notify} />} />
        <Route path="ai" element={<AiAssistantView onNotify={notify} />} />
        <Route path="whatsapp" element={<WhatsAppView onNotify={notify} />} />
        <Route path="settings/workspace" element={<WorkspaceSettingsPage />} />

        <Route
          path="inbox"
          element={
            <PhasePlaceholderPage
              title="Shared Team Inbox"
              phaseLabel="Phase 7 Roadmap"
              description="Real-time multi-agent WhatsApp conversation inbox over Socket.IO with agent assignment and internal notes."
              deliverables={[
                'Two-way WhatsApp thread streaming',
                'Agent assignment & status filters',
                'Canned replies & media attachments',
                '24-hour customer care window indicator',
              ]}
            />
          }
        />
        <Route
          path="automation"
          element={
            <PhasePlaceholderPage
              title="Visual Automation Builder"
              phaseLabel="Phase 8 Roadmap"
              description="Trigger, condition, and action workflow engine for keyword auto-replies, lead qualification, and follow-up sequences."
              deliverables={[
                'Keyword & webhook triggers',
                'Conditional branching nodes',
                'AI Agent grounded FAQ fallback',
                'Execution logs per contact',
              ]}
            />
          }
        />
        <Route
          path="analytics"
          element={
            <PhasePlaceholderPage
              title="Workspace Analytics & Reports"
              phaseLabel="Phase 9 Roadmap"
              description="Deep delivery funnel, agent SLA response times, and industry preset performance reporting."
              deliverables={[
                'Campaign ROI & conversion attribution',
                'Industry benchmark workspaces',
                'Scheduled CSV/PDF report exports',
                'Agent response SLA metrics',
              ]}
            />
          }
        />
        <Route
          path="billing"
          element={
            <PhasePlaceholderPage
              title="Razorpay Billing & Plan Quotas"
              phaseLabel="Phase 10 Roadmap"
              description="Subscription tier management (Starter, Growth, Professional, Enterprise) and metered message usage enforcement."
              deliverables={[
                'Razorpay checkout & webhook verification',
                'Monthly message quota tracking',
                'Invoice history & GST details',
                'Workspace seat limits',
              ]}
            />
          }
        />
        <Route
          path="admin"
          element={
            <PhasePlaceholderPage
              title="Super Admin Portal"
              phaseLabel="Phase 2 Roadmap"
              description="Platform-wide tenant management, subscription overrides, integration health, and global audit logs."
              deliverables={[
                'Organization suspension & reactivation',
                'Plan & quota overrides',
                'Global webhook & queue monitoring',
                'Cross-tenant audit inspection',
              ]}
            />
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
