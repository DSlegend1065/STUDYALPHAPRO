import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
import { UiExperienceMode } from '../services/authAndDeviceService';
import {
  DEVICE_PROFILE_EVENT,
  DeviceProfile,
  getCachedDeviceProfile
} from '../utils/deviceAdapter';
import { ArrowRight, Crown, Loader2, AlertCircle } from 'lucide-react';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';

const SMOOTH_EASE = [0.16, 1, 0.3, 1] as const;

const EDGE_PALETTE = [
  '#38BDF8',
  '#34D399',
  '#FBBF24',
  '#F472B6',
  '#A78BFA',
  '#60A5FA',
  '#FB7185',
  '#2DD4BF',
  '#F59E0B',
  '#FFFFFF'
] as const;

interface SideConfettiPiece {
  id: string;
  side: 'left' | 'right' | 'top' | 'bottom' | 'tl' | 'tr' | 'bl' | 'br';
  offsetPct: number;
  dxVw: number;
  dyVh: number;
  w: number;
  h: number;
  isCircle: boolean;
  rotateStart: number;
  rotateEnd: number;
  delay: number;
  duration: number;
  color: string;
}

const ALL_SIDE_CONFETTI: SideConfettiPiece[] = (() => {
  const items: SideConfettiPiece[] = [];
  let idx = 0;

  // Left side -> inward right (2 waves)
  [12, 24, 36, 50, 64, 76, 88].forEach((topPct, i) => {
    items.push({
      id: `L1-${i}`,
      side: 'left',
      offsetPct: topPct,
      dxVw: 26 + ((i * 7) % 24),
      dyVh: ((i % 2 === 0 ? -1 : 1) * (8 + ((i * 5) % 14))),
      w: i % 3 === 0 ? 10 : 14,
      h: i % 3 === 0 ? 10 : 6,
      isCircle: i % 4 === 0,
      rotateStart: -25 + i * 18,
      rotateEnd: 240 + i * 35,
      delay: 0.52 + i * 0.04,
      duration: 1.75 + (i % 3) * 0.2,
      color: EDGE_PALETTE[idx++ % EDGE_PALETTE.length]
    });
    items.push({
      id: `L2-${i}`,
      side: 'left',
      offsetPct: (topPct + 6) % 92,
      dxVw: 20 + ((i * 9) % 22),
      dyVh: ((i % 2 === 0 ? 1 : -1) * (6 + ((i * 4) % 12))),
      w: 12,
      h: 5,
      isCircle: i % 3 === 1,
      rotateStart: 15,
      rotateEnd: -210 - i * 25,
      delay: 1.08 + i * 0.045,
      duration: 1.65 + (i % 2) * 0.25,
      color: EDGE_PALETTE[idx++ % EDGE_PALETTE.length]
    });
  });

  // Right side -> inward left (2 waves)
  [14, 26, 38, 52, 66, 78, 86].forEach((topPct, i) => {
    items.push({
      id: `R1-${i}`,
      side: 'right',
      offsetPct: topPct,
      dxVw: -(26 + ((i * 7) % 24)),
      dyVh: ((i % 2 === 0 ? -1 : 1) * (8 + ((i * 5) % 14))),
      w: i % 3 === 0 ? 10 : 14,
      h: i % 3 === 0 ? 10 : 6,
      isCircle: i % 4 === 2,
      rotateStart: 30 - i * 16,
      rotateEnd: -260 - i * 30,
      delay: 0.54 + i * 0.04,
      duration: 1.75 + (i % 3) * 0.2,
      color: EDGE_PALETTE[idx++ % EDGE_PALETTE.length]
    });
    items.push({
      id: `R2-${i}`,
      side: 'right',
      offsetPct: (topPct + 5) % 90,
      dxVw: -(20 + ((i * 8) % 22)),
      dyVh: ((i % 2 === 0 ? 1 : -1) * (6 + ((i * 4) % 12))),
      w: 12,
      h: 5,
      isCircle: i % 3 === 0,
      rotateStart: -20,
      rotateEnd: 220 + i * 25,
      delay: 1.1 + i * 0.045,
      duration: 1.65 + (i % 2) * 0.25,
      color: EDGE_PALETTE[idx++ % EDGE_PALETTE.length]
    });
  });

  // Top edge -> inward downward (2 waves)
  [10, 22, 34, 48, 62, 74, 88].forEach((leftPct, i) => {
    items.push({
      id: `T1-${i}`,
      side: 'top',
      offsetPct: leftPct,
      dxVw: ((i % 2 === 0 ? -1 : 1) * (5 + ((i * 3) % 10))),
      dyVh: 28 + ((i * 6) % 22),
      w: 12,
      h: 6,
      isCircle: i % 4 === 1,
      rotateStart: 0,
      rotateEnd: 260 + i * 22,
      delay: 0.56 + i * 0.04,
      duration: 1.8 + (i % 3) * 0.18,
      color: EDGE_PALETTE[idx++ % EDGE_PALETTE.length]
    });
    items.push({
      id: `T2-${i}`,
      side: 'top',
      offsetPct: (leftPct + 7) % 94,
      dxVw: ((i % 2 === 0 ? 1 : -1) * (4 + ((i * 4) % 10))),
      dyVh: 24 + ((i * 5) % 20),
      w: 9,
      h: 9,
      isCircle: i % 2 === 0,
      rotateStart: 40,
      rotateEnd: -200,
      delay: 1.12 + i * 0.045,
      duration: 1.68,
      color: EDGE_PALETTE[idx++ % EDGE_PALETTE.length]
    });
  });

  // Bottom edge -> launching upward (2 waves)
  [12, 24, 38, 52, 66, 78, 90].forEach((leftPct, i) => {
    items.push({
      id: `B1-${i}`,
      side: 'bottom',
      offsetPct: leftPct,
      dxVw: ((i % 2 === 0 ? 1 : -1) * (6 + ((i * 3) % 11))),
      dyVh: -(30 + ((i * 6) % 24)),
      w: 13,
      h: 6,
      isCircle: i % 4 === 3,
      rotateStart: -15,
      rotateEnd: -270 - i * 20,
      delay: 0.53 + i * 0.04,
      duration: 1.82 + (i % 3) * 0.18,
      color: EDGE_PALETTE[idx++ % EDGE_PALETTE.length]
    });
    items.push({
      id: `B2-${i}`,
      side: 'bottom',
      offsetPct: (leftPct + 6) % 92,
      dxVw: ((i % 2 === 0 ? -1 : 1) * (5 + ((i * 4) % 10))),
      dyVh: -(25 + ((i * 5) % 20)),
      w: 10,
      h: 10,
      isCircle: i % 3 === 1,
      rotateStart: 20,
      rotateEnd: 240,
      delay: 1.14 + i * 0.045,
      duration: 1.7,
      color: EDGE_PALETTE[idx++ % EDGE_PALETTE.length]
    });
  });

  // Four corner cannons shooting inward diagonally
  (['tl', 'tr', 'bl', 'br'] as const).forEach((corner, cIdx) => {
    for (let k = 0; k < 4; k++) {
      const signX = corner === 'tl' || corner === 'bl' ? 1 : -1;
      const signY = corner === 'tl' || corner === 'tr' ? 1 : -1;
      items.push({
        id: `C-${corner}-${k}`,
        side: corner,
        offsetPct: 0,
        dxVw: signX * (22 + k * 9),
        dyVh: signY * (20 + ((k + cIdx) % 4) * 8),
        w: k % 2 === 0 ? 15 : 10,
        h: k % 2 === 0 ? 6 : 10,
        isCircle: k % 3 === 0,
        rotateStart: k * 25,
        rotateEnd: signX * (300 + k * 45),
        delay: 0.5 + cIdx * 0.03 + k * 0.05,
        duration: 1.75 + k * 0.14,
        color: EDGE_PALETTE[idx++ % EDGE_PALETTE.length]
      });
    }
  });

  return items;
})();

function getEdgeOriginStyle(piece: SideConfettiPiece): React.CSSProperties {
  switch (piece.side) {
    case 'left':
      return { left: '-14px', top: `${piece.offsetPct}%` };
    case 'right':
      return { right: '-14px', top: `${piece.offsetPct}%` };
    case 'top':
      return { top: '-14px', left: `${piece.offsetPct}%` };
    case 'bottom':
      return { bottom: '-14px', left: `${piece.offsetPct}%` };
    case 'tl':
      return { top: '-10px', left: '-10px' };
    case 'tr':
      return { top: '-10px', right: '-10px' };
    case 'bl':
      return { bottom: '-10px', left: '-10px' };
    case 'br':
      return { bottom: '-10px', right: '-10px' };
  }
}

export const VaromUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const [imgError, setImgError] = useState(false);
  const dim = size === 'lg' ? 'w-22 h-22 sm:w-26 sm:h-26 rounded-[28px]' : 'w-12 h-12 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-[2px] bg-gradient-to-br from-white via-sky-300/75 to-blue-500/65 border border-white/95 shadow-[0_18px_38px_-10px_rgba(14,165,233,0.42),inset_0_1px_0_rgba(255,255,255,0.95)] flex items-center justify-center overflow-hidden shrink-0`}
    >
      {!imgError ? (
        <ProgressiveFolderImage
          src="/a_polished_high_contrast_futuristic_neon_gaming.png"
          alt="Logo"
          priority="high"
          wrapperClassName="w-full h-full rounded-[inherit] overflow-hidden bg-slate-900"
          className="w-full h-full object-cover object-center rounded-[inherit]"
          onAllFailed={() => setImgError(true)}
        />
      ) : (
        <div className="w-full h-full rounded-[inherit] bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center text-white font-black text-lg">
          SA
        </div>
      )}
    </div>
  );
};

export const SudharshanUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => {
  const dim = size === 'lg' ? 'w-20 h-20 sm:w-24 sm:h-24 rounded-[24px]' : 'w-12 h-12 rounded-2xl';
  return (
    <div
      className={`relative ${dim} p-0.5 bg-gradient-to-br from-amber-300 via-amber-500 to-yellow-600 border border-amber-400/60 shadow-[0_12px_28px_-6px_rgba(245,158,11,0.36)] flex items-center justify-center overflow-hidden shrink-0`}
    >
      <div className="w-full h-full rounded-[inherit] bg-[#0E1015] flex items-center justify-center text-amber-400">
        <Crown className={size === 'lg' ? 'w-10 h-10' : 'w-5 h-5'} />
      </div>
    </div>
  );
};

export const OldUiCustomLogo: React.FC<{ size?: 'sm' | 'lg' }> = ({ size = 'lg' }) => (
  <VaromUiCustomLogo size={size} />
);

function useLiveDeviceProfile(): DeviceProfile {
  const [profile, setProfile] = useState<DeviceProfile>(() => getCachedDeviceProfile());

  useEffect(() => {
    const onUpdate = (ev: Event) => {
      const custom = ev as CustomEvent<DeviceProfile>;
      if (custom.detail) {
        setProfile(custom.detail);
      } else {
        setProfile(getCachedDeviceProfile());
      }
    };
    window.addEventListener(DEVICE_PROFILE_EVENT, onUpdate);
    return () => window.removeEventListener(DEVICE_PROFILE_EVENT, onUpdate);
  }, []);

  return profile;
}

interface WelcomeBootOnboardingProps {
  onComplete?: () => void;
}

export const WelcomeBootOnboarding: React.FC<WelcomeBootOnboardingProps> = ({ onComplete }) => {
  const { completeOnboardingChoice } = useStudy();
  const [isApplying, setIsApplying] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleEnterDashboard = useCallback(async () => {
    if (isApplying) return;
    setIsApplying(true);
    setErrorMsg(null);
    try {
      emitCrispBlurTransition('home');
      await completeOnboardingChoice('varom');
      onComplete?.();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Could not open your dashboard. Please try again.';
      setErrorMsg(msg);
      setIsApplying(false);
    }
  }, [completeOnboardingChoice, isApplying, onComplete]);

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 select-none bg-black/50 backdrop-blur-[2px]">
      <motion.div
        initial={{ opacity: 0, scale: 0.86, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.45, ease: SMOOTH_EASE }}
        className="relative z-10 flex flex-col items-center text-center gap-6 max-w-md w-full"
      >
        <h1
          className="text-3xl sm:text-5xl font-black tracking-tight leading-tight text-white drop-shadow-[0_10px_28px_rgba(0,0,0,0.85)]"
        >
          Study is the key of{' '}
          <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-emerald-300 bg-clip-text text-transparent">
            success
          </span>
        </h1>
        <p className="text-sm sm:text-lg font-bold tracking-tight text-white/95 drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]">
          Greetings from <span className="text-sky-300 font-extrabold">Study Alpha Pro</span>
        </p>

        {errorMsg && (
          <div className="w-full rounded-2xl border border-rose-400/50 bg-black/75 px-3.5 py-2.5 flex items-center justify-center gap-2 text-xs font-semibold text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <motion.button
          type="button"
          disabled={isApplying}
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            void handleEnterDashboard();
          }}
          className="no-liquid inline-flex items-center justify-center gap-2 rounded-full h-11 px-7 text-sm font-bold text-white bg-sky-500/90 hover:bg-sky-400 cursor-pointer disabled:opacity-60 shadow-[0_12px_28px_-6px_rgba(14,165,233,0.6)] transition-all"
        >
          {isApplying ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Opening...</span>
            </>
          ) : (
            <>
              <span>Continue</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </>
          )}
        </motion.button>
      </motion.div>
    </div>
  );
};

interface ModeSwitchWelcomeOverlayProps {
  mode: UiExperienceMode | null;
  requireContinue?: boolean;
  onDismiss?: () => void;
}

export const ModeSwitchWelcomeOverlay: React.FC<ModeSwitchWelcomeOverlayProps> = ({
  mode,
  onDismiss
}) => {
  const deviceProfile = useLiveDeviceProfile();

  useEffect(() => {
    if (!mode) return;

    const autoTimer = window.setTimeout(() => {
      onDismiss?.();
    }, 3400);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        onDismiss?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(autoTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [mode, onDismiss]);

  const useOpticalBlur = !deviceProfile.isLowEnd && !deviceProfile.hasReducedMotion;

  const content = (
    <AnimatePresence>
      {mode && (
        <motion.div
          key={`dashboard-celebration-${mode}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.34, ease: SMOOTH_EASE }}
          onClick={() => onDismiss?.()}
          role="dialog"
          aria-modal="true"
          aria-label="Study is the key of success"
          style={{
            width: '100vw',
            height: '100dvh'
          }}
          className="fixed inset-0 z-[2147483647] flex flex-col items-center justify-center p-6 select-none overflow-hidden bg-black/48 cursor-pointer"
        >
          {/* Edge-to-Edge Celebration Streamers & Confetti Firing From ALL Sides of the Screen */}
          {!deviceProfile.hasReducedMotion &&
            ALL_SIDE_CONFETTI.map((piece) => (
              <motion.span
                key={piece.id}
                aria-hidden="true"
                style={{
                  ...getEdgeOriginStyle(piece),
                  width: `${piece.w}px`,
                  height: `${piece.h}px`,
                  backgroundColor: piece.color,
                  borderRadius: piece.isCircle ? '9999px' : '2px',
                  boxShadow: '0 2px 10px rgba(0, 0, 0, 0.28)'
                }}
                initial={{
                  opacity: 0,
                  scale: 0.5,
                  x: 0,
                  y: 0,
                  rotate: piece.rotateStart
                }}
                animate={{
                  opacity: [0, 1, 1, 0],
                  scale: [0.6, 1.15, 1, 0.75],
                  x: `${piece.dxVw}vw`,
                  y: `${piece.dyVh}vh`,
                  rotate: piece.rotateEnd
                }}
                transition={{
                  duration: piece.duration,
                  delay: piece.delay,
                  ease: [0.16, 0.88, 0.32, 1]
                }}
                className="pointer-events-none fixed z-10 will-change-transform"
              />
            ))}

          {/* Floating Pop-Up Text Only — Visible Over Open Dashboard (No Card Box, No Cheers Text) */}
          <div className="relative z-20 flex flex-col items-center text-center max-w-2xl px-4 gap-3 pointer-events-none">
            <motion.h2
              initial={{
                opacity: 0,
                scale: 0.72,
                y: 26,
                ...(useOpticalBlur ? { filter: 'blur(14px)' } : {})
              }}
              animate={{
                opacity: 1,
                scale: [0.72, 1.06, 1],
                y: 0,
                ...(useOpticalBlur ? { filter: 'blur(0px)' } : {})
              }}
              exit={{
                opacity: 0,
                scale: 0.94,
                y: -14,
                ...(useOpticalBlur ? { filter: 'blur(8px)' } : {})
              }}
              transition={{
                delay: 0.12,
                duration: 0.56,
                ease: SMOOTH_EASE
              }}
              className="text-[30px] xs:text-[34px] sm:text-5xl font-black tracking-tight leading-[1.16] text-white drop-shadow-[0_10px_32px_rgba(0,0,0,0.9)]"
            >
              Study is the key of{' '}
              <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-emerald-300 bg-clip-text text-transparent">
                success
              </span>
            </motion.h2>

            <motion.p
              initial={{
                opacity: 0,
                y: 14,
                scale: 0.92,
                ...(useOpticalBlur ? { filter: 'blur(10px)' } : {})
              }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
                ...(useOpticalBlur ? { filter: 'blur(0px)' } : {})
              }}
              exit={{ opacity: 0, y: 6 }}
              transition={{
                delay: 0.42,
                duration: 0.48,
                ease: SMOOTH_EASE
              }}
              className="text-sm xs:text-base sm:text-xl font-bold tracking-tight text-white/95 drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]"
            >
              Greetings from <span className="text-sky-300 font-extrabold">Study Alpha Pro</span>
            </motion.p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};
