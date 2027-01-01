import React, { useState } from 'react';
import { ShieldAlert, RefreshCw, ShieldCheck } from 'lucide-react';

interface ProxyBlockedOverlayProps {
  reasons: string[];
  onRetryCheck: () => Promise<void>;
  onOpenAdminUnlock?: () => void;
}

export const ProxyBlockedOverlay: React.FC<ProxyBlockedOverlayProps> = ({
  reasons,
  onRetryCheck,
  onOpenAdminUnlock
}) => {
  const [retrying, setRetrying] = useState<boolean>(false);

  const handleRetry = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      await onRetryCheck();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-[#EAF3FD] p-4 sm:p-6">
      <div className="w-full max-w-md rounded-[28px] bg-white border border-rose-200 shadow-[0_24px_60px_-14px_rgba(15,23,42,0.22)] p-6 sm:p-7 space-y-5 text-slate-900">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
              Proxy / Spoofing Blocked
            </h1>
            <p className="text-xs sm:text-sm font-medium text-slate-600 mt-1 leading-relaxed">
              StudyAlpha Pro requires a genuine, direct device connection to keep student attendance and device IDs accurate.
            </p>
          </div>
        </div>

        {reasons.length > 0 && (
          <div className="rounded-2xl bg-rose-50/75 border border-rose-200/80 p-3.5 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
              Detected Security Signals
            </p>
            <ul className="space-y-1 text-xs font-medium text-rose-900 list-disc list-inside">
              {reasons.slice(0, 4).map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-xs text-slate-500 leading-relaxed">
          Please turn off any VPN, HTTP proxy, browser spoofing extension, or automated mode, then retry verification below.
        </p>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleRetry}
            disabled={retrying}
            className="no-liquid w-full h-11 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-md disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
            <span>{retrying ? 'Checking Connection...' : 'Re-Check Connection'}</span>
          </button>

          {onOpenAdminUnlock && (
            <button
              type="button"
              onClick={onOpenAdminUnlock}
              className="no-liquid w-full h-10 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin Access</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
