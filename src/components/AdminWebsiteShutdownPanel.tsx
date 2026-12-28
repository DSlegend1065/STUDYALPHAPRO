import React, { useEffect, useState } from 'react';
import {
  Power,
  PowerOff,
  Loader2,
  Clock,
  Eye,
  RotateCcw,
  ShieldAlert,
  Globe,
  Mail,
  MessageSquare,
  CheckCircle2
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  DEFAULT_MAINTENANCE_TITLE,
  DEFAULT_SUPPORT_EMAIL
} from '../services/lightsOutConfigService';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { LightsOutOverlay } from './LightsOutOverlay';

interface AdminWebsiteShutdownPanelProps {
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  showToast?: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

function splitSecondsToHms(totalSec: number): { h: number; m: number; s: number } {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return { h, m, s };
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

const TIMER_PRESETS: Array<{ label: string; seconds: number }> = [
  { label: '15 min', seconds: 15 * 60 },
  { label: '30 min', seconds: 30 * 60 },
  { label: '1 hr', seconds: 60 * 60 },
  { label: '2 hrs', seconds: 2 * 3600 },
  { label: '6 hrs', seconds: 6 * 3600 },
  { label: '10 hrs', seconds: 10 * 3600 },
  { label: '24 hrs', seconds: 24 * 3600 },
  { label: 'No Timer', seconds: 0 }
];

export const AdminWebsiteShutdownPanel: React.FC<AdminWebsiteShutdownPanelProps> = ({
  soundEnabled: propSoundEnabled,
  hapticsEnabled: propHapticsEnabled,
  showToast: propShowToast
}) => {
  const {
    lightsOutEnabled,
    lightsOutConfig,
    setLightsOutEnabled,
    soundEnabled: ctxSoundEnabled,
    hapticsEnabled: ctxHapticsEnabled,
    showToast: ctxShowToast
  } = useStudy();

  const soundEnabled = propSoundEnabled ?? ctxSoundEnabled;
  const hapticsEnabled = propHapticsEnabled ?? ctxHapticsEnabled;
  const showToast = propShowToast ?? ctxShowToast;

  const initialHms = splitSecondsToHms(lightsOutConfig.countdownDurationSec ?? 3600);

  const [hours, setHours] = useState<number>(initialHms.h);
  const [minutes, setMinutes] = useState<number>(initialHms.m);
  const [seconds, setSeconds] = useState<number>(initialHms.s);
  const [maintenanceTitle, setMaintenanceTitle] = useState<string>(
    lightsOutConfig.maintenanceTitle || DEFAULT_MAINTENANCE_TITLE
  );
  const [maintenanceMessage, setMaintenanceMessage] = useState<string>(
    lightsOutConfig.maintenanceMessage || DEFAULT_MAINTENANCE_MESSAGE
  );
  const [supportEmail, setSupportEmail] = useState<string>(
    lightsOutConfig.supportEmail || DEFAULT_SUPPORT_EMAIL
  );
  const [autoOpenOnZero, setAutoOpenOnZero] = useState<boolean>(
    Boolean(lightsOutConfig.autoOpenOnZero)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!lightsOutEnabled || !lightsOutConfig.countdownEndsAtMs) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [lightsOutEnabled, lightsOutConfig.countdownEndsAtMs]);

  useEffect(() => {
    if (lightsOutConfig.maintenanceTitle) {
      setMaintenanceTitle(lightsOutConfig.maintenanceTitle);
    }
    if (lightsOutConfig.maintenanceMessage) {
      setMaintenanceMessage(lightsOutConfig.maintenanceMessage);
    }
    if (lightsOutConfig.supportEmail) {
      setSupportEmail(lightsOutConfig.supportEmail);
    }
    if (typeof lightsOutConfig.autoOpenOnZero === 'boolean') {
      setAutoOpenOnZero(lightsOutConfig.autoOpenOnZero);
    }
  }, [
    lightsOutConfig.maintenanceTitle,
    lightsOutConfig.maintenanceMessage,
    lightsOutConfig.supportEmail,
    lightsOutConfig.autoOpenOnZero
  ]);

  const totalDurationSec =
    Math.max(0, Math.min(999, Math.floor(hours || 0))) * 3600 +
    Math.max(0, Math.min(59, Math.floor(minutes || 0))) * 60 +
    Math.max(0, Math.min(59, Math.floor(seconds || 0)));

  const liveRemainingSec =
    lightsOutEnabled && lightsOutConfig.countdownEndsAtMs && lightsOutConfig.countdownEndsAtMs > 0
      ? Math.max(0, Math.floor((lightsOutConfig.countdownEndsAtMs - nowMs) / 1000))
      : 0;
  const liveHms = splitSecondsToHms(liveRemainingSec);

  const applyPreset = (presetSeconds: number) => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    const next = splitSecondsToHms(presetSeconds);
    setHours(next.h);
    setMinutes(next.m);
    setSeconds(next.s);
  };

  const handleApplyAndSave = async (targetEnabled: boolean) => {
    if (isSaving) return;
    setIsSaving(true);
    playSound('click', soundEnabled);
    const endsAtMs = targetEnabled && totalDurationSec > 0 ? Date.now() + totalDurationSec * 1000 : 0;

    try {
      const res = await setLightsOutEnabled(targetEnabled, {
        countdownDurationSec: totalDurationSec,
        countdownEndsAtMs: endsAtMs,
        maintenanceTitle: maintenanceTitle.trim() || DEFAULT_MAINTENANCE_TITLE,
        maintenanceMessage: maintenanceMessage.trim() || DEFAULT_MAINTENANCE_MESSAGE,
        supportEmail: supportEmail.trim() || DEFAULT_SUPPORT_EMAIL,
        autoOpenOnZero
      });
      if (res.ok) {
        playSound('success', soundEnabled);
        triggerHaptic(targetEnabled ? 'medium' : 'success', hapticsEnabled);
        showToast(
          targetEnabled
            ? totalDurationSec > 0
              ? `Website shut down for ${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s maintenance countdown.`
              : 'Website shut down — maintenance screen is now live for all visitors.'
            : 'Website is now LIVE again for all students.',
          'success'
        );
      } else {
        triggerHaptic('error', hapticsEnabled);
        showToast(res.error || 'Could not update website shutdown state.', 'error');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const previewEndsAtMs =
    lightsOutEnabled && lightsOutConfig.countdownEndsAtMs && lightsOutConfig.countdownEndsAtMs > 0
      ? lightsOutConfig.countdownEndsAtMs
      : totalDurationSec > 0
      ? Date.now() + totalDurationSec * 1000
      : 0;

  return (
    <div className="max-w-4xl mx-auto space-y-5 sm:space-y-6">
      {/* Primary Status Header Card */}
      <div className="rounded-[24px] liquid-acrylic-card p-5 sm:p-7 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                lightsOutEnabled
                  ? 'bg-purple-500/15 border-purple-500/35 text-purple-600 dark:text-purple-400'
                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {lightsOutEnabled ? <PowerOff className="w-6 h-6" /> : <Globe className="w-6 h-6" />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg sm:text-xl font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                  Website Shutdown &amp; Maintenance Timer
                </h2>
                <span
                  className={`text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${
                    lightsOutEnabled
                      ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30'
                      : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                  }`}
                >
                  {lightsOutEnabled ? 'Under Maintenance' : 'Website Live'}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[#5A6275] dark:text-[#9AA3B8] font-medium mt-1 leading-relaxed">
                Pause public access with a rotating dial &amp; live countdown timer. Students see the maintenance screen while Admins can bypass with the Admin Code.
              </p>
              {lightsOutConfig.updatedAt && (
                <p className="text-[11px] text-[#64748b] dark:text-slate-400 font-medium mt-1.5">
                  Last updated: {new Date(lightsOutConfig.updatedAt).toLocaleString()}
                  {lightsOutConfig.updatedBy ? ` · By ${lightsOutConfig.updatedBy}` : ''}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                playSound('click', soundEnabled);
                setShowPreview(true);
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-white/80 hover:bg-white dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/15 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Eye className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <span>Preview Screen</span>
            </button>

            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleApplyAndSave(!lightsOutEnabled)}
              className={`no-liquid inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold whitespace-nowrap cursor-pointer disabled:opacity-60 transition-all shadow-md ${
                lightsOutEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-rose-600 hover:bg-rose-500 text-white'
              }`}
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : lightsOutEnabled ? (
                <Power className="w-4 h-4" />
              ) : (
                <PowerOff className="w-4 h-4" />
              )}
              <span>{lightsOutEnabled ? 'Turn Website ON' : 'Shutdown Website'}</span>
            </button>
          </div>
        </div>

        {lightsOutEnabled && (
          <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 dark:bg-purple-500/15 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-semibold text-purple-900 dark:text-purple-200">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 text-purple-600 dark:text-purple-400" />
              <span>
                Maintenance mode is currently active for all visitors.
              </span>
            </div>
            {lightsOutConfig.countdownEndsAtMs && lightsOutConfig.countdownEndsAtMs > 0 ? (
              <span className="font-mono tabular-nums font-bold text-purple-700 dark:text-purple-300">
                Live Remaining: {pad2(liveHms.h)}h : {pad2(liveHms.m)}m : {pad2(liveHms.s)}s
              </span>
            ) : (
              <span className="font-bold text-purple-700 dark:text-purple-300">
                Unlimited timer (manual reopen)
              </span>
            )}
          </div>
        )}
      </div>

      {/* Custom Countdown Timer Configuration */}
      <div className="rounded-[24px] liquid-acrylic-card p-5 sm:p-7 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-500/12 border border-purple-500/25 flex items-center justify-center text-purple-600 dark:text-purple-400">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Custom Countdown Timer
              </h3>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                Set how long maintenance will last (Hours, Minutes, Seconds).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => applyPreset(3600)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-400 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset 1h</span>
          </button>
        </div>

        {/* H : M : S Numeric Inputs */}
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <label className="block rounded-2xl border border-slate-200/85 dark:border-white/12 bg-white/75 dark:bg-white/[0.04] p-3.5 sm:p-4 text-center">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Hours
            </span>
            <input
              type="number"
              min={0}
              max={999}
              value={hours}
              onChange={(e) => {
                const v = Math.max(0, Math.min(999, Number(e.target.value) || 0));
                setHours(v);
              }}
              className="w-full text-center text-2xl sm:text-3xl font-extrabold font-mono tabular-nums bg-transparent text-[#0f172a] dark:text-white focus:outline-none"
            />
          </label>

          <label className="block rounded-2xl border border-slate-200/85 dark:border-white/12 bg-white/75 dark:bg-white/[0.04] p-3.5 sm:p-4 text-center">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Minutes
            </span>
            <input
              type="number"
              min={0}
              max={59}
              value={minutes}
              onChange={(e) => {
                const v = Math.max(0, Math.min(59, Number(e.target.value) || 0));
                setMinutes(v);
              }}
              className="w-full text-center text-2xl sm:text-3xl font-extrabold font-mono tabular-nums bg-transparent text-[#0f172a] dark:text-white focus:outline-none"
            />
          </label>

          <label className="block rounded-2xl border border-slate-200/85 dark:border-white/12 bg-white/75 dark:bg-white/[0.04] p-3.5 sm:p-4 text-center">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Seconds
            </span>
            <input
              type="number"
              min={0}
              max={59}
              value={seconds}
              onChange={(e) => {
                const v = Math.max(0, Math.min(59, Number(e.target.value) || 0));
                setSeconds(v);
              }}
              className="w-full text-center text-2xl sm:text-3xl font-extrabold font-mono tabular-nums bg-transparent text-[#0f172a] dark:text-white focus:outline-none"
            />
          </label>
        </div>

        {/* Quick Presets */}
        <div className="flex flex-wrap items-center gap-2">
          {TIMER_PRESETS.map((preset) => {
            const isSelected = totalDurationSec === preset.seconds;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset.seconds)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap border ${
                  isSelected
                    ? 'bg-purple-600 text-white border-purple-500 shadow-sm'
                    : 'bg-white/70 hover:bg-white dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-white/12'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Auto Reopen Toggle */}
        <label className="flex items-start gap-3 rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/60 dark:bg-white/[0.03] px-4 py-3 cursor-pointer">
          <input
            type="checkbox"
            checked={autoOpenOnZero}
            onChange={(e) => setAutoOpenOnZero(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-purple-600 rounded cursor-pointer"
          />
          <div className="text-xs">
            <span className="font-bold text-[#14171F] dark:text-slate-100 block">
              Automatically restore website when countdown hits 00:00:00
            </span>
            <span className="text-[#5A6275] dark:text-[#9AA3B8] font-medium">
              When unchecked, the timer holds at 00:00:00 until you manually turn the website back ON.
            </span>
          </div>
        </label>
      </div>

      {/* Maintenance Notice Message & Support Details */}
      <div className="rounded-[24px] liquid-acrylic-card p-5 sm:p-7 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center text-sky-600 dark:text-sky-400">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
              Maintenance Message &amp; Contact
            </h3>
            <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
              Customize what students see below the rotating dial.
            </p>
          </div>
        </div>

        <div className="space-y-3.5">
          <label className="block">
            <span className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Headline
            </span>
            <input
              type="text"
              maxLength={140}
              value={maintenanceTitle}
              onChange={(e) => setMaintenanceTitle(e.target.value)}
              placeholder={DEFAULT_MAINTENANCE_TITLE}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-white/15 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              Maintenance Message
            </span>
            <textarea
              rows={3}
              maxLength={600}
              value={maintenanceMessage}
              onChange={(e) => setMaintenanceMessage(e.target.value)}
              placeholder={DEFAULT_MAINTENANCE_MESSAGE}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-white/15 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40 resize-y"
            />
          </label>

          <label className="block">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              <Mail className="w-3.5 h-3.5 text-slate-400" />
              <span>Support Email (Contact &amp; Copy Email buttons)</span>
            </span>
            <input
              type="email"
              maxLength={180}
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              placeholder={DEFAULT_SUPPORT_EMAIL}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-slate-900/75 border border-slate-200 dark:border-white/15 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40"
            />
          </label>
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
          {lightsOutEnabled ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleApplyAndSave(true)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs sm:text-sm font-extrabold shadow-md transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>Update Active Timer &amp; Message</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => handleApplyAndSave(true)}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-rose-600 hover:from-purple-500 hover:to-rose-500 text-white text-xs sm:text-sm font-extrabold shadow-md transition-all cursor-pointer disabled:opacity-60"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <PowerOff className="w-4 h-4" />}
              <span>Shutdown Website With This Timer</span>
            </button>
          )}
        </div>
      </div>

      {showPreview && (
        <LightsOutOverlay
          onOpenAdminPin={() => setShowPreview(false)}
          previewMode
          onClosePreview={() => setShowPreview(false)}
          overrideConfig={{
            enabled: true,
            updatedAt: new Date().toISOString(),
            updatedBy: 'Admin Preview',
            updatedAtMs: Date.now(),
            countdownEndsAtMs: previewEndsAtMs,
            countdownDurationSec: totalDurationSec,
            maintenanceTitle: maintenanceTitle.trim() || DEFAULT_MAINTENANCE_TITLE,
            maintenanceMessage: maintenanceMessage.trim() || DEFAULT_MAINTENANCE_MESSAGE,
            supportEmail: supportEmail.trim() || DEFAULT_SUPPORT_EMAIL,
            autoOpenOnZero
          }}
        />
      )}
    </div>
  );
};
