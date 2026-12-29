import React, { useEffect, useState } from 'react';
import {
  Power,
  PowerOff,
  Loader2,
  Clock,
  CalendarClock,
  Eye,
  RotateCcw,
  ShieldAlert,
  Globe,
  Mail,
  MessageSquare,
  CheckCircle2,
  Minus,
  Plus,
  Save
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

function splitSecondsToDhms(totalSec: number): { d: number; h: number; m: number; s: number } {
  const safe = Math.max(0, Math.floor(totalSec));
  const d = Math.floor(safe / 86400);
  const h = Math.floor((safe % 86400) / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  return { d, h, m, s };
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

function toLocalDateTimeInputValue(ms: number): string {
  const date = new Date(ms);
  const y = date.getFullYear();
  const mo = pad2(date.getMonth() + 1);
  const da = pad2(date.getDate());
  const hr = pad2(date.getHours());
  const mi = pad2(date.getMinutes());
  return `${y}-${mo}-${da}T${hr}:${mi}`;
}

function formatReadableSummary(totalSec: number): string {
  if (totalSec <= 0) return 'No Countdown (Unlimited)';
  const { d, h, m, s } = splitSecondsToDhms(totalSec);
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0 || d > 0) parts.push(`${pad2(h)}h`);
  parts.push(`${pad2(m)}m`, `${pad2(s)}s`);
  return parts.join(' ');
}

const TIMER_PRESETS: Array<{ label: string; seconds: number }> = [
  { label: '5 min', seconds: 5 * 60 },
  { label: '15 min', seconds: 15 * 60 },
  { label: '30 min', seconds: 30 * 60 },
  { label: '1 hr', seconds: 60 * 60 },
  { label: '2 hrs', seconds: 2 * 3600 },
  { label: '6 hrs', seconds: 6 * 3600 },
  { label: '12 hrs', seconds: 12 * 3600 },
  { label: '24 hrs', seconds: 24 * 3600 },
  { label: 'No Timer', seconds: 0 }
];

const QUICK_ADD_CHIPS: Array<{ label: string; addSec: number }> = [
  { label: '+5m', addSec: 5 * 60 },
  { label: '+15m', addSec: 15 * 60 },
  { label: '+30m', addSec: 30 * 60 },
  { label: '+1h', addSec: 3600 },
  { label: '+6h', addSec: 6 * 3600 }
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

  const initialDhms = splitSecondsToDhms(lightsOutConfig.countdownDurationSec ?? 3600);

  const [timerMode, setTimerMode] = useState<'duration' | 'datetime'>('duration');
  const [days, setDays] = useState<number>(initialDhms.d);
  const [hours, setHours] = useState<number>(initialDhms.h);
  const [minutes, setMinutes] = useState<number>(initialDhms.m);
  const [seconds, setSeconds] = useState<number>(initialDhms.s);
  const [targetDateTime, setTargetDateTime] = useState<string>(() => {
    const baseMs =
      lightsOutConfig.countdownEndsAtMs && lightsOutConfig.countdownEndsAtMs > Date.now()
        ? lightsOutConfig.countdownEndsAtMs
        : Date.now() + (lightsOutConfig.countdownDurationSec ?? 3600) * 1000;
    return toLocalDateTimeInputValue(baseMs);
  });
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
  const [timerDirty, setTimerDirty] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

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
    if (!timerDirty && typeof lightsOutConfig.countdownDurationSec === 'number') {
      const synced = splitSecondsToDhms(lightsOutConfig.countdownDurationSec);
      setDays(synced.d);
      setHours(synced.h);
      setMinutes(synced.m);
      setSeconds(synced.s);
    }
  }, [
    lightsOutConfig.maintenanceTitle,
    lightsOutConfig.maintenanceMessage,
    lightsOutConfig.supportEmail,
    lightsOutConfig.autoOpenOnZero,
    lightsOutConfig.countdownDurationSec,
    timerDirty
  ]);

  const durationModeTotalSec =
    Math.max(0, Math.min(365, Math.floor(days || 0))) * 86400 +
    Math.max(0, Math.min(23, Math.floor(hours || 0))) * 3600 +
    Math.max(0, Math.min(59, Math.floor(minutes || 0))) * 60 +
    Math.max(0, Math.min(59, Math.floor(seconds || 0)));

  const parsedTargetMs = (() => {
    if (!targetDateTime) return 0;
    const ms = new Date(targetDateTime).getTime();
    return Number.isFinite(ms) ? ms : 0;
  })();

  const datetimeTotalSec =
    parsedTargetMs > nowMs ? Math.max(0, Math.ceil((parsedTargetMs - nowMs) / 1000)) : 0;

  const totalDurationSec = timerMode === 'datetime' ? datetimeTotalSec : durationModeTotalSec;

  const liveRemainingSec =
    lightsOutEnabled && lightsOutConfig.countdownEndsAtMs && lightsOutConfig.countdownEndsAtMs > 0
      ? Math.max(0, Math.floor((lightsOutConfig.countdownEndsAtMs - nowMs) / 1000))
      : 0;
  const liveHms = splitSecondsToHms(liveRemainingSec);

  const setDurationFromTotalSeconds = (totalSec: number) => {
    const clamped = Math.max(0, Math.min(365 * 86400, Math.floor(totalSec)));
    const next = splitSecondsToDhms(clamped);
    setDays(next.d);
    setHours(next.h);
    setMinutes(next.m);
    setSeconds(next.s);
    setTargetDateTime(toLocalDateTimeInputValue(Date.now() + Math.max(60, clamped) * 1000));
    setTimerDirty(true);
  };

  const applyPreset = (presetSeconds: number) => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setTimerMode('duration');
    setDurationFromTotalSeconds(presetSeconds);
  };

  const addDurationChunk = (addSec: number) => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setTimerMode('duration');
    setDurationFromTotalSeconds(durationModeTotalSec + addSec);
  };

  const stepUnit = (
    setter: React.Dispatch<React.SetStateAction<number>>,
    current: number,
    delta: number,
    max: number
  ) => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    setTimerDirty(true);
    setter(Math.max(0, Math.min(max, current + delta)));
  };

  const setQuickClockTarget = (dayOffset: number, hour24: number, minute = 0) => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour24, minute, 0, 0);
    if (d.getTime() <= Date.now()) {
      d.setDate(d.getDate() + 1);
    }
    setTimerMode('datetime');
    setTargetDateTime(toLocalDateTimeInputValue(d.getTime()));
    setTimerDirty(true);
  };

  const handleApplyAndSave = async (
    targetEnabled: boolean,
    overrideSeconds?: number,
    overrideEndsAtMs?: number
  ) => {
    if (isSaving) return;

    const effectiveDurationSec =
      typeof overrideSeconds === 'number' ? Math.max(0, Math.floor(overrideSeconds)) : totalDurationSec;

    if (targetEnabled && timerMode === 'datetime' && typeof overrideEndsAtMs !== 'number' && parsedTargetMs <= Date.now()) {
      triggerHaptic('error', hapticsEnabled);
      showToast('Please pick a future date and time for the custom timer.', 'error');
      return;
    }

    setIsSaving(true);
    playSound('click', soundEnabled);
    const endsAtMs = targetEnabled
      ? typeof overrideEndsAtMs === 'number'
        ? overrideEndsAtMs
        : timerMode === 'datetime' && parsedTargetMs > Date.now()
        ? parsedTargetMs
        : effectiveDurationSec > 0
        ? Date.now() + effectiveDurationSec * 1000
        : 0
      : 0;

    try {
      const res = await setLightsOutEnabled(targetEnabled, {
        countdownDurationSec: effectiveDurationSec,
        countdownEndsAtMs: endsAtMs,
        maintenanceTitle: maintenanceTitle.trim() || DEFAULT_MAINTENANCE_TITLE,
        maintenanceMessage: maintenanceMessage.trim() || DEFAULT_MAINTENANCE_MESSAGE,
        supportEmail: supportEmail.trim() || DEFAULT_SUPPORT_EMAIL,
        autoOpenOnZero
      });
      if (res.ok) {
        setTimerDirty(false);
        playSound('success', soundEnabled);
        triggerHaptic(targetEnabled ? 'medium' : 'success', hapticsEnabled);
        showToast(
          targetEnabled
            ? effectiveDurationSec > 0
              ? `Custom shutdown timer active: ${formatReadableSummary(effectiveDurationSec)}.`
              : 'Website shut down — maintenance screen is live with no countdown limit.'
            : typeof overrideSeconds === 'number'
            ? `Saved custom timer (${formatReadableSummary(effectiveDurationSec)}) for next shutdown.`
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

  const handleExtendLiveTimer = async (extraMinutes: number) => {
    const baseMs =
      lightsOutConfig.countdownEndsAtMs && lightsOutConfig.countdownEndsAtMs > Date.now()
        ? lightsOutConfig.countdownEndsAtMs
        : Date.now();
    const nextEndsAtMs = baseMs + extraMinutes * 60 * 1000;
    const nextDurationSec = Math.max(60, Math.ceil((nextEndsAtMs - Date.now()) / 1000));
    setTimerMode('duration');
    setDurationFromTotalSeconds(nextDurationSec);
    await handleApplyAndSave(true, nextDurationSec, nextEndsAtMs);
  };

  const computedTargetMs =
    timerMode === 'datetime'
      ? parsedTargetMs > nowMs
        ? parsedTargetMs
        : 0
      : totalDurationSec > 0
      ? nowMs + totalDurationSec * 1000
      : 0;

  const previewEndsAtMs =
    lightsOutEnabled && lightsOutConfig.countdownEndsAtMs && lightsOutConfig.countdownEndsAtMs > 0
      ? lightsOutConfig.countdownEndsAtMs
      : computedTargetMs;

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
                Pause public access with interlocking gears &amp; a live countdown timer. Students see the maintenance screen while Admins can bypass with the Admin Code.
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
              <span>Maintenance mode is currently active for all visitors.</span>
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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-purple-500/12 border border-purple-500/25 flex items-center justify-center text-purple-600 dark:text-purple-400 shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#14171F] dark:text-[#F2F4F8]">
                Custom Timer Setup
              </h3>
              <p className="text-xs text-[#5A6275] dark:text-[#9AA3B8] font-medium">
                Set a custom countdown by duration or pick an exact reopen date &amp; time.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {/* Mode Switcher: Duration vs Exact Date & Time */}
            <div className="inline-flex rounded-xl border border-slate-200/85 dark:border-white/12 bg-white/70 dark:bg-white/[0.04] p-1">
              <button
                type="button"
                onClick={() => {
                  playSound('click', soundEnabled);
                  setTimerMode('duration');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  timerMode === 'duration'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Duration</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  playSound('click', soundEnabled);
                  if (!targetDateTime || parsedTargetMs <= Date.now()) {
                    setTargetDateTime(
                      toLocalDateTimeInputValue(Date.now() + Math.max(300, durationModeTotalSec || 3600) * 1000)
                    );
                  }
                  setTimerMode('datetime');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  timerMode === 'datetime'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Date &amp; Time</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => applyPreset(3600)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-purple-600 dark:hover:text-purple-400 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>1h</span>
            </button>
          </div>
        </div>

        {timerMode === 'duration' ? (
          <>
            {/* D : H : M : S Stepper Fields */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
              {(
                [
                  { label: 'Days', value: days, setter: setDays, max: 365 },
                  { label: 'Hours', value: hours, setter: setHours, max: 23 },
                  { label: 'Minutes', value: minutes, setter: setMinutes, max: 59 },
                  { label: 'Seconds', value: seconds, setter: setSeconds, max: 59 }
                ] as const
              ).map((unit) => (
                <div
                  key={unit.label}
                  className="rounded-2xl border border-slate-200/85 dark:border-white/12 bg-white/75 dark:bg-white/[0.04] p-3 sm:p-3.5 flex flex-col items-center gap-2"
                >
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {unit.label}
                  </span>
                  <div className="flex items-center justify-between gap-1.5 w-full">
                    <button
                      type="button"
                      onClick={() => stepUnit(unit.setter, unit.value, -1, unit.max)}
                      aria-label={`Decrease ${unit.label}`}
                      className="w-8 h-8 rounded-lg border border-slate-200/80 dark:border-white/12 bg-white/80 dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/[0.12] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={unit.max}
                      aria-label={unit.label}
                      value={unit.value}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const num = raw === '' ? 0 : parseInt(raw, 10);
                        setTimerDirty(true);
                        unit.setter(Math.max(0, Math.min(unit.max, Number.isFinite(num) ? num : 0)));
                      }}
                      className="w-full min-w-0 text-center text-2xl sm:text-[26px] font-extrabold font-mono tabular-nums bg-transparent text-[#0f172a] dark:text-white focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <button
                      type="button"
                      onClick={() => stepUnit(unit.setter, unit.value, 1, unit.max)}
                      aria-label={`Increase ${unit.label}`}
                      className="w-8 h-8 rounded-lg border border-slate-200/80 dark:border-white/12 bg-white/80 dark:bg-white/[0.06] hover:bg-slate-100 dark:hover:bg-white/[0.12] text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Quick Duration Presets + Quick-Add Time Chips */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {TIMER_PRESETS.map((preset) => {
                  const isSelected = durationModeTotalSec === preset.seconds;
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

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
                  Quick Add:
                </span>
                {QUICK_ADD_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => addDurationChunk(chip.addSec)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-purple-500/10 hover:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-500/25 transition-colors cursor-pointer"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          /* Exact Target Date & Time Picker Mode */
          <div className="space-y-3.5">
            <label className="block rounded-2xl border border-slate-200/85 dark:border-white/12 bg-white/75 dark:bg-white/[0.04] p-4 space-y-2">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Shutdown Ends At (Local Date &amp; Time)
              </span>
              <input
                type="datetime-local"
                value={targetDateTime}
                min={toLocalDateTimeInputValue(Date.now() + 60000)}
                onChange={(e) => {
                  setTargetDateTime(e.target.value);
                  setTimerDirty(true);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-white/15 text-sm sm:text-base font-bold font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/40"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
                Quick Target:
              </span>
              <button
                type="button"
                onClick={() => setQuickClockTarget(0, 21, 0)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/75 hover:bg-white dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/12 cursor-pointer"
              >
                Today 9:00 PM
              </button>
              <button
                type="button"
                onClick={() => setQuickClockTarget(0, 23, 59)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/75 hover:bg-white dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/12 cursor-pointer"
              >
                Midnight (11:59 PM)
              </button>
              <button
                type="button"
                onClick={() => setQuickClockTarget(1, 8, 0)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/75 hover:bg-white dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/12 cursor-pointer"
              >
                Tomorrow 8:00 AM
              </button>
              <button
                type="button"
                onClick={() => setQuickClockTarget(1, 18, 0)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white/75 hover:bg-white dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/12 cursor-pointer"
              >
                Tomorrow 6:00 PM
              </button>
            </div>
          </div>
        )}

        {/* Live Calculated End-Time Summary Bar */}
        <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/85 dark:bg-white/[0.03] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-700 dark:text-slate-200">
            Selected Timer:{' '}
            <span className="font-mono text-purple-700 dark:text-purple-300">
              {formatReadableSummary(totalDurationSec)}
            </span>
          </span>
          <span className="font-medium text-slate-500 dark:text-slate-400">
            {computedTargetMs > 0
              ? `Ends at ${new Date(computedTargetMs).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit'
                })}`
              : 'Runs until manually turned back ON'}
          </span>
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

        {/* Direct Custom Timer Action Controls */}
        <div className="pt-1 flex flex-wrap items-center justify-end gap-2.5">
          {lightsOutEnabled ? (
            <>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleExtendLiveTimer(15)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/80 hover:bg-white dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-purple-700 dark:text-purple-300 border border-purple-500/30 text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>Extend +15m</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleApplyAndSave(true)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs sm:text-sm font-extrabold shadow-md transition-colors cursor-pointer disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>Apply Custom Timer Now</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleApplyAndSave(false, totalDurationSec, 0)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/80 hover:bg-white dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-white/15 text-xs sm:text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                <span>Save Timer Preset</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleApplyAndSave(true)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-rose-600 hover:from-purple-500 hover:to-rose-500 text-white text-xs sm:text-sm font-extrabold shadow-md transition-all cursor-pointer disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <PowerOff className="w-4 h-4" />}
                <span>Shutdown Website With Custom Timer</span>
              </button>
            </>
          )}
        </div>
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
              Customize what students see below the rotating gears.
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
