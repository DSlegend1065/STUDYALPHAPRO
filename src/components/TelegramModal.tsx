import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, X } from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { useMotionBlur } from '../context/MotionBlurContext';
import { useModalScrollLock } from '../utils/useModalScrollLock';

interface TelegramModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TelegramModal: React.FC<TelegramModalProps> = ({ isOpen, onClose }) => {
  const { uiMode } = useStudy();
  const { isLowEndDevice } = useMotionBlur();

  useModalScrollLock(isOpen);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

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
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 bg-slate-950/48 sapro-telegram-backdrop-blur"
          />

          <motion.div
            initial={
              isLowEndDevice
                ? { opacity: 0, scale: 0.96, y: 12 }
                : { opacity: 0, scale: 0.94, y: 14, filter: 'blur(10px)' }
            }
            animate={
              isLowEndDevice
                ? { opacity: 1, scale: 1, y: 0 }
                : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }
            }
            exit={
              isLowEndDevice
                ? { opacity: 0, scale: 0.97, y: 8 }
                : { opacity: 0, scale: 0.96, y: 8, filter: 'blur(6px)' }
            }
            transition={{ duration: isLowEndDevice ? 0.15 : 0.22, ease: [0.16, 1, 0.3, 1] }}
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
                  src="/telegram-community-banner-v4.jpg"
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

            {/* Title & Description */}
            <div className="pt-5 pb-4 px-2 space-y-2">
              <h3 className="text-[22px] sm:text-[24px] font-extrabold tracking-tight text-[#111827] leading-tight">
                Telegram Community !!
              </h3>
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
                className="no-liquid w-full h-12 flex items-center justify-center gap-1.5 rounded-[14px] bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 active:scale-[0.985] text-white text-[15px] font-extrabold tracking-tight shadow-[0_10px_22px_-8px_rgba(37,99,235,0.55)] transition-all cursor-pointer"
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
