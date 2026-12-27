import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { triggerHaptic } from '../utils/soundAndHaptics';
import { emitCrispBlurTransition, useMotionBlur } from '../context/MotionBlurContext';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';

interface AppLoadingScreenProps {
  onComplete: () => void;
  onSkip: () => void;
  isReady?: boolean;
}

const SMOOTH_EASE = [0.16, 1, 0.3, 1] as const;

export const AppLoadingScreen: React.FC<AppLoadingScreenProps> = ({
  onComplete,
  onSkip,
  isReady = true
}) => {
  const { isLowEndDevice } = useMotionBlur();
  const [bootPhase, setBootPhase] = useState<'dp' | 'title' | 'ready'>('dp');
  const [isDismissing, setIsDismissing] = useState(false);
  const completedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onSkipRef = useRef(onSkip);
  onSkipRef.current = onSkip;

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });

    const titleTimer = window.setTimeout(() => {
      setBootPhase((prev) => (prev === 'dp' ? 'title' : prev));
    }, 680);

    const readyTimer = window.setTimeout(() => {
      setBootPhase('ready');
    }, 1750);

    return () => {
      window.clearTimeout(titleTimer);
      window.clearTimeout(readyTimer);
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, []);

  const workspaceReady = bootPhase === 'ready' && isReady;

  const handleContinue = () => {
    if (!workspaceReady || isDismissing || completedRef.current) return;
    try {
      triggerHaptic('medium', true);
    } catch {}
    setIsDismissing(true);
    emitCrispBlurTransition('home');
    if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
    exitTimerRef.current = window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    }, isLowEndDevice ? 180 : 280);
  };

  const splashContent = (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: isDismissing ? 0 : 1 }}
      transition={{ duration: isLowEndDevice ? 0.18 : 0.28, ease: SMOOTH_EASE }}
      style={{ pointerEvents: isDismissing ? 'none' : 'auto' }}
      className="sapro-intro-backdrop fixed inset-0 z-[2147483646] flex flex-col items-center justify-between px-6 py-8 sm:py-12 select-none overflow-hidden bg-gradient-to-br from-[#DCEBFF] via-[#EAF3FD] to-[#E2F0FE] text-slate-900"
    >
      {/* Soft Blue Ambient Wash */}
      {!isLowEndDevice && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
          <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[64vmax] h-[64vmax] rounded-full blur-[96px] opacity-80"
            style={{
              background:
                'radial-gradient(closest-side at 50% 50%, rgba(56, 189, 248, 0.34) 0%, rgba(59, 130, 246, 0.16) 54%, rgba(234, 243, 253, 0) 100%)'
            }}
          />
        </div>
      )}

      {/* TOP MIDDLE — Green Outline Shield with Tick + Workspace Ready */}
      <div className="relative z-10 w-full flex items-center justify-center pt-2">
        <motion.div
          initial={{
            opacity: 0,
            y: -10,
            scale: 0.92,
            ...(isLowEndDevice ? {} : { filter: 'blur(8px)' })
          }}
          animate={{
            opacity: workspaceReady ? 1 : 0.65,
            y: 0,
            scale: workspaceReady ? 1 : 0.96,
            ...(isLowEndDevice ? {} : { filter: 'blur(0px)' })
          }}
          transition={{ duration: 0.55, ease: SMOOTH_EASE }}
          className={`inline-flex items-center gap-2.5 px-4 py-2 rounded-2xl border transition-colors duration-300 shadow-[0_10px_28px_-12px_rgba(16,185,129,0.35)] ${
            workspaceReady
              ? 'bg-white/95 border-emerald-500/55 text-emerald-700'
              : 'bg-white/75 border-sky-200/80 text-slate-600'
          }`}
        >
          {/* Green Outline Shield SVG with Animated Tick inside */}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={`w-5 h-5 shrink-0 ${workspaceReady ? 'text-emerald-600' : 'text-sky-500'}`}
            aria-hidden="true"
          >
            <path
              d="M12 2.75L4.5 5.95V11.6C4.5 16.35 7.68 20.62 12 21.75C16.32 20.62 19.5 16.35 19.5 11.6V5.95L12 2.75Z"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {workspaceReady && (
              <motion.path
                d="M8.75 12.25L10.95 14.45L15.5 9.85"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.42, ease: SMOOTH_EASE }}
              />
            )}
          </svg>
          <span className="text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap">
            {workspaceReady ? 'Workspace Ready' : 'Preparing Workspace...'}
          </span>
        </motion.div>
      </div>

      {/* CENTER — Blur-to-Crisp DP First, Then Under It "Study Alpha Pro" */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center space-y-5 max-w-sm w-full my-auto">
        <motion.div
          initial={{
            opacity: 0,
            scale: 0.82,
            ...(isLowEndDevice ? {} : { filter: 'blur(24px)' })
          }}
          animate={{
            opacity: 1,
            scale: 1,
            ...(isLowEndDevice ? {} : { filter: 'blur(0px)' })
          }}
          transition={{ duration: isLowEndDevice ? 0.5 : 0.95, ease: SMOOTH_EASE }}
          className="relative"
        >
          {!isLowEndDevice && (
            <div className="absolute -inset-4 rounded-[34px] blur-2xl pointer-events-none bg-sky-400/28" />
          )}
          <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-[28px] overflow-hidden p-1.5 bg-white border border-sky-200/90 shadow-[0_22px_50px_-10px_rgba(37,99,235,0.3)]">
            <ProgressiveFolderImage
              src="/a_polished_high_contrast_futuristic_neon_gaming.png"
              alt="Study Alpha Pro"
              priority="high"
              wrapperClassName="w-full h-full rounded-[22px] overflow-hidden"
              className="w-full h-full object-cover rounded-[22px]"
            />
          </div>
        </motion.div>

        {/* Appears Underneath After DP Reveals */}
        <motion.div
          initial={{
            opacity: 0,
            y: 16,
            ...(isLowEndDevice ? {} : { filter: 'blur(12px)' })
          }}
          animate={{
            opacity: bootPhase === 'dp' ? 0 : 1,
            y: bootPhase === 'dp' ? 16 : 0,
            ...(isLowEndDevice ? {} : { filter: bootPhase === 'dp' ? 'blur(12px)' : 'blur(0px)' })
          }}
          transition={{ duration: isLowEndDevice ? 0.35 : 0.65, ease: SMOOTH_EASE }}
          className="space-y-1.5"
        >
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            Study Alpha <span className="text-blue-600">Pro</span>
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-slate-500 tracking-wide">
            Complete Learning Environment
          </p>
        </motion.div>

        {/* Boot Progress Bar */}
        <div className="w-48 sm:w-56 h-1.5 rounded-full overflow-hidden bg-slate-900/10">
          <motion.div
            initial={{ x: '-100%' }}
            animate={{ x: '0%' }}
            transition={{ duration: 1.65, ease: SMOOTH_EASE }}
            className="h-full w-full rounded-full bg-gradient-to-r from-sky-500 via-blue-600 to-emerald-500"
          />
        </div>
      </div>

      {/* BOTTOM MIDDLE — Full Bar Button "Let's Continue" */}
      <div className="relative z-10 w-full max-w-sm pb-2">
        <motion.button
          type="button"
          disabled={!workspaceReady || isDismissing}
          onClick={handleContinue}
          initial={{ opacity: 0, y: 18 }}
          animate={{
            opacity: workspaceReady ? 1 : 0.45,
            y: workspaceReady ? 0 : 8
          }}
          transition={{ duration: 0.45, ease: SMOOTH_EASE }}
          whileTap={workspaceReady ? { scale: 0.98 } : undefined}
          className={`no-liquid w-full h-13 px-6 rounded-2xl text-sm sm:text-base font-extrabold flex items-center justify-center gap-2.5 transition-all whitespace-nowrap ${
            workspaceReady
              ? 'bg-gradient-to-r from-sky-500 via-blue-600 to-blue-700 hover:brightness-105 text-white cursor-pointer shadow-[0_16px_34px_-10px_rgba(37,99,235,0.52),inset_0_1px_0_rgba(255,255,255,0.38)]'
              : 'bg-white/80 border border-sky-200 text-slate-400 cursor-wait'
          }`}
        >
          <span>{workspaceReady ? "Let's Continue" : 'Loading Study Alpha Pro...'}</span>
          {workspaceReady && <ArrowRight className="w-4 h-4 shrink-0" />}
        </motion.button>
      </div>
    </motion.div>
  );

  return typeof document !== 'undefined' ? createPortal(splashContent, document.body) : splashContent;
};
