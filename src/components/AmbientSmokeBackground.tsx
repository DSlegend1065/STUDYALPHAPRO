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
      flutterDuration: string;
      flutterDelay: string;
      sway: number;
      kind: 'emerald' | 'mint' | 'forest' | 'sage';
      rotateStart: number;
      opacity: number;
      variant: 'a' | 'b' | 'c';
    }> = [
      { id: 1, left: '3%', size: 18, delay: '-2.0s', duration: '15.5s', flutterDuration: '4.1s', flutterDelay: '-0.8s', sway: 46, kind: 'emerald', rotateStart: -22, opacity: 0.50, variant: 'a' },
      { id: 2, left: '9%', size: 15, delay: '-11.4s', duration: '18.5s', flutterDuration: '5.2s', flutterDelay: '-2.3s', sway: -38, kind: 'mint', rotateStart: 18, opacity: 0.44, variant: 'b' },
      { id: 3, left: '16%', size: 21, delay: '-5.8s', duration: '16.2s', flutterDuration: '4.6s', flutterDelay: '-1.5s', sway: 54, kind: 'forest', rotateStart: -14, opacity: 0.48, variant: 'c' },
      { id: 4, left: '23%', size: 16, delay: '-14.2s', duration: '20.2s', flutterDuration: '5.7s', flutterDelay: '-3.1s', sway: -44, kind: 'sage', rotateStart: 28, opacity: 0.42, variant: 'b' },
      { id: 5, left: '30%', size: 20, delay: '-8.1s', duration: '17.0s', flutterDuration: '3.9s', flutterDelay: '-0.4s', sway: 50, kind: 'emerald', rotateStart: -26, opacity: 0.52, variant: 'a' },
      { id: 6, left: '36%', size: 15, delay: '-1.2s', duration: '19.4s', flutterDuration: '4.9s', flutterDelay: '-2.8s', sway: -42, kind: 'mint', rotateStart: 14, opacity: 0.46, variant: 'c' },
      { id: 7, left: '42%', size: 22, delay: '-12.6s', duration: '15.8s', flutterDuration: '4.3s', flutterDelay: '-1.1s', sway: 58, kind: 'forest', rotateStart: -19, opacity: 0.48, variant: 'a' },
      { id: 8, left: '48%', size: 15, delay: '-6.4s', duration: '18.2s', flutterDuration: '5.4s', flutterDelay: '-3.7s', sway: -36, kind: 'sage', rotateStart: 24, opacity: 0.40, variant: 'b' },
      { id: 9, left: '54%', size: 19, delay: '-15.5s', duration: '16.6s', flutterDuration: '4.2s', flutterDelay: '-1.9s', sway: 48, kind: 'emerald', rotateStart: -20, opacity: 0.52, variant: 'c' },
      { id: 10, left: '60%', size: 16, delay: '-3.9s', duration: '21.0s', flutterDuration: '5.8s', flutterDelay: '-0.6s', sway: -46, kind: 'mint', rotateStart: 16, opacity: 0.44, variant: 'b' },
      { id: 11, left: '66%', size: 21, delay: '-9.7s', duration: '16.4s', flutterDuration: '4.5s', flutterDelay: '-2.5s', sway: 52, kind: 'forest', rotateStart: -16, opacity: 0.50, variant: 'a' },
      { id: 12, left: '72%', size: 15, delay: '-17.1s', duration: '19.2s', flutterDuration: '5.1s', flutterDelay: '-1.2s', sway: -40, kind: 'sage', rotateStart: 26, opacity: 0.42, variant: 'c' },
      { id: 13, left: '78%', size: 20, delay: '-4.8s', duration: '15.2s', flutterDuration: '3.8s', flutterDelay: '-2.9s', sway: 54, kind: 'emerald', rotateStart: -24, opacity: 0.52, variant: 'a' },
      { id: 14, left: '84%', size: 16, delay: '-13.3s', duration: '20.0s', flutterDuration: '5.5s', flutterDelay: '-0.9s', sway: -44, kind: 'mint', rotateStart: 20, opacity: 0.46, variant: 'b' },
      { id: 15, left: '90%', size: 18, delay: '-7.5s', duration: '17.6s', flutterDuration: '4.4s', flutterDelay: '-2.1s', sway: 46, kind: 'forest', rotateStart: -15, opacity: 0.48, variant: 'c' },
      { id: 16, left: '95%', size: 16, delay: '-10.9s', duration: '18.8s', flutterDuration: '5.0s', flutterDelay: '-3.4s', sway: -42, kind: 'sage', rotateStart: 22, opacity: 0.44, variant: 'b' }
    ];

    const renderLeafGlyph = (kind: 'emerald' | 'mint' | 'forest' | 'sage') => {
      if (kind === 'sage') {
        // Slender translucent willow leaf with delicate petiole & veins
        return (
          <svg viewBox="0 0 24 24" className="w-full h-full block">
            <path
              d="M12 1.8C8.1 6.4 6.9 11.7 8.5 16.9C9.4 19.6 10.8 21.1 12 21.8C13.2 21.1 14.6 19.6 15.5 16.9C17.1 11.7 15.9 6.4 12 1.8Z"
              fill="url(#nt-leaf-grad-sage)"
              stroke="rgba(255, 255, 255, 0.58)"
              strokeWidth="0.55"
            />
            <path
              d="M12 3.4C12.1 9.5 12 15.8 12 22.8"
              stroke="rgba(240, 253, 244, 0.68)"
              strokeWidth="0.75"
              strokeLinecap="round"
            />
            <path
              d="M12 8.2L9.6 6.4M12 12L9.3 10.1M12 15.6L9.8 14M12 9.8L14.4 8M12 13.8L14.5 11.8"
              stroke="rgba(240, 253, 244, 0.42)"
              strokeWidth="0.5"
              strokeLinecap="round"
            />
          </svg>
        );
      }

      if (kind === 'forest') {
        // Sheer botanical birch/ficus leaf with fine translucent venation
        return (
          <svg viewBox="0 0 24 24" className="w-full h-full block">
            <path
              d="M20.2 3.8C12.5 3.4 5.4 7.7 3.8 14.9C3.3 17 3.8 19 4.9 20.3C6.2 21.4 8.3 21.8 10.4 21.2C17.5 19.5 21.7 12.4 20.2 3.8Z"
              fill="url(#nt-leaf-grad-forest)"
              stroke="rgba(255, 255, 255, 0.56)"
              strokeWidth="0.55"
            />
            <path
              d="M3.8 20.2C8.4 15.6 13.5 10.6 18.6 5.4"
              stroke="rgba(240, 253, 244, 0.72)"
              strokeWidth="0.85"
              strokeLinecap="round"
            />
            <path
              d="M9.4 14.6L8.1 10.6M13.1 10.9L11.9 7.2M11.6 12.4L15.5 13.2M8.3 15.7L12.1 16.5"
              stroke="rgba(240, 253, 244, 0.42)"
              strokeWidth="0.55"
              strokeLinecap="round"
            />
          </svg>
        );
      }

      const leafGrad = kind === 'mint' ? 'url(#nt-leaf-grad-mint)' : 'url(#nt-leaf-grad-green)';
      return (
        <svg viewBox="0 0 24 24" className="w-full h-full block">
          <path
            d="M20.6 3.3C12.6 3 4.9 7.6 3.4 15.2C3 17.2 3.5 19.2 4.6 20.5C6 21.6 8.1 22 10.2 21.5C17.9 19.8 22.3 12.2 20.6 3.3Z"
            fill={leafGrad}
            stroke="rgba(255, 255, 255, 0.6)"
            strokeWidth="0.55"
          />
          <path
            d="M3.5 20.4C8.4 15.7 13.6 10.5 19 5.1"
            stroke="rgba(240, 253, 244, 0.74)"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          <path
            d="M9.2 14.8L8 10.5M13.2 10.9L12.1 7.1M11.6 12.4L15.8 13.4M8.1 15.9L12.2 16.8"
            stroke="rgba(240, 253, 244, 0.44)"
            strokeWidth="0.55"
            strokeLinecap="round"
          />
        </svg>
      );
    };

    return (
      <>
        {/* Shared sheer translucent green botanical leaf gradients (zero layout footprint) */}
        <svg
          aria-hidden="true"
          className="absolute w-0 h-0 pointer-events-none overflow-hidden"
        >
          <defs>
            <linearGradient id="nt-leaf-grad-green" x1="12%" y1="88%" x2="88%" y2="12%">
              <stop offset="0%" stopColor="#DCFCE7" stopOpacity="0.28" />
              <stop offset="50%" stopColor="#4ADE80" stopOpacity="0.46" />
              <stop offset="100%" stopColor="#16A34A" stopOpacity="0.60" />
            </linearGradient>
            <linearGradient id="nt-leaf-grad-mint" x1="12%" y1="88%" x2="88%" y2="12%">
              <stop offset="0%" stopColor="#ECFDF5" stopOpacity="0.26" />
              <stop offset="55%" stopColor="#6EE7B7" stopOpacity="0.44" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.58" />
            </linearGradient>
            <linearGradient id="nt-leaf-grad-forest" x1="12%" y1="88%" x2="88%" y2="12%">
              <stop offset="0%" stopColor="#BBF7D0" stopOpacity="0.30" />
              <stop offset="52%" stopColor="#34D399" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0.62" />
            </linearGradient>
            <linearGradient id="nt-leaf-grad-sage" x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stopColor="#DCFCE7" stopOpacity="0.26" />
              <stop offset="55%" stopColor="#4ADE80" stopOpacity="0.44" />
              <stop offset="100%" stopColor="#15803D" stopOpacity="0.58" />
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
              <span
                className="nt-falling-leaf-twist block w-full h-full"
                style={{
                  animationDuration: leaf.flutterDuration,
                  animationDelay: leaf.flutterDelay
                }}
              >
                {renderLeafGlyph(leaf.kind)}
              </span>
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
