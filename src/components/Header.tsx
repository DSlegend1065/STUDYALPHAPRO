import React from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import {
  Volume2,
  VolumeX,
  Shield,
  ArrowLeft,
  GraduationCap,
  Headphones,
  User
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useDeviceProfileIdentity } from '../hooks/useDeviceProfileIdentity';

export type MainNavTab = 'explore' | 'support';

interface HeaderProps {
  activeNavTab: MainNavTab;
  setActiveNavTab: (tab: MainNavTab) => void;
  onOpenAdminPinModal: () => void;
  onOpenProfile?: () => void;
}

const TELEGRAM_GROUP_URL = 'https://t.me/+7ZRui0Iw2aRiZDZl';

const TelegramLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M21.94 4.66c.29-1.22-.46-1.7-1.26-1.4L2.69 10.2c-1.22.48-1.2 1.17-.21 1.48l4.6 1.44 10.67-6.73c.5-.31.96-.14.59.2l-8.65 7.81-.33 4.86c.48 0 .69-.22.96-.48l2.31-2.24 4.8 3.55c.88.49 1.52.24 1.74-.82l2.76-13.61z" />
  </svg>
);

const NAV_ITEMS: Array<{ id: MainNavTab; label: string }> = [
  { id: 'explore', label: 'Batches' },
  { id: 'support', label: 'Support' }
];

interface FloatingNavSegmentProps {
  layoutGroup: string;
  activeNavTab: MainNavTab;
  onSelectTab: (tab: MainNavTab) => void;
  compact?: boolean;
}

const FloatingNavSegment: React.FC<FloatingNavSegmentProps> = ({
  layoutGroup,
  activeNavTab,
  onSelectTab,
  compact = false
}) => (
  <nav
    aria-label="Primary navigation"
    className={`isolate relative grid grid-cols-2 rounded-full bg-sky-100/75 border border-sky-200/80 ${
      compact ? 'p-0.5 w-[120px] min-[390px]:w-[144px] shrink-0' : 'p-1 w-[216px] lg:w-[238px]'
    }`}
  >
    {NAV_ITEMS.map((item) => {
      const isActive = activeNavTab === item.id;
      return (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelectTab(item.id)}
          aria-current={isActive ? 'page' : undefined}
          className={`no-liquid relative z-10 min-w-0 flex items-center justify-center gap-1.5 rounded-full whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
            compact ? 'py-1.5 px-2 text-[11px]' : 'py-1.5 px-3 text-[13px]'
          } ${
            isActive
              ? 'text-white font-bold'
              : 'text-slate-600 hover:text-blue-700 font-semibold'
          }`}
        >
          {isActive && (
            <motion.span
              layoutId={layoutGroup}
              layoutDependency={activeNavTab}
              initial={false}
              transition={{ type: 'spring', stiffness: 480, damping: 34, mass: 0.76 }}
              className="absolute inset-0 rounded-full -z-10 pointer-events-none bg-gradient-to-r from-sky-500 to-blue-600 shadow-[0_6px_16px_-4px_rgba(37,99,235,0.42)]"
            />
          )}
          {item.id === 'explore' ? (
            <GraduationCap className={`${compact ? 'w-3 h-3 hidden xs:block' : 'w-3.5 h-3.5'} shrink-0`} />
          ) : (
            <Headphones className={`${compact ? 'w-3 h-3 hidden xs:block' : 'w-3.5 h-3.5'} shrink-0`} />
          )}
          <span className="truncate">{item.label}</span>
        </button>
      );
    })}
  </nav>
);

export const Header: React.FC<HeaderProps> = ({
  activeNavTab,
  setActiveNavTab,
  onOpenAdminPinModal,
  onOpenProfile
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
  const profileIdentity = useDeviceProfileIdentity();

  const handleOpenProfile = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    if (onOpenProfile) {
      onOpenProfile();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sapro-open-device-profile'));
    }
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) playSound('success', true);
    triggerHaptic('light', hapticsEnabled);
    showToast(next ? 'Sound Effects On' : 'Sound Effects Muted', 'info');
  };

  const handleBackToBatches = () => {
    if (!selectedSubjectId) return;
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    playSound('pop', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  return (
    <header className="sticky top-0 z-50 w-full pointer-events-none bg-transparent pt-[max(0.65rem,env(safe-area-inset-top))] pb-2 px-2.5 sm:px-5 md:px-6 select-none">
      <div className="mx-auto max-w-5xl">
        <div className="pointer-events-auto relative rounded-[24px] md:rounded-full bg-white/86 backdrop-blur-2xl border border-sky-200/80 shadow-[0_14px_34px_-12px_rgba(37,99,235,0.2),0_0_0_1px_rgba(255,255,255,0.85)_inset] px-2.5 sm:px-3.5 md:px-3 py-2 transition-shadow duration-200">
          {/* Desktop Floating Glass Island */}
          <div className="hidden md:flex items-center justify-between gap-4">
            {/* Brand Zone */}
            <div className="flex items-center gap-2.5 shrink-0 pl-1">
              {selectedSubjectId && (
                <button
                  type="button"
                  onClick={handleBackToBatches}
                  title="All Subjects"
                  aria-label="Back to All Subjects"
                  className="no-liquid flex items-center justify-center h-9 w-9 rounded-full bg-sky-50 border border-sky-200 text-blue-600 hover:bg-sky-100 hover:text-blue-700 transition-colors duration-150 cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveNavTab('explore')}
                className="no-liquid flex items-center gap-2.5 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 rounded-full"
              >
                <span className="w-9 h-9 rounded-full overflow-hidden border border-sky-200 bg-white shrink-0 shadow-[0_0_0_2px_rgba(14,165,233,0.16)]">
                  <img
                    src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                    alt="StudyAlpha Pro"
                    className="w-full h-full object-cover"
                  />
                </span>
                <span className="text-[15px] font-extrabold tracking-tight whitespace-nowrap shrink-0 text-slate-900 group-hover:text-blue-700 transition-colors duration-150">
                  StudyAlpha <span className="text-blue-600">Pro</span>
                </span>
              </button>
            </div>

            {/* Center Navigation Switch */}
            <FloatingNavSegment
              layoutGroup="desktop-floating-nav"
              activeNavTab={activeNavTab}
              onSelectTab={setActiveNavTab}
            />

            {/* Right Actions */}
            <div className="flex items-center gap-1.5 shrink-0 pr-0.5">
              <button
                type="button"
                onClick={handleOpenProfile}
                aria-label="Edit your profile DP and nickname"
                title={profileIdentity.customName || profileIdentity.name}
                className="no-liquid inline-flex items-center gap-2 h-9 pl-1 pr-3 rounded-full bg-sky-50/90 hover:bg-sky-100 border border-sky-200/90 text-slate-800 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
              >
                <span className="w-7 h-7 rounded-full overflow-hidden border border-sky-300/80 bg-white flex items-center justify-center shrink-0">
                  {profileIdentity.avatarDataUrl ? (
                    <img
                      src={profileIdentity.avatarDataUrl}
                      alt={profileIdentity.customName || profileIdentity.name}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <User className="w-3.5 h-3.5 text-sky-600" />
                  )}
                </span>
                <span className="max-w-[96px] truncate text-xs font-bold text-slate-800">
                  {profileIdentity.customName || 'Set Profile'}
                </span>
              </button>

              <a
                href={TELEGRAM_GROUP_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => triggerHaptic('light', hapticsEnabled)}
                aria-label="Join Telegram Group"
                title="Join Telegram Group"
                className="no-liquid flex items-center justify-center h-9 w-9 rounded-full bg-sky-50 border border-sky-200/90 text-sky-600 hover:bg-sky-500 hover:border-sky-500 hover:text-white transition-colors duration-150 cursor-pointer"
              >
                <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
              </a>

              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
                title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
                className="no-liquid flex items-center justify-center h-9 w-9 rounded-full bg-slate-50 border border-slate-200/90 text-slate-600 hover:bg-sky-50 hover:border-sky-200 hover:text-blue-700 transition-colors duration-150 cursor-pointer"
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-blue-600" />
                ) : (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light', hapticsEnabled);
                  onOpenAdminPinModal();
                }}
                className={`no-liquid inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                  isAdmin
                    ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-[0_6px_16px_-4px_rgba(37,99,235,0.45)]'
                    : 'bg-sky-50 border border-sky-200 text-blue-700 hover:bg-blue-600 hover:border-blue-600 hover:text-white'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>Admin</span>
              </button>
            </div>
          </div>

          {/* Mobile Floating Glass Island */}
          <div className="flex md:hidden items-center justify-between gap-1.5 min-w-0">
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {selectedSubjectId && (
                <button
                  type="button"
                  onClick={handleBackToBatches}
                  aria-label="Back to All Subjects"
                  title="All Subjects"
                  className="no-liquid flex items-center justify-center h-8 w-8 rounded-full bg-sky-50 border border-sky-200 text-blue-600 shrink-0 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveNavTab('explore')}
                className="no-liquid flex items-center gap-1.5 min-w-0 cursor-pointer text-left"
              >
                <span className="w-7 h-7 min-[390px]:w-8 min-[390px]:h-8 rounded-full overflow-hidden border border-sky-200 bg-white shrink-0 shadow-[0_0_0_1.5px_rgba(14,165,233,0.14)]">
                  <img
                    src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                    alt="StudyAlpha Pro"
                    className="w-full h-full object-cover"
                  />
                </span>
                <span className="text-[12.5px] min-[390px]:text-[14px] font-extrabold tracking-tight truncate text-slate-900">
                  StudyAlpha <span className="text-blue-600">Pro</span>
                </span>
              </button>
            </div>

            <FloatingNavSegment
              layoutGroup="mobile-floating-nav"
              activeNavTab={activeNavTab}
              onSelectTab={setActiveNavTab}
              compact
            />

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleOpenProfile}
                aria-label="Your Profile"
                title={profileIdentity.customName || profileIdentity.name}
                className="no-liquid inline-flex items-center gap-1.5 h-8 pl-0.5 pr-2 rounded-full bg-sky-50/90 hover:bg-sky-100 border border-sky-200 text-slate-800 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <span className="w-6 h-6 rounded-full overflow-hidden border border-sky-300 bg-white flex items-center justify-center shrink-0">
                  {profileIdentity.avatarDataUrl ? (
                    <img
                      src={profileIdentity.avatarDataUrl}
                      alt={profileIdentity.customName || profileIdentity.name}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <User className="w-3 h-3 text-sky-600" />
                  )}
                </span>
                <span className="hidden min-[380px]:inline max-w-[64px] truncate text-[11px] font-bold text-slate-800">
                  {profileIdentity.customName || 'Profile'}
                </span>
              </button>

              <a
                href={TELEGRAM_GROUP_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => triggerHaptic('light', hapticsEnabled)}
                aria-label="Join Telegram Group"
                title="Join Telegram Group"
                className="no-liquid hidden min-[440px]:flex items-center justify-center h-8 w-8 rounded-full bg-sky-50 border border-sky-200 text-sky-600 hover:bg-sky-500 hover:text-white cursor-pointer transition-colors duration-150"
              >
                <TelegramLogoIcon className="w-3.5 h-3.5 -ml-0.5" />
              </a>

              <button
                type="button"
                onClick={toggleSound}
                aria-label={soundEnabled ? 'Mute Sound Effects' : 'Enable Sound Effects'}
                title={soundEnabled ? 'Mute Sounds' : 'Enable Sounds'}
                className="no-liquid hidden sm:flex items-center justify-center h-8 w-8 rounded-full bg-slate-50 border border-slate-200 text-slate-600 cursor-pointer"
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
                className={`no-liquid inline-flex items-center justify-center gap-1 h-8 px-2.5 rounded-full text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 ${
                  isAdmin
                    ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white'
                    : 'bg-sky-50 border border-sky-200 text-blue-700 hover:bg-blue-600 hover:text-white'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden min-[420px]:inline">Admin</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
