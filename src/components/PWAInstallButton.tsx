import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'card' | 'subtle';
  className?: string;
}

export function PWAInstallButton({
  variant = 'sidebar',
  className = '',
}: PWAInstallButtonProps) {
  const { canInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (canInstall) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClass =
    variant === 'card'
      ? 'min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-xs font-semibold hover:bg-[#115E59] transition-colors whitespace-nowrap cursor-pointer'
      : variant === 'subtle'
        ? 'min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer'
        : 'w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#0F766E]/30 bg-[#F0FDFA] text-xs font-semibold text-[#0F766E] hover:bg-teal-50 transition-colors whitespace-nowrap cursor-pointer';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`${buttonClass} ${className}`}
      >
        {isIOS ? (
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" />
        )}
        <span>{isIOS ? 'Add to Home Screen' : 'Install CareFlow'}</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-2xl max-w-sm w-full p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/icon.svg"
                  alt=""
                  className="w-10 h-10 rounded-xl shrink-0"
                />
                <div>
                  <h3 id="ios-install-title" className="text-base font-bold text-slate-900">
                    Install CareFlow
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Add CareFlow to your iPhone or iPad home screen
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install guide"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-slate-700 list-decimal list-inside">
              <li>
                Tap the{' '}
                <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                  <Share className="w-3.5 h-3.5 text-[#0F766E]" />
                  Share
                </span>{' '}
                button in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong className="text-slate-900">Add</strong> in the top-right corner.
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * Dedicated "Install CareFlow" section rendered inside Settings.
 * Never displays a fake/non-functional install button when the browser does not allow programmatic installation.
 */
export function PWAInstallSection() {
  const { canInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);

  const handleInstall = async () => {
    setInstalling(true);
    try {
      await install();
    } finally {
      setInstalling(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
      <div className="flex items-start gap-3.5">
        <img
          src="/icon.svg"
          alt="CareFlow app icon"
          className="w-12 h-12 rounded-xl shrink-0 shadow-xs"
        />
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900">Install CareFlow</h3>
          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
            Install CareFlow on your phone or computer home screen to open it full-screen like a dedicated app while keeping your Firebase data synced securely.
          </p>
        </div>
      </div>

      {isInstalled ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">CareFlow is installed on this device</p>
            <p className="text-emerald-800/90 mt-0.5">
              You are running CareFlow in standalone app mode. Your sign-in session and cloud records stay synchronized automatically.
            </p>
          </div>
        </div>
      ) : canInstall ? (
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={installing}
            onClick={() => void handleInstall()}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            {installing ? 'Opening install prompt...' : 'Install CareFlow on This Device'}
          </button>
          <p className="text-[11px] text-slate-500 text-center">
            Adds the CareFlow icon to your home screen with zero app-store downloads required.
          </p>
        </div>
      ) : isIOS ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
          <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-[#0F766E]" />
            Install on iPhone or iPad (Safari)
          </p>
          <ol className="space-y-1.5 text-xs text-slate-700 list-decimal list-inside leading-relaxed">
            <li>
              Tap the{' '}
              <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                <Share className="w-3.5 h-3.5 text-[#0F766E]" />
                Share
              </span>{' '}
              button in Safari&apos;s toolbar.
            </li>
            <li>
              Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>.
            </li>
            <li>
              Confirm the name <strong className="text-slate-900">CareFlow</strong> and tap{' '}
              <strong className="text-slate-900">Add</strong>.
            </li>
          </ol>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs text-slate-600 leading-relaxed">
          <p className="font-semibold text-slate-900">How to install from your browser</p>
          <p>
            One-tap installation is controlled by your browser. If the install button is not shown automatically:
          </p>
          <ul className="space-y-1 list-disc list-inside text-slate-700">
            <li>
              <strong className="text-slate-900">Android Chrome:</strong> Open CareFlow in its own browser tab, tap the <strong className="text-slate-900">⋮</strong> menu, and choose <strong className="text-slate-900">Install app</strong> or <strong className="text-slate-900">Add to Home screen</strong>.
            </li>
            <li>
              <strong className="text-slate-900">iPhone / iPad Safari:</strong> Tap <strong className="text-slate-900">Share → Add to Home Screen</strong>.
            </li>
            <li>
              <strong className="text-slate-900">Desktop Chrome / Edge:</strong> Click the install icon in the right side of the address bar.
            </li>
          </ul>
        </div>
      )}
    </section>
  );
}
