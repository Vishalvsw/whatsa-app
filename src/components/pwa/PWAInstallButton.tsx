import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 min-h-[44px] sm:min-h-[36px] px-3.5 py-2 sm:py-1.5 text-xs font-medium text-white hover:bg-emerald-800 active:scale-[0.98] transition-all whitespace-nowrap touch-manipulation"
      >
        <Download className="w-3.5 h-3.5" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white min-h-[44px] sm:min-h-[36px] px-3 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 active:scale-[0.98] whitespace-nowrap touch-manipulation"
        >
          <Smartphone className="w-3.5 h-3.5 text-emerald-700" />
          Install PWA
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-xl border border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">Install on iPhone or iPad</h3>
              <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                1. Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[44px] rounded-lg bg-slate-100 py-2.5 text-xs font-medium text-slate-800 hover:bg-slate-200 touch-manipulation"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
