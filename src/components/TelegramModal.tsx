import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { useMotionBlur } from '../context/MotionBlurContext';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { fetchApiWithFallback } from '../utils/liveVoiceClient';

interface TelegramModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TelegramModal: React.FC<TelegramModalProps> = ({ isOpen, onClose }) => {
  const { uiMode } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const [liveCountText, setLiveCountText] = useState<string | null>(null);
  const [liveUnit, setLiveUnit] = useState<string>('Subscribers');

  useModalScrollLock(isOpen);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    (async () => {
      try {
        const resp = await fetchApiWithFallback(
          '/api/telegram/live-members',
          { method: 'GET', cache: 'no-store' },
          { perOriginTimeoutMs: 6000 }
        );
        const data = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          subscribersText?: string;
          subscribersCount?: number;
          unitLabel?: string;
        } | null;
        if (active && resp.ok && data?.ok && typeof data.subscribersCount === 'number') {
          setLiveCountText(data.subscribersText || data.subscribersCount.toLocaleString('en-US'));
          if (data.unitLabel) setLiveUnit(data.unitLabel);
        }
      } catch {}
    })();
    return () => {
      active = false;
    };
  }, [isOpen]);

  const telegramGroupUrl = 'https://t.me/+7ZRui0Iw2aRiZDZl';

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="telegram-unified"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          data-modal-root="true"
          data-ui-mode={uiMode}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[2147483647] flex items-center justify-center p-4 sm:p-5 select-none overflow-hidden overscroll-none"
        >
          <div aria-hidden="true" className="fixed inset-0 bg-slate-900/55" />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: isLowEndDevice ? 0.14 : 0.18, ease: [0.16, 1, 0.3, 1] }}
            data-modal-card="true"
            className="relative z-10 my-auto w-full max-w-[390px] max-h-[92dvh] overflow-y-auto overscroll-contain scrollbar-none rounded-[28px] bg-white p-4 sm:p-5 shadow-[0_24px_60px_-14px_rgba(15,23,42,0.34)] text-center text-[#0F172A]"
          >
            {/* Banner + Overlapping Close Button */}
            <div className="relative">
              <a
                href={telegramGroupUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.stopPropagation();
                  window.setTimeout(onClose, 50);
                }}
                aria-label="Join StudyAlpha Pro Telegram Community"
                className="no-liquid block w-full aspect-[16/9] rounded-[18px] overflow-hidden bg-[#0A1014] shadow-[0_10px_24px_-10px_rgba(15,23,42,0.45)] cursor-pointer active:scale-[0.99] transition-transform"
              >
                <img
                  src="/telegram-community-banner-v3.jpg?v=4"
                  alt="Join StudyAlpha Pro Community on Telegram"
                  referrerPolicy="no-referrer"
                  loading="eager"
                  decoding="async"
                  className="w-full h-full object-cover object-center block"
                />
              </a>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="no-liquid absolute -top-2.5 -right-2.5 z-20 w-9 h-9 rounded-full bg-white hover:bg-slate-50 border border-slate-200/80 shadow-[0_4px_14px_rgba(15,23,42,0.18)] flex items-center justify-center text-[#334155] hover:text-[#0F172A] active:scale-95 transition-transform cursor-pointer"
              >
                <X className="w-4 h-4 stroke-[2.2]" />
              </button>
            </div>

            {/* Title & Live Count */}
            <div className="pt-5 pb-4 px-2 space-y-2">
              <h3 className="text-[22px] sm:text-[24px] font-extrabold tracking-tight text-[#111827] leading-tight">
                Telegram Community !!
              </h3>
              {liveCountText && (
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700 tabular-nums">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>
                    {liveCountText} {liveUnit} Live
                  </span>
                </div>
              )}
              <p className="text-[13.5px] sm:text-[14px] font-medium text-[#475569] leading-relaxed">
                Join The Channel For Latest Updates <span aria-hidden="true">👍</span> Don&apos;t miss any Future updates!
              </p>
            </div>

            {/* Primary CTA & Dismiss */}
            <div className="space-y-2.5 px-1 pb-1">
              <a
                href={telegramGroupUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.stopPropagation();
                  window.setTimeout(onClose, 50);
                }}
                className="no-liquid w-full h-12 flex items-center justify-center gap-1.5 rounded-[14px] bg-[#059669] hover:bg-[#047857] active:scale-[0.985] text-white text-[15px] font-extrabold tracking-tight shadow-[0_10px_22px_-8px_rgba(5,150,105,0.6)] transition-all cursor-pointer"
              >
                <span>Join Now!</span>
                <ArrowUpRight className="w-4 h-4 stroke-[2.6]" />
              </a>

              <button
                type="button"
                onClick={onClose}
                className="no-liquid w-full py-2 text-[14px] font-medium text-[#64748B] hover:text-[#0F172A] transition-colors cursor-pointer"
              >
                Maybe Later
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
