import React from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { emitCrispBlurTransition } from '../context/MotionBlurContext';
import {
  Volume2,
  VolumeX,
  Shield,
  ArrowLeft,
  GraduationCap,
  Headphones
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { YUKI_DP_URL } from './YukiLiveAvatar';

export type MainNavTab = 'explore' | 'support' | 'ai_chat';

interface HeaderProps {
  activeNavTab: MainNavTab;
  setActiveNavTab: (tab: MainNavTab) => void;
  onOpenAdminPinModal: () => void;
}

const TELEGRAM_GROUP_URL = 'https://t.me/+7ZRui0Iw2aRiZDZl';

const TelegramLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M21.94 4.66c.29-1.22-.46-1.7-1.26-1.4L2.69 10.2c-1.22.48-1.2 1.17-.21 1.48l4.6 1.44 10.67-6.73c.5-.31.96-.14.59.2l-8.65 7.81-.33 4.86c.48 0 .69-.22.96-.48l2.31-2.24 4.8 3.55c.88.49 1.52.24 1.74-.82l2.76-13.61z" />
  </svg>
);

const NAV_ITEMS: Array<{
  id: MainNavTab;
  label: string;
  pillBg: string;
  pillShadow: string;
  iconColor: string;
}> = [
  {
    id: 'explore',
    label: 'Batches',
    pillBg: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
    pillShadow: '0 6px 16px rgba(37, 99, 235, 0.28)',
    iconColor: 'text-sky-600'
  },
  {
    id: 'support',
    label: 'Support',
    pillBg: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
    pillShadow: '0 6px 16px rgba(29, 78, 216, 0.28)',
    iconColor: 'text-blue-600'
  },
  {
    id: 'ai_chat',
    label: 'Ruuhhhhiiii',
    pillBg: 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)',
    pillShadow: '0 6px 16px rgba(2, 132, 199, 0.28)',
    iconColor: 'text-sky-600'
  }
];

interface NavDropletPillProps {
  layoutGroup: string;
  compact?: boolean;
  activeNavTab: MainNavTab;
  onSelectTab: (tab: MainNavTab) => void;
}

const NavDropletPill: React.FC<NavDropletPillProps> = ({
  layoutGroup,
  compact = false,
  activeNavTab,
  onSelectTab
}) => (
  <nav
    aria-label="Primary navigation"
    className={`isolate relative grid grid-cols-3 p-1 rounded-full select-none bg-slate-100/90 border border-slate-200/80 shadow-inner ${
      compact ? 'w-full max-w-[380px] mx-auto' : 'w-[288px] lg:w-[324px]'
    }`}
  >
    {NAV_ITEMS.map((item) => {
      const isActive = activeNavTab === item.id;
      const iconCls = `w-3.5 h-3.5 shrink-0 transition-colors duration-150 ${
        isActive ? 'text-white' : item.iconColor
      }`;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelectTab(item.id)}
          className={`nav-segment-btn relative z-10 min-w-0 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-full text-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
            isActive
              ? 'text-white font-bold'
              : 'text-slate-600 hover:text-slate-900 font-semibold'
          }`}
        >
          {isActive && (
            <motion.span
              layoutId={layoutGroup}
              layoutDependency={activeNavTab}
              initial={false}
              transition={{ type: 'spring', stiffness: 460, damping: 34, mass: 0.78 }}
              style={{
                background: item.pillBg,
                boxShadow: item.pillShadow
              }}
              className="absolute inset-0 rounded-full -z-10 pointer-events-none"
            />
          )}
          {item.id === 'explore' ? (
            <GraduationCap className={iconCls} />
          ) : item.id === 'support' ? (
            <Headphones className={iconCls} />
          ) : (
            <img
              src={YUKI_DP_URL}
              alt=""
              aria-hidden="true"
              draggable={false}
              className={`w-4 h-4 rounded-full object-cover object-[50%_24%] shrink-0 ring-1 ${
                isActive ? 'ring-white/80' : 'ring-sky-300/80'
              }`}
            />
          )}
          <span className="text-[11px] sm:text-xs truncate">{item.label}</span>
        </button>
      );
    })}
  </nav>
);

export const Header: React.FC<HeaderProps> = ({
  activeNavTab,
  setActiveNavTab,
  onOpenAdminPinModal
}) => {
  const {
    selectedSubjectId,
    setSelectedSubjectId,
    setSelectedSubFolderId,
    isAdmin,
    soundEnabled,
    setSoundEnabled,
    hapticsEnabled,
    showToast
  } = useStudy();

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) playSound('success', true);
    triggerHaptic('light', hapticsEnabled);
    showToast(next ? 'Sound Effects On' : 'Sound Effects Muted', 'info');
  };

  const handleBackToBatches = () => {
    if (selectedSubjectId) {
      emitCrispBlurTransition('crisp');
    }
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleSelectNavTab = (tab: MainNavTab) => {
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    setActiveNavTab(tab);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  return (
    <header className="sticky top-0 z-50 w-full pointer-events-none bg-transparent pt-[max(0.65rem,env(safe-area-inset-top))] pb-2 px-3 sm:px-6 select-none">
      <div className="mx-auto max-w-5xl">
        <div className="pointer-events-auto bg-white/85 backdrop-blur-xl border border-slate-200/85 shadow-[0_10px_30px_-14px_rgba(15,23,42,0.14)] rounded-[24px] md:rounded-full px-3 sm:px-4 py-2 transition-shadow duration-200">
          {/* Desktop Single-Row Floating Bar */}
          <div className="hidden md:flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 shrink-0 pl-1">
              {selectedSubjectId && (
                <button
                  type="button"
                  onClick={handleBackToBatches}
                  className="no-liquid flex items-center justify-center h-9 w-9 rounded-full border bg-sky-50 border-sky-200 text-blue-600 hover:bg-sky-100 transition-colors cursor-pointer"
                  title="All Subjects"
                  aria-label="Back to All Subjects"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  handleBackToBatches();
                  setActiveNavTab('explore');
                }}
                className="text-[14px] lg:text-[15px] font-extrabold tracking-tight whitespace-nowrap shrink-0 cursor-pointer text-slate-900 hover:opacity-85 transition-opacity"
              >
                <span>Study Alpha</span>{' '}
                <span className="text-blue-600">Pro</span>
              </button>
            </div>

            <NavDropletPill
              layoutGroup="desktop-island-droplet"
              activeNavTab={activeNavTab}
              onSelectTab={handleSelectNavTab}
            />

            <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
              <a
                href={TELEGRAM_GROUP_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                }}
                aria-label="Join Telegram Group"
                title="Join Telegram Group"
                className="no-liquid flex items-center justify-center h-9 w-9 rounded-full border bg-sky-50 border-sky-200 text-sky-600 hover:bg-sky-500 hover:text-white transition-colors cursor-pointer"
              >
                <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
              </a>

              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
                className="no-liquid flex items-center justify-center h-9 w-9 rounded-full border bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                  onOpenAdminPinModal();
                }}
                className={`no-liquid flex items-center gap-1.5 h-9 rounded-full border px-3.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isAdmin
                    ? 'border-blue-500/40 bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-sm'
                    : 'border-sky-200 bg-sky-50 hover:bg-sky-100 text-blue-700'
                }`}
              >
                <Shield
                  className={`w-3.5 h-3.5 ${
                    isAdmin ? 'text-white' : 'text-blue-600'
                  }`}
                />
                <span>Admin</span>
              </button>
            </div>
          </div>

          {/* Mobile Compact Floating Navigation Capsule */}
          <div className="flex md:hidden flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 min-w-0 px-0.5">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                {selectedSubjectId && (
                  <button
                    type="button"
                    onClick={handleBackToBatches}
                    aria-label="Back to All Subjects"
                    className="no-liquid flex items-center justify-center h-8 w-8 rounded-full border border-sky-200 bg-sky-50 text-blue-600 shrink-0 cursor-pointer"
                    title="All Subjects"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleBackToBatches();
                    setActiveNavTab('explore');
                  }}
                  className="text-[13px] xs:text-[14px] font-extrabold tracking-tight truncate cursor-pointer text-left text-slate-900"
                >
                  <span>Study Alpha</span>{' '}
                  <span className="text-blue-600">Pro</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <a
                  href={TELEGRAM_GROUP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                  }}
                  aria-label="Join Telegram Group"
                  title="Join Telegram Group"
                  className="no-liquid flex items-center justify-center h-8 w-8 rounded-full border border-sky-200 bg-sky-50 text-sky-600 hover:bg-sky-500 hover:text-white cursor-pointer"
                >
                  <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
                </a>

                <button
                  type="button"
                  onClick={toggleSound}
                  aria-label={soundEnabled ? 'Mute Sound Effects' : 'Enable Sound Effects'}
                  className="no-liquid hidden min-[360px]:flex items-center justify-center h-8 w-8 rounded-full border border-slate-200 bg-slate-50 text-slate-600 cursor-pointer"
                  title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-blue-600" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light', hapticsEnabled);
                    onOpenAdminPinModal();
                  }}
                  aria-label="Admin Portal"
                  className={`no-liquid flex items-center justify-center gap-1 h-8 px-2.5 rounded-full border text-xs font-bold whitespace-nowrap cursor-pointer ${
                    isAdmin
                      ? 'border-blue-500/40 bg-gradient-to-r from-sky-500 to-blue-600 text-white'
                      : 'border-sky-200 bg-sky-50 text-blue-700'
                  }`}
                >
                  <Shield
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isAdmin ? 'text-white' : 'text-blue-600'
                    }`}
                  />
                  <span className="hidden min-[340px]:inline">Admin</span>
                </button>
              </div>
            </div>

            <NavDropletPill
              layoutGroup="mobile-island-droplet"
              compact
              activeNavTab={activeNavTab}
              onSelectTab={handleSelectNavTab}
            />
          </div>
        </div>
      </div>
    </header>
  );
};
