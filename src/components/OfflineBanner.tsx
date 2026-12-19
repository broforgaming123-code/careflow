import React from 'react';
import { AlertCircle, RefreshCw, WifiOff, X } from 'lucide-react';
import { useCareFlow } from '../context/CareFlowContext';

export function OfflineBanner() {
  const {
    isOnline,
    cloudError,
    actionError,
    clearActionError,
    retryCloudConnection,
  } = useCareFlow();

  if (isOnline && !cloudError && !actionError) {
    return null;
  }

  return (
    <div className="no-print space-y-2 mb-4" aria-live="polite">
      {!isOnline && (
        <div
          role="status"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-start gap-3 text-amber-950"
        >
          <WifiOff className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <p className="font-semibold">You are currently offline</p>
            <p className="text-amber-900/90 mt-0.5">
              Saving patient changes, marking attendance, or recording payments requires an active internet connection so your records stay accurate across devices.
            </p>
          </div>
        </div>
      )}

      {cloudError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-900"
        >
          <div className="flex items-start gap-2.5 text-xs">
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Cloud database connection issue</p>
              <p className="text-rose-800 mt-0.5">{cloudError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={retryCloudConnection}
            className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 bg-white text-xs font-semibold text-rose-800 hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start justify-between gap-3 text-rose-900"
        >
          <div className="flex items-start gap-2.5 text-xs">
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Action could not be completed</p>
              <p className="text-rose-800 mt-0.5">{actionError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={clearActionError}
            aria-label="Dismiss error"
            className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
