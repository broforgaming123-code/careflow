import React from 'react';
import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = 'Loading CareFlow records...' }: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-3"
    >
      <img
        src="/icon.svg"
        alt=""
        className="w-11 h-11 rounded-xl mx-auto shadow-xs"
      />
      <div className="flex items-center justify-center gap-2 text-sm font-semibold text-slate-800">
        <Loader2 className="w-4 h-4 animate-spin text-[#0F766E] shrink-0" />
        <span>{label}</span>
      </div>
      <p className="text-xs text-slate-500">
        Syncing securely with your private Firebase Firestore database.
      </p>
    </div>
  );
}
