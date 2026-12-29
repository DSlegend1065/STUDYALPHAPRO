import React, { useEffect, useState } from 'react';
import { useStudy } from '../context/StudyContext';

interface AmbientSmokeBackgroundProps {
  subjectId?: string | null;
  isNextToppersActive?: boolean;
  isPwActive?: boolean;
}

/**
 * Clean, lightweight ambient background:
 * - Next Toppers Active: Airy botanical greenery environment with gentle swaying falling leaves.
 * - PW Active: Dark electric storm night with rhythmic blue lightning & thunder flashes.
 * - Main Dashboard & Portal: Crisp sky-blue ambient wash.
 */
export const AmbientSmokeBackground: React.FC<AmbientSmokeBackgroundProps> = ({
  isNextToppersActive = false,
  isPwActive = false
}) => {
  const { activePreviewMaterial } = useStudy();
  const [isVideoPlaying, setIsVideoPlaying] = useState(false);
  const isMediaActive = Boolean(activePreviewMaterial) || isVideoPlaying;

  useEffect(() => {
    const onVideoPlaying = (e: Event) => {
      const detail = (e as CustomEvent<{ playing?: boolean }>).detail;
      setIsVideoPlaying(Boolean(detail?.playing));
    };
    window.addEventListener('sapro:video-playing', onVideoPlaying);
    return () => window.removeEventListener('sapro:video-playing', onVideoPlaying);
  }, []);

  if (isNextToppersActive) {
    const FALLING_LEAVES: Array<{
      id: number;
      left: string;
      size: number;
      delay: string;
      duration: string;
      sway: number;
      kind: 'emerald' | 'mint' | 'forest' | 'sage';
      rotateStart: number;
      opacity: number;
      variant: 'a' | 'b';
    }> = [
      { id: 1, left: '4%', size: 11, delay: '-2.0s', duration: '16.5s', sway: 26, kind: 'emerald', rotateStart: -18, opacity: 0.60, variant: 'a' },
      { id: 2, left: '10%', size: 9, delay: '-11.4s', duration: '19.5s', sway: -22, kind: 'mint', rotateStart: 16, opacity: 0.52, variant: 'b' },
      { id: 3, left: '16%', size: 12, delay: '-5.8s', duration: '15.8s', sway: 28, kind: 'forest', rotateStart: -14, opacity: 0.58, variant: 'a' },
      { id: 4, left: '22%', size: 10, delay: '-14.2s', duration: '21.0s', sway: -24, kind: 'sage', rotateStart: 22, opacity: 0.50, variant: 'b' },
      { id: 5, left: '28%', size: 12, delay: '-8.1s', duration: '17.6s', sway: 24, kind: 'emerald', rotateStart: -24, opacity: 0.62, variant: 'a' },
      { id: 6, left: '34%', size: 10, delay: '-1.2s', duration: '20.2s', sway: -26, kind: 'mint', rotateStart: 14, opacity: 0.56, variant: 'b' },
      { id: 7, left: '40%', size: 13, delay: '-12.6s', duration: '16.2s', sway: 30, kind: 'forest', rotateStart: -18, opacity: 0.58, variant: 'a' },
      { id: 8, left: '46%', size: 9, delay: '-6.4s', duration: '18.8s', sway: -20, kind: 'sage', rotateStart: 20, opacity: 0.50, variant: 'b' },
      { id: 9, left: '52%', size: 11, delay: '-15.5s', duration: '17.0s', sway: 26, kind: 'emerald', rotateStart: -20, opacity: 0.62, variant: 'a' },
      { id: 10, left: '58%', size: 10, delay: '-3.9s', duration: '21.6s', sway: -24, kind: 'mint', rotateStart: 16, opacity: 0.54, variant: 'b' },
      { id: 11, left: '64%', size: 12, delay: '-9.7s', duration: '16.8s', sway: 28, kind: 'forest', rotateStart: -16, opacity: 0.60, variant: 'a' },
      { id: 12, left: '70%', size: 9, delay: '-17.1s', duration: '19.8s', sway: -22, kind: 'sage', rotateStart: 24, opacity: 0.52, variant: 'b' },
      { id: 13, left: '76%', size: 12, delay: '-4.8s', duration: '15.6s', sway: 26, kind: 'emerald', rotateStart: -22, opacity: 0.62, variant: 'a' },
      { id: 14, left: '82%', size: 10, delay: '-13.3s', duration: '20.5s', sway: -24, kind: 'mint', rotateStart: 18, opacity: 0.56, variant: 'b' },
      { id: 15, left: '88%', size: 11, delay: '-7.5s', duration: '18.2s', sway: 24, kind: 'forest', rotateStart: -15, opacity: 0.58, variant: 'a' },
      { id: 16, left: '94%', size: 10, delay: '-10.9s', duration: '19.0s', sway: -22, kind: 'sage', rotateStart: 20, opacity: 0.52, variant: 'b' }
    ];

    const renderLeafGlyph = (kind: 'emerald' | 'mint' | 'forest' | 'sage') => {
      if (kind === 'sage') {
        // Slender willow-style green leaf
        return (
          <svg viewBox="0 0 24 24" className="w-full h-full block">
            <path
              d="M12 2.2C8.4 6.2 7.2 11.4 8.6 16.6C9.5 19.6 10.9 21.3 12 22C13.1 21.3 14.5 19.6 15.4 16.6C16.8 11.4 15.6 6.2 12 2.2Z"
              fill="url(#nt-leaf-grad-sage)"
              stroke="rgba(236, 253, 245, 0.52)"
              strokeWidth="0.55"
            />
            <path
              d="M12 3.8C12.1 9.2 12 15 12 20.4"
              stroke="rgba(236, 253, 245, 0.58)"
              strokeWidth="0.85"
              strokeLinecap="round"
            />
          </svg>
        );
      }

      if (kind === 'forest') {
        // Rich curved emerald leaf
        return (
          <svg viewBox="0 0 24 24" className="w-full h-full block">
            <path
              d="M19.8 4.2C12.6 3.9 5.8 7.8 4.1 14.9C3.6 16.9 4 19 5.1 20.2C6.4 21.2 8.4 21.6 10.4 21.1C17.4 19.5 21.3 12.6 19.8 4.2Z"
              fill="url(#nt-leaf-grad-forest)"
              stroke="rgba(236, 253, 245, 0.52)"
              strokeWidth="0.6"
            />
            <path
              d="M5.6 18.4C9.5 14.5 13.7 10.3 18.2 5.8"
              stroke="rgba(236, 253, 245, 0.58)"
              strokeWidth="1"
              strokeLinecap="round"
            />
            <path
              d="M9.6 14.4L8.5 10.8M13.2 10.8L12.2 7.5M12 12L15.4 12.9"
              stroke="rgba(236, 253, 245, 0.36)"
              strokeWidth="0.7"
              strokeLinecap="round"
            />
          </svg>
        );
      }

      const leafGrad = kind === 'mint' ? 'url(#nt-leaf-grad-mint)' : 'url(#nt-leaf-grad-green)';
      return (
        <svg viewBox="0 0 24 24" className="w-full h-full block">
          <path
            d="M20.5 3.5C12.8 3.2 5.2 7.5 3.6 15.1C3.2 17.1 3.7 19.2 4.7 20.6C6.1 21.6 8.2 22 10.2 21.6C17.8 20 22.1 12.4 20.5 3.5Z"
            fill={leafGrad}
            stroke="rgba(236, 253, 245, 0.54)"
            strokeWidth="0.6"
          />
          <path
            d="M5.2 18.8C9.2 14.8 13.8 10.2 18.8 5.2"
            stroke="rgba(236, 253, 245, 0.6)"
            strokeWidth="1.05"
            strokeLinecap="round"
          />
          <path
            d="M9.4 14.6L8.2 10.6M13.2 10.8L12.1 7.2M11.8 12.2L15.6 13.1"
            stroke="rgba(236, 253, 245, 0.36)"
            strokeWidth="0.7"
            strokeLinecap="round"
          />
        </svg>
      );
    };

    return (
      <>
        {/* Shared translucent green botanical leaf gradients (zero layout footprint) */}
        <svg
          aria-hidden="true"
          className="absolute w-0 h-0 pointer-events-none overflow-hidden"
        >
          <defs>
            <linearGradient id="nt-leaf-grad-green" x1="15%" y1="85%" x2="85%" y2="15%">
              <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0.64" />
              <stop offset="52%" stopColor="#4ADE80" stopOpacity="0.78" />
              <stop offset="100%" stopColor="#22C55E" stopOpacity="0.88" />
            </linearGradient>
            <linearGradient id="nt-leaf-grad-mint" x1="15%" y1="85%" x2="85%" y2="15%">
              <stop offset="0%" stopColor="#D1FAE5" stopOpacity="0.64" />
              <stop offset="55%" stopColor="#6EE7B7" stopOpacity="0.76" />
              <stop offset="100%" stopColor="#34D399" stopOpacity="0.86" />
            </linearGradient>
            <linearGradient id="nt-leaf-grad-forest" x1="15%" y1="85%" x2="85%" y2="15%">
              <stop offset="0%" stopColor="#86EFAC" stopOpacity="0.66" />
              <stop offset="52%" stopColor="#34D399" stopOpacity="0.80" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.88" />
            </linearGradient>
            <linearGradient id="nt-leaf-grad-sage" x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stopColor="#BBF7D0" stopOpacity="0.64" />
              <stop offset="55%" stopColor="#4ADE80" stopOpacity="0.76" />
              <stop offset="100%" stopColor="#16A34A" stopOpacity="0.86" />
            </linearGradient>
          </defs>
        </svg>

        <div
          aria-hidden="true"
          data-animations-paused={isMediaActive ? 'true' : 'false'}
          className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none ${
            isMediaActive ? 'gemini-dust-paused' : ''
          }`}
          style={{
            contain: 'strict',
            background:
              'linear-gradient(168deg, #E8F8EE 0%, #F4FBF7 38%, #F8FDFB 64%, #E6F7ED 100%)'
          }}
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(62% 48% at 10% 8%, rgba(74, 222, 128, 0.16) 0%, transparent 64%), radial-gradient(56% 46% at 90% 14%, rgba(110, 231, 183, 0.15) 0%, transparent 64%), radial-gradient(64% 48% at 86% 90%, rgba(52, 211, 153, 0.14) 0%, transparent 66%), radial-gradient(58% 46% at 48% 45%, rgba(255, 255, 255, 0.65) 0%, transparent 72%)'
            }}
          />
          {FALLING_LEAVES.map((leaf) => (
            <span
              key={leaf.id}
              className={`nt-falling-leaf nt-falling-leaf--leaf nt-falling-leaf--${leaf.variant}`}
              style={
                {
                  left: leaf.left,
                  width: `${leaf.size}px`,
                  height: `${leaf.size}px`,
                  animationDuration: leaf.duration,
                  animationDelay: leaf.delay,
                  opacity: leaf.opacity,
                  '--nt-sway': `${leaf.sway}px`,
                  '--nt-rot': `${leaf.rotateStart}deg`
                } as React.CSSProperties
              }
            >
              {renderLeafGlyph(leaf.kind)}
            </span>
          ))}
        </div>
      </>
    );
  }

  if (isPwActive) {
    return (
      <div
        aria-hidden="true"
        data-animations-paused={isMediaActive ? 'true' : 'false'}
        className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none ${
          isMediaActive ? 'gemini-dust-paused' : ''
        }`}
        style={{
          contain: 'strict',
          background:
            'linear-gradient(175deg, #02050E 0%, #040B1A 45%, #071329 78%, #030712 100%)'
        }}
      >
        {/* Drifting dark storm clouds & brooding deep-blue night haze */}
        <div
          className="pw-storm-clouds absolute -inset-12"
          style={{
            background:
              'radial-gradient(55% 42% at 20% 14%, rgba(30, 64, 175, 0.24) 0%, transparent 70%), radial-gradient(50% 40% at 82% 18%, rgba(14, 165, 233, 0.18) 0%, transparent 68%), radial-gradient(62% 48% at 50% 90%, rgba(15, 23, 42, 0.85) 0%, transparent 72%)'
          }}
        />

        {/* Sheet-lightning atmospheric sky flashes synced with strikes */}
        <div
          className="pw-thunder-flash-a absolute inset-0"
          style={{
            background:
              'radial-gradient(58% 46% at 22% 16%, rgba(56, 189, 248, 0.34) 0%, rgba(37, 99, 235, 0.14) 45%, transparent 78%)'
          }}
        />
        <div
          className="pw-thunder-flash-b absolute inset-0"
          style={{
            background:
              'radial-gradient(62% 48% at 78% 14%, rgba(96, 165, 250, 0.36) 0%, rgba(14, 165, 233, 0.15) 44%, transparent 78%)'
          }}
        />

        {/* Left Forked Blue Lightning Bolt */}
        <svg
          viewBox="0 0 220 380"
          className="pw-lightning-bolt-a absolute -top-2 left-[4%] sm:left-[10%] w-40 sm:w-56 h-auto drop-shadow-[0_0_16px_rgba(56,189,248,0.85)]"
          fill="none"
        >
          <path
            d="M126 0 L102 74 L132 82 L84 176 L112 184 L58 295 L80 298 L36 372"
            stroke="#38BDF8"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.45"
          />
          <path
            d="M126 0 L102 74 L132 82 L84 176 L112 184 L58 295 L80 298 L36 372"
            stroke="#E0F2FE"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M104 134 L148 188 L136 196 L166 254"
            stroke="#60A5FA"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
        </svg>

        {/* Right Electric Thunder Strike */}
        <svg
          viewBox="0 0 240 400"
          className="pw-lightning-bolt-b absolute -top-2 right-[3%] sm:right-[10%] w-44 sm:w-64 h-auto drop-shadow-[0_0_18px_rgba(96,165,250,0.9)]"
          fill="none"
        >
          <path
            d="M102 0 L132 68 L96 84 L154 172 L120 184 L176 284 L148 292 L196 384"
            stroke="#2563EB"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.45"
          />
          <path
            d="M102 0 L132 68 L96 84 L154 172 L120 184 L176 284 L148 292 L196 384"
            stroke="#BAE6FD"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M138 148 L92 204 L104 214 L74 268"
            stroke="#38BDF8"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
          />
        </svg>

        {/* Mid-Horizon Distant Forked Blue Bolt */}
        <svg
          viewBox="0 0 180 260"
          className="pw-lightning-bolt-c absolute top-[8%] left-[44%] w-32 sm:w-44 h-auto drop-shadow-[0_0_14px_rgba(56,189,248,0.8)]"
          fill="none"
        >
          <path
            d="M92 0 L74 62 L98 72 L62 152 L84 160 L54 246"
            stroke="#38BDF8"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.42"
          />
          <path
            d="M92 0 L74 62 L98 72 L62 152 L84 160 L54 246"
            stroke="#E0F2FE"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden select-none"
      style={{
        contain: 'strict',
        background:
          'linear-gradient(160deg, #EAF3FD 0%, #F2F7FE 48%, #F7FAFF 100%)'
      }}
    >
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(64% 48% at 14% 10%, rgba(56, 189, 248, 0.14) 0%, transparent 68%), radial-gradient(56% 46% at 88% 16%, rgba(59, 130, 246, 0.10) 0%, transparent 68%), radial-gradient(60% 44% at 78% 90%, rgba(99, 102, 241, 0.08) 0%, transparent 70%)'
        }}
      />
    </div>
  );
};
