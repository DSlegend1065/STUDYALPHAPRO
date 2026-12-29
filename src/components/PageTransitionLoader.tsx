import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { useMotionBlur } from '../context/MotionBlurContext';
import { ProgressiveFolderImage } from './ProgressiveFolderImage';

export type PageLoaderTone = 'blue' | 'emerald' | 'dark';

interface PageLoadingScreenProps {
  label?: string;
  subtitle?: string;
  tone?: PageLoaderTone;
  variant?: 'overlay' | 'inline' | 'cinema-modal';
  disablePortal?: boolean;
}

const TONE_STYLES: Record<
  PageLoaderTone,
  {
    overlayBg: string;
    inlineBg: string;
    cardBg: string;
    ringTrack: string;
    ringOuter: string;
    ringInner: string;
    barTrack: string;
    barFill: string;
    titleText: string;
    subText: string;
    accentGlow: string;
  }
> = {
  blue: {
    overlayBg: 'bg-[#EAF3FD]',
    inlineBg: 'bg-[#F3F8FE] border border-sky-200/80',
    cardBg: 'bg-white border border-sky-200/90 shadow-[0_22px_50px_-14px_rgba(37,99,235,0.24)]',
    ringTrack: 'border-sky-200/70',
    ringOuter: 'border-t-sky-500 border-r-blue-600',
    ringInner: 'border-b-sky-400',
    barTrack: 'bg-blue-950/10',
    barFill: 'from-sky-400 via-sky-500 to-blue-600',
    titleText: 'text-slate-900',
    subText: 'text-slate-600',
    accentGlow: 'rgba(56, 189, 248, 0.24)'
  },
  emerald: {
    overlayBg: 'bg-[#F4FBF7]',
    inlineBg: 'bg-[#F6FCF8] border border-emerald-200/80',
    cardBg: 'bg-white border border-emerald-200/90 shadow-[0_22px_50px_-14px_rgba(22,163,74,0.22)]',
    ringTrack: 'border-emerald-200/70',
    ringOuter: 'border-t-emerald-500 border-r-green-600',
    ringInner: 'border-b-teal-400',
    barTrack: 'bg-emerald-950/10',
    barFill: 'from-emerald-400 via-green-500 to-teal-600',
    titleText: 'text-slate-900',
    subText: 'text-slate-600',
    accentGlow: 'rgba(34, 197, 94, 0.22)'
  },
  dark: {
    overlayBg: 'bg-[#030712]',
    inlineBg: 'bg-[#0B1222] border border-sky-400/20',
    cardBg: 'bg-[#0B1325] border border-sky-400/30 shadow-[0_24px_60px_-12px_rgba(2,132,199,0.4)]',
    ringTrack: 'border-sky-500/20',
    ringOuter: 'border-t-sky-400 border-r-blue-500',
    ringInner: 'border-b-cyan-300',
    barTrack: 'bg-white/10',
    barFill: 'from-sky-400 via-blue-500 to-indigo-500',
    titleText: 'text-white',
    subText: 'text-slate-300',
    accentGlow: 'rgba(56, 189, 248, 0.26)'
  }
};

export const PageLoadingScreen: React.FC<PageLoadingScreenProps> = ({
  label = 'Loading Page...',
  subtitle = 'Preparing study workspace',
  tone = 'blue',
  variant = 'inline',
  disablePortal = false
}) => {
  const { isLowEndDevice } = useMotionBlur();
  const styles = variant === 'cinema-modal' ? TONE_STYLES.dark : TONE_STYLES[tone];

  const loaderBody = (
    <div className="relative flex flex-col items-center justify-center text-center space-y-5 max-w-xs w-full px-4">
      {!isLowEndDevice && variant !== 'inline' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-12 rounded-full blur-3xl opacity-80"
          style={{
            background: `radial-gradient(closest-side at 50% 50%, ${styles.accentGlow}, transparent 75%)`
          }}
        />
      )}

      {/* Brand Emblem + Dual-Arc Spinner */}
      <div className="relative flex items-center justify-center w-24 h-24">
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-full border-[2.5px] ${styles.ringTrack}`}
        />
        <div
          aria-hidden="true"
          className={`absolute inset-0 rounded-full border-[2.5px] border-transparent ${styles.ringOuter} animate-spin`}
          style={{ animationDuration: '0.85s' }}
        />
        <div
          aria-hidden="true"
          className={`absolute inset-2 rounded-full border-2 border-transparent ${styles.ringInner} animate-squircle-spin-reverse`}
        />
        <div
          className={`relative w-14 h-14 rounded-2xl overflow-hidden p-1 ${styles.cardBg}`}
        >
          <ProgressiveFolderImage
            src="/a_polished_high_contrast_futuristic_neon_gaming.png"
            alt="Study Alpha Pro"
            priority="high"
            wrapperClassName="w-full h-full rounded-xl overflow-hidden"
            className="w-full h-full object-cover rounded-xl"
          />
        </div>
      </div>

      {/* Crisp Title + Subtitle */}
      <div className="relative space-y-1">
        <p className={`text-base sm:text-lg font-bold tracking-tight ${styles.titleText}`}>
          {label}
        </p>
        <p className={`text-xs font-medium ${styles.subText}`}>
          {subtitle}
        </p>
      </div>

      {/* GPU-Composited Sweeping Progress Bar */}
      <div className={`relative w-44 sm:w-52 h-1.5 rounded-full overflow-hidden ${styles.barTrack}`}>
        <div
          className={`sapro-page-loader-bar h-full w-3/4 rounded-full bg-gradient-to-r ${styles.barFill}`}
        />
      </div>
    </div>
  );

  if (variant === 'inline') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label}
        className={`w-full min-h-[65vh] rounded-3xl flex flex-col items-center justify-center py-12 px-4 my-2 ${styles.inlineBg}`}
      >
        {loaderBody}
      </div>
    );
  }

  if (variant === 'cinema-modal') {
    const cinemaNode = (
      <div
        role="status"
        aria-live="polite"
        aria-label={label}
        className="fixed inset-0 z-[2147483646] flex flex-col items-center justify-center px-6 select-none bg-[#070A12]"
      >
        {loaderBody}
      </div>
    );
    return typeof document !== 'undefined' ? createPortal(cinemaNode, document.body) : cinemaNode;
  }

  const overlayNode = (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`fixed inset-0 z-[2147483646] flex flex-col items-center justify-center px-6 select-none ${styles.overlayBg}`}
    >
      {loaderBody}
    </div>
  );

  return !disablePortal && typeof document !== 'undefined'
    ? createPortal(overlayNode, document.body)
    : overlayNode;
};

export const GlobalPageTransitionOverlay: React.FC = () => {
  const { pageTransitionLoading } = useStudy();
  const { isLowEndDevice } = useMotionBlur();

  const overlay = (
    <AnimatePresence>
      {pageTransitionLoading.active && (
        <motion.div
          key="sapro-global-page-loader"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: isLowEndDevice ? 0.08 : 0.14,
            ease: [0.16, 1, 0.3, 1]
          }}
          className="fixed inset-0 z-[2147483646] pointer-events-auto"
        >
          <PageLoadingScreen
            variant="overlay"
            label={pageTransitionLoading.label}
            tone={pageTransitionLoading.tone}
            disablePortal
          />
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay;
};
