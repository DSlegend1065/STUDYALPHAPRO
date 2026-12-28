import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { ShieldCheck, Copy, Check, Mail, X } from 'lucide-react';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { useStudy } from '../context/StudyContext';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  DEFAULT_MAINTENANCE_TITLE,
  DEFAULT_SUPPORT_EMAIL,
  LightsOutConfig
} from '../services/lightsOutConfigService';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface LightsOutOverlayProps {
  onOpenAdminPin: (source?: 'button' | 'dial') => void;
  previewMode?: boolean;
  overrideConfig?: LightsOutConfig;
  onClosePreview?: () => void;
}

function pad2(val: number): string {
  return String(Math.max(0, Math.floor(val))).padStart(2, '0');
}

function splitSecondsToHms(totalSec: number): { hours: number; minutes: number; seconds: number } {
  const safe = Math.max(0, Math.floor(totalSec));
  return {
    hours: Math.floor(safe / 3600),
    minutes: Math.floor((safe % 3600) / 60),
    seconds: safe % 60
  };
}

export const LightsOutOverlay: React.FC<LightsOutOverlayProps> = ({
  onOpenAdminPin,
  previewMode = false,
  overrideConfig,
  onClosePreview
}) => {
  const { lightsOutConfig, soundEnabled, hapticsEnabled, showToast } = useStudy();
  useModalScrollLock(true);

  const activeConfig = overrideConfig ?? lightsOutConfig;
  const endsAtMs =
    typeof activeConfig.countdownEndsAtMs === 'number' && activeConfig.countdownEndsAtMs > 0
      ? activeConfig.countdownEndsAtMs
      : 0;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedEmail, setCopiedEmail] = useState(false);
  const dialTapCountRef = useRef<number>(0);
  const dialTapResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setNowMs(Date.now());
    if (!endsAtMs) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [endsAtMs]);

  useEffect(() => {
    return () => {
      if (dialTapResetTimerRef.current !== null) {
        window.clearTimeout(dialTapResetTimerRef.current);
      }
    };
  }, []);

  if (typeof document === 'undefined') return null;

  const remainingSeconds =
    endsAtMs > 0 ? Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000)) : 0;
  const { hours, minutes, seconds } = splitSecondsToHms(remainingSeconds);
  const timerFinished = endsAtMs > 0 && remainingSeconds === 0;

  const headline = (activeConfig.maintenanceTitle || DEFAULT_MAINTENANCE_TITLE).trim();
  const message = (activeConfig.maintenanceMessage || DEFAULT_MAINTENANCE_MESSAGE).trim();
  const supportEmail = (activeConfig.supportEmail || DEFAULT_SUPPORT_EMAIL).trim();

  const handleCopyEmail = async () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(supportEmail);
      } else {
        const area = document.createElement('textarea');
        area.value = supportEmail;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      setCopiedEmail(true);
      showToast?.('Support email copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedEmail(false), 2200);
    } catch {
      showToast?.(`Support email: ${supportEmail}`, 'info');
    }
  };

  const handleContactSupport = () => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    const subject = encodeURIComponent('Study Alpha Pro — Maintenance Inquiry');
    window.location.href = `mailto:${supportEmail}?subject=${subject}`;
  };

  const handleAdminAccessClick = () => {
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);
    if (previewMode && onClosePreview) {
      onClosePreview();
      return;
    }
    onOpenAdminPin('button');
  };

  const handleDialTap = () => {
    if (previewMode) return;
    if (dialTapResetTimerRef.current !== null) {
      window.clearTimeout(dialTapResetTimerRef.current);
    }
    const nextCount = dialTapCountRef.current + 1;
    if (nextCount >= 10) {
      dialTapCountRef.current = 0;
      dialTapResetTimerRef.current = null;
      playSound('click', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
      onOpenAdminPin('dial');
      return;
    }
    dialTapCountRef.current = nextCount;
    dialTapResetTimerRef.current = window.setTimeout(() => {
      dialTapCountRef.current = 0;
      dialTapResetTimerRef.current = null;
    }, 4500);
  };

  return createPortal(
    <div
      data-modal="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lights-out-title"
      className="fixed inset-0 z-[2147483640] flex items-center justify-center px-4 sm:px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto select-none"
      style={{
        background:
          'radial-gradient(80% 55% at 50% 0%, rgba(124, 58, 237, 0.18) 0%, rgba(15, 23, 42, 0.65) 48%, #05070C 100%)'
      }}
    >
      {/* Subtle overhead ambient diffusion */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[300px] rounded-full bg-violet-600/18 blur-[130px]" />
      </div>

      {previewMode && onClosePreview && (
        <button
          type="button"
          onClick={onClosePreview}
          className="fixed top-[max(1rem,env(safe-area-inset-top))] right-4 z-30 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold backdrop-blur-md cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
          <span>Close Preview</span>
        </button>
      )}

      {/* Centered Obsidian Glass Maintenance Sheet */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 my-auto w-full max-w-[500px] rounded-[24px] sm:rounded-[28px] border border-white/[0.10] bg-[#0B0F17]/86 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_32px_96px_rgba(0,0,0,0.82)] px-6 py-8 sm:px-10 sm:py-10 flex flex-col items-center text-center"
      >
        {/* Clean Unboxed Typographic Eyebrow */}
        <p className="text-[11px] font-semibold tracking-[0.18em] uppercase text-slate-400">
          Scheduled Maintenance
        </p>

        {/* Center Rotating Dial & Dual Interlocking Gears (10-tap secret admin unlock) */}
        <div
          onClick={handleDialTap}
          className="relative my-5 sm:my-6 flex items-center justify-center w-28 h-24 cursor-default"
        >
          <div
            aria-hidden="true"
            className="absolute inset-1 rounded-full bg-violet-500/18 blur-2xl"
          />

          {/* Precision Outer Rotating Dial Ring */}
          <svg
            aria-hidden="true"
            viewBox="0 0 120 120"
            className="absolute w-28 h-28 text-white/[0.18] sapro-dial-spin-cw pointer-events-none"
          >
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeDasharray="3 7"
            />
          </svg>

          {/* Dual Rotating Interlocking Gears */}
          <div className="relative flex items-center justify-center w-24 h-20">
            {/* Primary Violet Gear (Clockwise) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              className="w-14 h-14 text-violet-400 sapro-dial-spin-cw -translate-x-2 -translate-y-1 drop-shadow-[0_0_14px_rgba(139,92,246,0.42)]"
            >
              <path
                d="M19.4 13.5a7.9 7.9 0 0 0 .06-1.5 7.9 7.9 0 0 0-.06-1.5l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.3 7.3 0 0 0-2.6-1.5l-.36-2.54a.5.5 0 0 0-.49-.42h-3.84a.5.5 0 0 0-.49.42l-.36 2.54a7.3 7.3 0 0 0-2.6 1.5l-2.39-.96a.5.5 0 0 0-.61.22L1.97 8.28a.5.5 0 0 0 .12.64L4.12 10.5a7.9 7.9 0 0 0-.06 1.5c0 .51.02 1.01.06 1.5l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.31.61.22l2.39-.96c.78.64 1.66 1.15 2.6 1.5l.36 2.54c.04.24.25.42.49.42h3.84c.24 0 .45-.18.49-.42l.36-2.54c.94-.35 1.82-.86 2.6-1.5l2.39.96c.22.09.48 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2Z"
                fill="currentColor"
              />
            </svg>

            {/* Secondary Silver Gear (Counter-Clockwise) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              className="w-9 h-9 text-slate-200 sapro-dial-spin-ccw translate-x-5 translate-y-3.5 -ml-6 drop-shadow-[0_0_8px_rgba(226,232,240,0.22)]"
            >
              <path
                d="M19.4 13.5a7.9 7.9 0 0 0 .06-1.5 7.9 7.9 0 0 0-.06-1.5l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.3 7.3 0 0 0-2.6-1.5l-.36-2.54a.5.5 0 0 0-.49-.42h-3.84a.5.5 0 0 0-.49.42l-.36 2.54a7.3 7.3 0 0 0-2.6 1.5l-2.39-.96a.5.5 0 0 0-.61.22L1.97 8.28a.5.5 0 0 0 .12.64L4.12 10.5a7.9 7.9 0 0 0-.06 1.5c0 .51.02 1.01.06 1.5l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.31.61.22l2.39-.96c.78.64 1.66 1.15 2.6 1.5l.36 2.54c.04.24.25.42.49.42h3.84c.24 0 .45-.18.49-.42l.36-2.54c.94-.35 1.82-.86 2.6-1.5l2.39.96c.22.09.48 0 .61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2Z"
                fill="currentColor"
              />
            </svg>
          </div>
        </div>

        {/* Balanced Headline */}
        <h1
          id="lights-out-title"
          className="text-2xl sm:text-[34px] font-bold tracking-tight text-white text-balance leading-tight"
        >
          {headline}
        </h1>

        {/* Clear Maintenance Notice */}
        <p className="mt-3 max-w-md text-sm sm:text-[15px] text-slate-300/80 font-normal leading-relaxed">
          {message}
        </p>

        {/* Unified Chronometer Countdown Strip */}
        <div className="w-full mt-7 grid grid-cols-3 divide-x divide-white/[0.08] rounded-2xl border border-white/[0.09] bg-white/[0.03] overflow-hidden">
          <div className="py-4 px-2">
            <div className="text-2xl sm:text-[34px] font-bold font-mono tabular-nums text-white tracking-tight leading-none">
              {pad2(hours)}
            </div>
            <div className="mt-2 text-[10px] sm:text-[11px] font-medium tracking-[0.14em] text-slate-400 uppercase">
              Hours
            </div>
          </div>

          <div className="py-4 px-2">
            <div className="text-2xl sm:text-[34px] font-bold font-mono tabular-nums text-white tracking-tight leading-none">
              {pad2(minutes)}
            </div>
            <div className="mt-2 text-[10px] sm:text-[11px] font-medium tracking-[0.14em] text-slate-400 uppercase">
              Minutes
            </div>
          </div>

          <div className="py-4 px-2">
            <div className="text-2xl sm:text-[34px] font-bold font-mono tabular-nums text-white tracking-tight leading-none">
              {pad2(seconds)}
            </div>
            <div className="mt-2 text-[10px] sm:text-[11px] font-medium tracking-[0.14em] text-slate-400 uppercase">
              Seconds
            </div>
          </div>
        </div>

        {timerFinished && (
          <p className="mt-3 text-xs font-medium text-violet-300">
            Countdown completed — wrapping up updates, please check back in a moment.
          </p>
        )}

        {/* Primary & Secondary Support Actions */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3 w-full">
          <button
            type="button"
            onClick={handleContactSupport}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-sm font-semibold transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap min-h-[44px]"
          >
            <Mail className="w-4 h-4" />
            <span>Contact Support</span>
          </button>

          <button
            type="button"
            onClick={handleCopyEmail}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 text-sm font-medium transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap min-h-[44px]"
          >
            {copiedEmail ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-slate-400" />
                <span>Copy Email</span>
              </>
            )}
          </button>
        </div>

        {/* Footer & Admin Access */}
        <div className="mt-7 pt-5 w-full border-t border-white/[0.08] flex flex-col items-center gap-2.5">
          <p className="text-xs text-slate-500 font-normal">
            &copy; {new Date().getFullYear()} Study Alpha Pro. All rights reserved.
          </p>

          {!previewMode && (
            <button
              type="button"
              onClick={handleAdminAccessClick}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>If you are admin</span>
            </button>
          )}
        </div>
      </motion.div>
    </div>,
    document.body
  );
};
