import React, { useState } from 'react';
import { AlertCircle, Loader2, Lock, LogIn, LogOut, ShieldCheck, WifiOff } from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';
import { PWAInstallButton } from './PWAInstallButton';

export function LoginScreen() {
  const {
    authReady,
    user,
    isAuthorizedOwner,
    isOnline,
    signInWithGoogle,
    signOutUser,
  } = useCareFlow();

  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center space-y-4">
          <img
            src="/icon.svg"
            alt="CareFlow"
            className="w-14 h-14 rounded-2xl mx-auto shadow-sm"
          />
          <div className="space-y-1.5">
            <h1 className="font-display text-lg font-bold tracking-tight text-slate-900">
              CareFlow
            </h1>
            <div className="flex items-center justify-center gap-2 text-xs font-medium text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F766E]" />
              <span>Verifying session...</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Signed in, but NOT the authorized bureau owner account
  if (user && !isAuthorizedOwner) {
    const handleSwitchAccount = async () => {
      setSigningOut(true);
      setErrorMsg('');
      try {
        await signOutUser();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to sign out. Please try again.');
      } finally {
        setSigningOut(false);
      }
    };

    return (
      <div className="min-h-[100dvh] bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-6">
        <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <img
              src="/icon.svg"
              alt=""
              className="w-10 h-10 rounded-xl shrink-0"
            />
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900">CareFlow</h1>
              <p className="text-xs text-slate-500">Private Nursing Services Bureau</p>
            </div>
          </div>

          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 p-4 space-y-1.5"
          >
            <div className="flex items-center gap-2 text-rose-800 font-semibold text-sm">
              <Lock className="w-4 h-4 shrink-0" />
              <span>Access Restricted to Bureau Owner</span>
            </div>
            <p className="text-xs text-rose-800/90 leading-relaxed">
              The account <strong className="font-mono">{user.email || 'signed-in user'}</strong> is not authorized to access this private CareFlow bureau. No patient or financial records have been loaded.
            </p>
          </div>

          {errorMsg && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              {errorMsg}
            </p>
          )}

          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleSwitchAccount()}
            className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            {signingOut ? 'Signing out...' : 'Sign Out & Use Owner Account'}
          </button>
        </div>
      </div>
    );
  }

  const handleGoogleLogin = async () => {
    if (!isOnline) {
      setErrorMsg('You are offline. Connect to the internet to sign in to CareFlow.');
      return;
    }
    setSigningIn(true);
    setErrorMsg('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to sign in right now. Please check your connection and try again.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F8FAFC] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 sm:p-8 space-y-6 shadow-xs">
        {/* Brand Header */}
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <img
              src="/icon.svg"
              alt=""
              className="w-11 h-11 rounded-xl shrink-0"
            />
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
                CareFlow
              </h1>
              <p className="text-xs text-slate-500">
                Nursing Services Bureau Management
              </p>
            </div>
          </div>

          <div className="pt-1">
            <h2 className="text-lg font-bold text-slate-900">Owner Sign-In</h2>
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              Sign in with your authorized bureau owner Google account to access patient records, daily attendance, worker wages, billing, and invoices.
            </p>
          </div>
        </div>

        {!isOnline && (
          <div
            role="status"
            className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-950"
          >
            <WifiOff className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
            <span>
              You are currently offline. Please connect to the internet to sign in securely.
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-800"
          >
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            disabled={signingIn || !isOnline}
            onClick={() => void handleGoogleLogin()}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl bg-[#0F766E] text-white text-sm font-semibold hover:bg-[#115E59] active:scale-[0.99] disabled:opacity-60 transition-all cursor-pointer"
          >
            {signingIn ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Signing in...
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" />
                Sign in with Google
              </>
            )}
          </button>

          <PWAInstallButton variant="subtle" className="w-full" />
        </div>

        <div className="pt-4 border-t border-slate-200 space-y-2 text-xs text-slate-500">
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
            <span>
              Private bureau access only. Patient profiles, attendance, and financial records are encrypted in Firebase Firestore and never visible without authentication.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
