import React from 'react';
import { Link } from 'react-router-dom';
import type { PublicPage } from '../types';
import { PWAInstallButton } from './pwa/PWAInstallButton';

interface PublicLayoutProps {
  activePage: PublicPage;
  onSelectPage: (page: PublicPage) => void;
  onOpenWorkspace: () => void;
  children: React.ReactNode;
}

const PUBLIC_NAV: Array<{ id: PublicPage; label: string }> = [
  { id: 'product', label: 'Product' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'about', label: 'About' },
  { id: 'policies', label: 'WhatsApp Policies' },
];

export function PublicLayout({
  activePage,
  onSelectPage,
  onOpenWorkspace,
  children,
}: PublicLayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3 sm:gap-6">
          <button
            type="button"
            onClick={() => onSelectPage('product')}
            className="min-h-[44px] sm:min-h-0 font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left touch-manipulation"
          >
            VSW Campaign AI
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {PUBLIC_NAV.map((item) => {
              const isActive = activePage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectPage(item.id)}
                  className={`py-2 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    isActive
                      ? 'text-slate-900 border-emerald-700'
                      : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden sm:inline-flex">
              <PWAInstallButton />
            </div>
            <Link
              to="/auth/login"
              className="hidden sm:inline-flex min-h-[40px] items-center px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap"
            >
              Sign in
            </Link>
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="min-h-[44px] sm:min-h-[38px] px-3.5 sm:px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] rounded-lg transition-all whitespace-nowrap shrink-0 touch-manipulation"
            >
              Open Workspace
            </button>
          </div>
        </div>

        {/* Mobile Secondary Navigation */}
        <nav
          aria-label="Mobile public navigation"
          className="md:hidden border-t border-slate-100 px-3 flex items-center gap-1 overflow-x-auto"
        >
          {PUBLIC_NAV.map((item) => {
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectPage(item.id)}
                className={`min-h-[44px] px-3 inline-flex items-center text-xs font-medium whitespace-nowrap shrink-0 touch-manipulation border-b-2 ${
                  isActive
                    ? 'text-emerald-700 border-emerald-700'
                    : 'text-slate-600 border-transparent active:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="flex-1">{children}</main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-2">
            <div className="font-display text-base font-semibold text-slate-900">
              VSW Data Solutions
            </div>
            <p className="text-sm text-slate-600 max-w-sm leading-relaxed">
              Organize. Engage. Automate. Grow. Consent-first WhatsApp Business campaign management,
              contact quality engineering, and grounded AI assistance.
            </p>
            <div className="text-xs text-slate-500 pt-1">
              Bengaluru, India · hello@vswdatasolutions.in
            </div>
          </div>

          <div className="md:col-span-4 space-y-2">
            <div className="text-xs font-semibold text-slate-900">Pages</div>
            <div className="flex flex-col items-start gap-1.5 text-sm text-slate-600">
              {PUBLIC_NAV.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectPage(item.id)}
                  className="hover:text-slate-900 transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="md:col-span-3 space-y-3">
            <div className="text-xs font-semibold text-slate-900">Live Product MVP</div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Try contact validation, consent gating, branded template previews, and AI drafting in the live workspace.
            </p>
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Launch Workspace
            </button>
          </div>
        </div>

        <div className="border-t border-slate-200">
          <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
            <span>VSW AI WhatsApp Campaign Manager · VSW Data Solutions</span>
            <span>Built for official WhatsApp Business Platform compliance</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
