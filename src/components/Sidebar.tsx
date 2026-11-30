import React from 'react';
import {
  LayoutDashboard,
  Users,
  ShieldCheck,
  FileText,
  Send,
  Sparkles,
  Plug,
  MessageSquare,
} from 'lucide-react';
import type { NavSection, PublicPage } from '../types';

interface SidebarProps {
  active: NavSection;
  onSelect: (section: NavSection) => void;
  onOpenPublicPage: (page: PublicPage) => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'contacts', label: 'Contacts & Import', icon: Users },
  { id: 'consent', label: 'Consent & Opt-Outs', icon: ShieldCheck },
  { id: 'templates', label: 'Templates', icon: FileText },
  { id: 'campaigns', label: 'Campaigns', icon: Send },
  { id: 'ai', label: 'AI Assistant', icon: Sparkles },
  { id: 'whatsapp', label: 'WhatsApp Setup', icon: Plug },
];

export function Sidebar({ active, onSelect, onOpenPublicPage }: SidebarProps) {
  return (
    <aside className="w-60 shrink-0 bg-slate-50 border-r border-slate-200 flex flex-col min-h-screen">
      <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2.5 bg-white">
        <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center shrink-0">
          <MessageSquare className="w-4 h-4 text-white" />
        </div>
        <div className="min-w-0">
          <div className="font-display font-semibold text-sm text-slate-900 truncate">VSW Campaign AI</div>
          <div className="text-[11px] text-slate-500 truncate">VSW Data Solutions</div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 min-h-[44px] md:min-h-[38px] py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap touch-manipulation active:scale-[0.99] ${
                isActive
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-500'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-3 border-t border-slate-200 bg-white space-y-2">
        <div className="grid grid-cols-2 gap-1.5 text-[11px] font-medium text-slate-600">
          <button type="button" onClick={() => onOpenPublicPage('product')} className="min-h-[36px] text-left hover:text-slate-900 touch-manipulation">
            Product
          </button>
          <button type="button" onClick={() => onOpenPublicPage('pricing')} className="min-h-[36px] text-left hover:text-slate-900 touch-manipulation">
            Pricing
          </button>
          <button type="button" onClick={() => onOpenPublicPage('about')} className="min-h-[36px] text-left hover:text-slate-900 touch-manipulation">
            About
          </button>
          <button type="button" onClick={() => onOpenPublicPage('policies')} className="min-h-[36px] text-left hover:text-slate-900 touch-manipulation">
            Policies
          </button>
        </div>
        <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-100">
          Organize. Engage. Automate. Grow.
        </div>
      </div>
    </aside>
  );
}
