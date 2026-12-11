import React from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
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
import { OnboardingPage } from './pages/OnboardingPage';
import { WorkspaceSettingsPage } from './pages/WorkspaceSettingsPage';
import { CreditBalancePage } from './pages/CreditBalancePage';
import { PhasePlaceholderPage } from './pages/PhasePlaceholderPage';
import type { NavSection, PublicPage } from './types';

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

      {/* Legacy auth URLs redirect directly into workspace */}
      <Route path="/auth/*" element={<Navigate to="/app/overview" replace />} />

      {/* Workspace Onboarding */}
      <Route path="/onboarding" element={<OnboardingPage />} />

      {/* Multi-Tenant SaaS Workspace (Direct Access) */}
      <Route path="/app" element={<DashboardLayout />}>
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
        <Route path="billing" element={<CreditBalancePage />} />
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
