import React from 'react';
import {
  ArrowLeft,
  ExternalLink,
  MessageCircle,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Smile,
  Store,
} from 'lucide-react';

interface WhatsAppPhoneMockupProps {
  businessName?: string;
  subtitle?: string;
  headerText?: string;
  bodyText?: string;
  footerText?: string;
  ctaText?: string;
  secondaryCtaText?: string;
  brandColor?: string;
  timestamp?: string;
  promoBannerTitle?: string;
  promoBannerHighlight?: string;
  emptyStateText?: string;
  tilted?: boolean;
}

export function WhatsAppPhoneMockup({
  businessName = 'VSW Campaign AI',
  subtitle = 'online',
  headerText,
  bodyText,
  footerText,
  ctaText,
  secondaryCtaText,
  brandColor = '#16a34a',
  timestamp = '10:30 AM',
  promoBannerTitle,
  promoBannerHighlight,
  emptyStateText = 'Your message preview will appear here',
  tilted = false,
}: WhatsAppPhoneMockupProps) {
  const hasMessage = Boolean(bodyText && bodyText.trim());
  const initials = businessName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 1)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || 'V';

  return (
    <div
      className={`relative mx-auto w-[272px] sm:w-[288px] select-none transition-transform duration-300 ${
        tilted ? '-rotate-3 hover:rotate-0' : ''
      }`}
    >
      {/* Outer Phone Frame */}
      <div className="rounded-[38px] bg-[#161925] p-2.5 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.28)] ring-1 ring-slate-900/20">
        {/* Inner Screen */}
        <div className="relative overflow-hidden rounded-[30px] bg-[#efeae2] flex flex-col min-h-[505px]">
          {/* Dynamic Island + Status Bar */}
          <div className="bg-[#075e54] px-5 pt-2.5 pb-1 flex items-center justify-between text-[10px] font-semibold text-white/95">
            <span>12:51</span>
            <div className="h-4 w-20 rounded-full bg-[#111827]" />
            <div className="flex items-center gap-1">
              <span className="inline-block w-3 h-2 rounded-xs border border-white/80 relative">
                <span className="absolute inset-0.5 bg-white/90" />
              </span>
            </div>
          </div>

          {/* WhatsApp Chat Header */}
          <div className="bg-[#075e54] px-3 py-2.5 flex items-center justify-between text-white">
            <div className="flex items-center gap-2 min-w-0">
              <ArrowLeft className="w-4 h-4 shrink-0 text-white/90" />
              <div className="w-8 h-8 rounded-full bg-white/90 text-[#075e54] flex items-center justify-center text-xs font-bold shrink-0">
                {tilted ? <Store className="w-4 h-4" /> : initials}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate leading-tight">{businessName}</div>
                <div className="text-[10px] text-emerald-100/90 leading-tight">{subtitle}</div>
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0 text-white/90">
              <Phone className="w-3.5 h-3.5" />
              <MoreVertical className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* Chat Message Area */}
          <div className="flex-1 p-3 flex flex-col justify-between bg-[radial-gradient(rgba(15,23,42,0.04)_1px,transparent_1px)] [background-size:14px_14px]">
            <div>
              <div className="mx-auto w-fit px-2.5 py-0.5 rounded-md bg-white/85 text-[10px] font-medium text-slate-600 shadow-2xs mb-3">
                Today
              </div>

              {hasMessage ? (
                <div className="bg-white rounded-xl rounded-tl-xs shadow-xs overflow-hidden border border-black/5 max-w-[92%]">
                  {promoBannerHighlight ? (
                    <div
                      className="m-2 rounded-lg px-4 py-5 text-center text-white"
                      style={{
                        background: `linear-gradient(135deg, ${brandColor} 0%, #15803d 100%)`,
                      }}
                    >
                      {promoBannerTitle && (
                        <div className="text-[9px] font-semibold uppercase tracking-widest text-emerald-100">
                          {promoBannerTitle}
                        </div>
                      )}
                      <div className="mt-1 text-xl font-extrabold tracking-tight">
                        {promoBannerHighlight}
                      </div>
                    </div>
                  ) : (
                    <div className="h-1.5 w-full" style={{ backgroundColor: brandColor }} />
                  )}

                  <div className="px-3 py-2.5 space-y-1.5">
                    {headerText && (
                      <div className="text-xs font-semibold text-slate-900 leading-snug">
                        {headerText}
                      </div>
                    )}
                    <div className="text-[11.5px] text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {bodyText}
                    </div>
                    {footerText && (
                      <div className="text-[10px] text-slate-400 pt-0.5">{footerText}</div>
                    )}
                    <div className="text-right text-[9.5px] text-slate-400 tabular-nums">
                      {timestamp}
                    </div>
                  </div>

                  {(ctaText || secondaryCtaText) && (
                    <div className="border-t border-slate-100 divide-y divide-slate-100">
                      {ctaText && (
                        <div className="py-2 px-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-sky-600">
                          {secondaryCtaText ? (
                            <Phone className="w-3 h-3" />
                          ) : (
                            <ExternalLink className="w-3 h-3" />
                          )}
                          <span>{ctaText}</span>
                        </div>
                      )}
                      {secondaryCtaText && (
                        <div className="py-2 px-3 flex items-center justify-center gap-1.5 text-[11px] font-medium text-sky-600">
                          <ExternalLink className="w-3 h-3" />
                          <span>{secondaryCtaText}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-24 flex flex-col items-center justify-center text-center px-4">
                  <div className="w-11 h-11 rounded-full bg-white/80 flex items-center justify-center text-slate-400 shadow-2xs mb-2.5">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed max-w-[170px]">
                    {emptyStateText}
                  </p>
                </div>
              )}
            </div>

            {/* Bottom WhatsApp Composer */}
            <div className="pt-3 flex items-center gap-1.5">
              <div className="flex-1 bg-white rounded-full px-3 py-1.5 flex items-center justify-between text-slate-400 shadow-2xs">
                <div className="flex items-center gap-2">
                  <Smile className="w-3.5 h-3.5" />
                  <span className="text-[11px]">Message</span>
                </div>
                <Paperclip className="w-3.5 h-3.5 -rotate-45" />
              </div>
              <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center text-white shrink-0 shadow-xs">
                <Mic className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
