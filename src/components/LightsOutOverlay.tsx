import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { ShieldCheck, Copy, Check, Mail, X, Volume2, VolumeX } from 'lucide-react';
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

const MAINTENANCE_YT_VIDEO_ID = '0z-dqqtxqUs';
const MAINTENANCE_BG_VOLUME = 45;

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

/**
 * Builds a G1-smooth, curved-edge gear silhouette matching the user's reference image:
 * - Broad circular outer crowns with generous curved shoulders (zero sharp corners)
 * - Smoothly tapered flanks with G1-continuous tangent transitions into circular root valleys
 * - Optional radial inset for the 3D soft-bevel edge rim
 */
function buildCurvedDialGearPath(
  teeth: number,
  moduleSize: number,
  addendumFactor: number,
  dedendumFactor: number,
  holeRadius: number,
  inset = 0
): string {
  const rPitch = (teeth * moduleSize) / 2;
  const rOuter = rPitch + addendumFactor * moduleSize - inset;
  const rRoot = Math.max(holeRadius + 2.2, rPitch - dedendumFactor * moduleSize + inset * 0.72);
  const step = (Math.PI * 2) / teeth;

  const midR = (rOuter + rRoot) * 0.5;
  const dAng = inset / Math.max(8, midR);

  const aRootStart = Math.min(0.31 * step, Math.max(0.18 * step, 0.255 * step + dAng * 0.65));
  const aRootBlend = Math.max(0.17 * step, aRootStart - 0.056 * step);
  const aTipShoulder = Math.max(0.08 * step, 0.145 * step - dAng * 0.76);
  const aTipArc = Math.max(0.025 * step, aTipShoulder - 0.054 * step);

  const xy = (r: number, angle: number): [number, number] => [
    r * Math.cos(angle),
    r * Math.sin(angle)
  ];
  const lerpPt = (a: [number, number], b: [number, number], t: number): [number, number] => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t
  ];
  const fmt = (p: [number, number]): string => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`;

  const startStr = fmt(xy(rRoot, -aRootStart));
  let d = `M ${startStr}`;

  for (let i = 0; i < teeth; i++) {
    const c = i * step;

    if (i > 0) {
      d += ` A ${rRoot.toFixed(2)} ${rRoot.toFixed(2)} 0 0 1 ${fmt(xy(rRoot, c - aRootStart))}`;
    }

    const lRootCorner = xy(rRoot, c - aRootBlend);
    const lTipCorner = xy(rOuter, c - aTipShoulder);
    const lFlankLow = lerpPt(lRootCorner, lTipCorner, 0.34);
    const lFlankHigh = lerpPt(lRootCorner, lTipCorner, 0.66);

    d += ` Q ${fmt(lRootCorner)}, ${fmt(lFlankLow)}`;
    d += ` L ${fmt(lFlankHigh)}`;
    d += ` Q ${fmt(lTipCorner)}, ${fmt(xy(rOuter, c - aTipArc))}`;
    d += ` A ${rOuter.toFixed(2)} ${rOuter.toFixed(2)} 0 0 1 ${fmt(xy(rOuter, c + aTipArc))}`;

    const rTipCorner = xy(rOuter, c + aTipShoulder);
    const rRootCorner = xy(rRoot, c + aRootBlend);
    const rFlankHigh = lerpPt(rTipCorner, rRootCorner, 0.34);
    const rFlankLow = lerpPt(rTipCorner, rRootCorner, 0.66);

    d += ` Q ${fmt(rTipCorner)}, ${fmt(rFlankHigh)}`;
    d += ` L ${fmt(rFlankLow)}`;
    d += ` Q ${fmt(rRootCorner)}, ${fmt(xy(rRoot, c + aRootStart))}`;
  }

  d += ` A ${rRoot.toFixed(2)} ${rRoot.toFixed(2)} 0 0 1 ${startStr} Z`;
  d += ` M ${holeRadius} 0 A ${holeRadius} ${holeRadius} 0 1 0 ${-holeRadius} 0 A ${holeRadius} ${holeRadius} 0 1 0 ${holeRadius} 0 Z`;

  return d;
}

function buildRingPath(outerRadius: number, innerRadius: number): string {
  return `M ${outerRadius} 0 A ${outerRadius} ${outerRadius} 0 1 1 ${-outerRadius} 0 A ${outerRadius} ${outerRadius} 0 1 1 ${outerRadius} 0 Z M ${innerRadius} 0 A ${innerRadius} ${innerRadius} 0 1 0 ${-innerRadius} 0 A ${innerRadius} ${innerRadius} 0 1 0 ${innerRadius} 0 Z`;
}

// Shared module (5.4) guarantees identical tooth pitch & zero-overlap 4:3 meshing across 360°
const GEAR_MODULE = 5.4;
const PRIMARY_HOLE_R = 8.4;
const SECONDARY_HOLE_R = 5.4;
const PRIMARY_GEAR_OUTER_PATH = buildCurvedDialGearPath(8, GEAR_MODULE, 0.72, 0.88, PRIMARY_HOLE_R, 0);
const PRIMARY_GEAR_INNER_PATH = buildCurvedDialGearPath(8, GEAR_MODULE, 0.72, 0.88, PRIMARY_HOLE_R, 1.45);
const PRIMARY_GEAR_WELL_PATH = buildRingPath(15.2, PRIMARY_HOLE_R);
const PRIMARY_GEAR_COLLAR_PATH = buildRingPath(12.2, PRIMARY_HOLE_R);

const SECONDARY_GEAR_OUTER_PATH = buildCurvedDialGearPath(6, GEAR_MODULE, 0.68, 0.88, SECONDARY_HOLE_R, 0);
const SECONDARY_GEAR_INNER_PATH = buildCurvedDialGearPath(6, GEAR_MODULE, 0.68, 0.88, SECONDARY_HOLE_R, 1.2);
const SECONDARY_GEAR_WELL_PATH = buildRingPath(10.4, SECONDARY_HOLE_R);
const SECONDARY_GEAR_COLLAR_PATH = buildRingPath(8.4, SECONDARY_HOLE_R);

// Line-of-centers angle = -42° (Big Violet gear bottom-left, Smaller Pearl gear top-right)
const PRIMARY_GEAR_PHASE_DEG = -42;
const SECONDARY_GEAR_PHASE_DEG = 168;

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
  const [musicMuted, setMusicMuted] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const musicMutedRef = useRef(false);
  const musicPlayingRef = useRef(false);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const dialTapCountRef = useRef<number>(0);
  const dialTapResetTimerRef = useRef<number | null>(null);

  musicMutedRef.current = musicMuted;
  musicPlayingRef.current = musicPlaying;

  const sendYtCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch {}
  }, []);

  const registerYtListeners = useCallback(() => {
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage(
        JSON.stringify({ event: 'listening', id: 'sapro-maintenance-bgm', channel: 'widget' }),
        '*'
      );
    } catch {}
    if (!musicMutedRef.current) {
      sendYtCommand('unMute');
      sendYtCommand('setVolume', [MAINTENANCE_BG_VOLUME]);
      sendYtCommand('playVideo');
    } else {
      sendYtCommand('mute');
    }
  }, [sendYtCommand]);

  useEffect(() => {
    setNowMs(Date.now());
    if (!endsAtMs) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [endsAtMs]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (
        !event.origin.includes('youtube.com') &&
        !event.origin.includes('youtube-nocookie.com')
      ) {
        return;
      }
      let payload: Record<string, unknown> | null = null;
      if (typeof event.data === 'string') {
        try {
          payload = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        payload = event.data as Record<string, unknown>;
      }
      if (!payload) return;

      const info =
        payload.info && typeof payload.info === 'object'
          ? (payload.info as Record<string, unknown>)
          : null;
      const state =
        typeof info?.playerState === 'number'
          ? info.playerState
          : typeof payload.info === 'number' && payload.event === 'onStateChange'
          ? payload.info
          : undefined;

      if (state === 1) {
        setMusicPlaying(true);
      } else if (state === 2) {
        setMusicPlaying(false);
      } else if (state === 0) {
        // Fallback seamless loop in case playlist loop stalls
        sendYtCommand('seekTo', [0, true]);
        if (!musicMutedRef.current) {
          sendYtCommand('playVideo');
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [sendYtCommand]);

  // First-gesture autoplay unlock for mobile Chrome / Safari when browser blocks unmuted autoplay
  useEffect(() => {
    const unlockAudio = (e: Event) => {
      if (musicMutedRef.current || musicPlayingRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-bg-music-toggle="true"]')) return;
      sendYtCommand('unMute');
      sendYtCommand('setVolume', [MAINTENANCE_BG_VOLUME]);
      sendYtCommand('playVideo');
    };

    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
    };
  }, [sendYtCommand]);

  useEffect(() => {
    return () => {
      if (dialTapResetTimerRef.current !== null) {
        window.clearTimeout(dialTapResetTimerRef.current);
      }
    };
  }, []);

  if (typeof document === 'undefined') return null;

  const originParam =
    typeof window !== 'undefined' && window.location?.origin
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';
  const ytEmbedUrl = `https://www.youtube.com/embed/${MAINTENANCE_YT_VIDEO_ID}?autoplay=1&loop=1&playlist=${MAINTENANCE_YT_VIDEO_ID}&enablejsapi=1&controls=0&disablekb=1&fs=0&modestbranding=1&rel=0&playsinline=1${originParam}`;

  const remainingSeconds =
    endsAtMs > 0 ? Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000)) : 0;
  const { hours, minutes, seconds } = splitSecondsToHms(remainingSeconds);
  const timerFinished = endsAtMs > 0 && remainingSeconds === 0;

  const headline = (activeConfig.maintenanceTitle || DEFAULT_MAINTENANCE_TITLE).trim();
  const message = (activeConfig.maintenanceMessage || DEFAULT_MAINTENANCE_MESSAGE).trim();
  const supportEmail = (activeConfig.supportEmail || DEFAULT_SUPPORT_EMAIL).trim();

  const handleToggleMusic = () => {
    triggerHaptic('light', hapticsEnabled);
    if (musicMuted || !musicPlaying) {
      setMusicMuted(false);
      musicMutedRef.current = false;
      sendYtCommand('unMute');
      sendYtCommand('setVolume', [MAINTENANCE_BG_VOLUME]);
      sendYtCommand('playVideo');
      setMusicPlaying(true);
    } else {
      setMusicMuted(true);
      musicMutedRef.current = true;
      sendYtCommand('mute');
      sendYtCommand('pauseVideo');
      setMusicPlaying(false);
    }
  };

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
      className="fixed inset-0 z-[2147483640] flex flex-col items-center px-4 sm:px-6 md:px-8 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pt-[max(1.75rem,env(safe-area-inset-top))] sm:pb-[max(1.75rem,env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain select-none"
      style={{
        background:
          'radial-gradient(80% 55% at 50% 0%, rgba(124, 58, 237, 0.18) 0%, rgba(15, 23, 42, 0.65) 48%, #05070C 100%)'
      }}
    >
      {/* Hidden looping YouTube background music player — unmounts immediately when maintenance ends */}
      <iframe
        ref={ytIframeRef}
        src={ytEmbedUrl}
        title="Maintenance background music"
        allow="autoplay; encrypted-media"
        referrerPolicy="strict-origin-when-cross-origin"
        tabIndex={-1}
        aria-hidden="true"
        onLoad={registerYtListeners}
        className="pointer-events-none fixed -left-[9999px] -top-[9999px] w-px h-px opacity-0 border-0"
      />

      {/* Subtle overhead ambient diffusion */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[520px] h-[300px] rounded-full bg-violet-600/18 blur-[120px]" />
      </div>

      {/* Minimal Top-Right Sound Toggle (+ Close Preview when previewing) */}
      <div className="fixed top-[max(0.875rem,env(safe-area-inset-top))] right-[max(0.875rem,env(safe-area-inset-right))] sm:top-[max(1.125rem,env(safe-area-inset-top))] sm:right-[max(1.25rem,env(safe-area-inset-right))] z-30 flex items-center gap-2">
        <button
          type="button"
          data-bg-music-toggle="true"
          onClick={handleToggleMusic}
          aria-label={musicMuted ? 'Play background music' : 'Mute background music'}
          title={musicMuted ? 'Play background music' : 'Mute background music'}
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.14] text-slate-200 flex items-center justify-center backdrop-blur-md cursor-pointer transition-colors"
        >
          {musicMuted ? (
            <VolumeX className="w-4 h-4 text-slate-400" />
          ) : (
            <Volume2 className="w-4 h-4 text-violet-300" />
          )}
        </button>

        {previewMode && onClosePreview && (
          <button
            type="button"
            onClick={onClosePreview}
            className="inline-flex items-center gap-1.5 px-3.5 h-9 sm:h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold backdrop-blur-md cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close Preview</span>
          </button>
        )}
      </div>

      {/* Centered Obsidian Glass Maintenance Card — vertical on portrait phones/tablets, sleek wide 2-column on landscape tablets & desktop */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 my-auto shrink-0 w-full max-w-[380px] sm:max-w-[468px] min-[640px]:landscape:max-w-[740px] lg:max-w-[820px] rounded-[24px] sm:rounded-[28px] border border-white/[0.11] bg-[#0B0F17]/90 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_28px_80px_rgba(0,0,0,0.82)] px-5 py-5 sm:px-7 sm:py-6 min-[640px]:landscape:px-7 min-[640px]:landscape:py-6 lg:px-10 lg:py-8 grid grid-cols-1 min-[640px]:landscape:grid-cols-[1.06fr_1fr] lg:grid-cols-[1.06fr_1fr] items-center gap-4 sm:gap-5 min-[640px]:landscape:gap-7 lg:gap-10"
      >
        {/* Left Column: Eyebrow, 3D Interlocked Gears, Headline & Message */}
        <div className="flex flex-col items-center text-center min-[640px]:landscape:items-start min-[640px]:landscape:text-left lg:items-start lg:text-left min-w-0">
          <p className="text-[10.5px] sm:text-[11px] font-semibold tracking-[0.18em] uppercase text-slate-400">
            Scheduled Maintenance
          </p>

          {/* Interlocked Curved-Edge 3D Sculpted Gears (bottom-left violet + top-right pearl, smooth 4:3 meshing) */}
          <div
            onClick={handleDialTap}
            className="relative my-2.5 sm:my-3 min-[640px]:landscape:my-2.5 lg:my-4 flex items-center justify-center w-[96px] sm:w-[112px] min-[640px]:landscape:w-[92px] lg:w-[118px] aspect-[76/73] shrink-0 cursor-default"
          >
            <div
              aria-hidden="true"
              className="absolute inset-0 rounded-full bg-violet-500/20 blur-2xl"
            />

            {/* Primary Violet Gear — Bottom-Left (8 curved teeth, CW 3 turns / 24s) */}
            <div
              aria-hidden="true"
              className="absolute pointer-events-none drop-shadow-[0_4px_14px_rgba(124,92,255,0.42)]"
              style={{
                left: '35.1262%',
                top: '63.5284%',
                width: '79.5334%',
                height: '82.5764%',
                transform: 'translate(-50%, -50%)'
              }}
            >
              <svg
                viewBox="-30 -30 60 60"
                fill="none"
                className="w-full h-full block sapro-gear-drive-cw"
              >
                <defs>
                  <radialGradient id="sapro-violet-face" cx="0" cy="0" r="25.5" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#8869FF" />
                    <stop offset="72%" stopColor="#7A5AF8" />
                    <stop offset="100%" stopColor="#6B48EC" />
                  </radialGradient>
                </defs>
                <g transform={`rotate(${PRIMARY_GEAR_PHASE_DEG})`}>
                  <path d={PRIMARY_GEAR_OUTER_PATH} fill="#5C38DE" fillRule="evenodd" />
                  <path d={PRIMARY_GEAR_INNER_PATH} fill="url(#sapro-violet-face)" fillRule="evenodd" />
                </g>
              </svg>

              {/* Stationary 3D sunken recess + raised pearl-white collar ring */}
              <svg
                viewBox="-30 -30 60 60"
                fill="none"
                className="absolute inset-0 w-full h-full block pointer-events-none"
              >
                <defs>
                  <linearGradient id="sapro-violet-well" x1="-12" y1="-12" x2="12" y2="12" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#4626BA" />
                    <stop offset="55%" stopColor="#5C3CE0" />
                    <stop offset="100%" stopColor="#7D5FF8" />
                  </linearGradient>
                  <linearGradient id="sapro-pearl-collar" x1="-10" y1="-10" x2="10" y2="10" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#F9F7FF" />
                    <stop offset="60%" stopColor="#E6DFFA" />
                    <stop offset="100%" stopColor="#C9BFE8" />
                  </linearGradient>
                </defs>
                <path d={PRIMARY_GEAR_WELL_PATH} fill="url(#sapro-violet-well)" fillRule="evenodd" />
                <circle cx="0" cy="0" r="15.1" stroke="#3F21AD" strokeWidth="0.8" strokeOpacity="0.45" />
                <path d={PRIMARY_GEAR_COLLAR_PATH} fill="url(#sapro-pearl-collar)" fillRule="evenodd" />
                <circle cx="0" cy="0" r="12.15" stroke="#FFFFFF" strokeWidth="0.45" strokeOpacity="0.65" />
              </svg>
            </div>

            {/* Secondary Pearl-Lavender Gear — Top-Right (6 curved teeth, CCW 4 turns / 24s) */}
            <div
              aria-hidden="true"
              className="absolute pointer-events-none drop-shadow-[0_4px_10px_rgba(15,23,42,0.5)]"
              style={{
                left: '72.1641%',
                top: '28.9020%',
                width: '63.6267%',
                height: '66.0611%',
                transform: 'translate(-50%, -50%)'
              }}
            >
              <svg
                viewBox="-24 -24 48 48"
                fill="none"
                className="w-full h-full block sapro-gear-pinion-ccw"
              >
                <defs>
                  <radialGradient id="sapro-pearl-face" cx="0" cy="0" r="20" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#F9F7FF" />
                    <stop offset="72%" stopColor="#ECE6FA" />
                    <stop offset="100%" stopColor="#DCD2F4" />
                  </radialGradient>
                </defs>
                <g transform={`rotate(${SECONDARY_GEAR_PHASE_DEG})`}>
                  <path d={SECONDARY_GEAR_OUTER_PATH} fill="#C2B5E4" fillRule="evenodd" />
                  <path d={SECONDARY_GEAR_INNER_PATH} fill="url(#sapro-pearl-face)" fillRule="evenodd" />
                </g>
              </svg>

              {/* Stationary 3D sunken recess + raised violet collar ring */}
              <svg
                viewBox="-24 -24 48 48"
                fill="none"
                className="absolute inset-0 w-full h-full block pointer-events-none"
              >
                <defs>
                  <linearGradient id="sapro-pearl-well" x1="-8" y1="-8" x2="8" y2="8" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#B4A6DB" />
                    <stop offset="55%" stopColor="#D3C8EE" />
                    <stop offset="100%" stopColor="#F4F0FD" />
                  </linearGradient>
                  <linearGradient id="sapro-violet-collar" x1="-7" y1="-7" x2="7" y2="7" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#8E70FF" />
                    <stop offset="60%" stopColor="#7250F2" />
                    <stop offset="100%" stopColor="#5534D1" />
                  </linearGradient>
                </defs>
                <path d={SECONDARY_GEAR_WELL_PATH} fill="url(#sapro-pearl-well)" fillRule="evenodd" />
                <circle cx="0" cy="0" r="10.35" stroke="#9F90CC" strokeWidth="0.65" strokeOpacity="0.45" />
                <path d={SECONDARY_GEAR_COLLAR_PATH} fill="url(#sapro-violet-collar)" fillRule="evenodd" />
                <circle cx="0" cy="0" r="8.35" stroke="#A78BFA" strokeWidth="0.4" strokeOpacity="0.55" />
              </svg>
            </div>
          </div>

          <h1
            id="lights-out-title"
            className="text-[22px] sm:text-[26px] min-[640px]:landscape:text-[24px] lg:text-[30px] font-bold tracking-tight text-white text-balance leading-tight"
          >
            {headline}
          </h1>

          <p className="mt-2 max-w-[336px] sm:max-w-[380px] lg:max-w-[360px] text-[12.5px] sm:text-[13.5px] lg:text-[14px] text-slate-300/80 font-normal leading-relaxed">
            {message}
          </p>
        </div>

        {/* Right Column: Countdown Chronometer, Support Actions & Footer */}
        <div className="flex flex-col items-center text-center w-full min-w-0 min-[640px]:landscape:pl-7 min-[640px]:landscape:border-l min-[640px]:landscape:border-white/[0.08] lg:pl-10 lg:border-l lg:border-white/[0.08]">
          {/* Unified Chronometer Countdown Strip */}
          <div className="w-full grid grid-cols-3 divide-x divide-white/[0.08] rounded-2xl border border-white/[0.09] bg-white/[0.03] overflow-hidden">
            <div className="py-2.5 sm:py-3.5 px-1.5 sm:px-2">
              <div className="text-[22px] sm:text-[28px] lg:text-[32px] font-bold font-mono tabular-nums text-white tracking-tight leading-none">
                {pad2(hours)}
              </div>
              <div className="mt-1.5 text-[9.5px] sm:text-[10.5px] font-medium tracking-[0.14em] text-slate-400 uppercase">
                Hours
              </div>
            </div>

            <div className="py-2.5 sm:py-3.5 px-1.5 sm:px-2">
              <div className="text-[22px] sm:text-[28px] lg:text-[32px] font-bold font-mono tabular-nums text-white tracking-tight leading-none">
                {pad2(minutes)}
              </div>
              <div className="mt-1.5 text-[9.5px] sm:text-[10.5px] font-medium tracking-[0.14em] text-slate-400 uppercase">
                Minutes
              </div>
            </div>

            <div className="py-2.5 sm:py-3.5 px-1.5 sm:px-2">
              <div className="text-[22px] sm:text-[28px] lg:text-[32px] font-bold font-mono tabular-nums text-white tracking-tight leading-none">
                {pad2(seconds)}
              </div>
              <div className="mt-1.5 text-[9.5px] sm:text-[10.5px] font-medium tracking-[0.14em] text-slate-400 uppercase">
                Seconds
              </div>
            </div>
          </div>

          {timerFinished && (
            <p className="mt-2.5 text-xs font-medium text-violet-300">
              Countdown completed — wrapping up updates, please check back in a moment.
            </p>
          )}

          {/* Primary & Secondary Support Actions — balanced full-width pair */}
          <div className="mt-4 sm:mt-5 grid grid-cols-2 gap-2 sm:gap-2.5 w-full">
            <button
              type="button"
              onClick={handleContactSupport}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-[12px] sm:text-[13px] font-semibold transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap min-h-[42px]"
            >
              <Mail className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Contact Support</span>
            </button>

            <button
              type="button"
              onClick={handleCopyEmail}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 text-[12px] sm:text-[13px] font-medium transition-colors cursor-pointer active:scale-[0.98] whitespace-nowrap min-h-[42px]"
            >
              {copiedEmail ? (
                <>
                  <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-400 shrink-0" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 shrink-0" />
                  <span>Copy Email</span>
                </>
              )}
            </button>
          </div>

          {/* Footer & Admin Access */}
          <div className="mt-4 pt-3 w-full border-t border-white/[0.08] flex flex-col items-center gap-1">
            <p className="text-[11px] sm:text-xs text-slate-500 font-normal">
              &copy; {new Date().getFullYear()} Study Alpha Pro. All rights reserved.
            </p>
            <p className="text-[10.5px] sm:text-[11px] text-slate-400/75 font-normal">
              This music is not owned by me.
            </p>

            {!previewMode && (
              <button
                type="button"
                onClick={handleAdminAccessClick}
                className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11.5px] sm:text-xs font-medium text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>If you are admin</span>
              </button>
            )}
          </div>
        </div>
      </motion.div>
    </div>,
    document.body
  );
};
