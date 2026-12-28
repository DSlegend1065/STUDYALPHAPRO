import React, { useEffect, useState } from 'react';
import { useStudy } from '../context/StudyContext';

interface AmbientSmokeBackgroundProps {
  subjectId?: string | null;
  isNextToppersActive?: boolean;
  isPwActive?: boolean;
}

/**
 * Clean, lightweight ambient background:
 * - Next Toppers Active: Crisp mint-emerald canvas with abundant gentle falling leaves & petals.
 * - PW Active: Dark electric storm night with rhythmic blue lightning & thunder flashes.
 * - Main Dashboard & Portal: Calm light slate-mint ambient wash.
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
    }> = [
      { id: 1, left: '2%', size: 15, delay: '-1.2s', duration: '9.5s', sway: 20, kind: 'emerald', rotateStart: 25, opacity: 0.62 },
      { id: 2, left: '5%', size: 14, delay: '-7.4s', duration: '11.5s', sway: -18, kind: 'mint', rotateStart: 110, opacity: 0.56 },
      { id: 3, left: '8%', size: 16, delay: '-3.8s', duration: '9s', sway: 22, kind: 'forest', rotateStart: 45, opacity: 0.60 },
      { id: 4, left: '11%', size: 14, delay: '-9.6s', duration: '12s', sway: -20, kind: 'sage', rotateStart: 195, opacity: 0.54 },
      { id: 5, left: '14%', size: 15, delay: '-5.1s', duration: '10.2s', sway: 18, kind: 'emerald', rotateStart: 130, opacity: 0.58 },
      { id: 6, left: '17%', size: 17, delay: '-11.2s', duration: '12.8s', sway: -22, kind: 'mint', rotateStart: 75, opacity: 0.62 },
      { id: 7, left: '20%', size: 14, delay: '-2.3s', duration: '9.2s', sway: 19, kind: 'forest', rotateStart: 240, opacity: 0.58 },
      { id: 8, left: '23%', size: 13, delay: '-8.4s', duration: '11s', sway: -16, kind: 'sage', rotateStart: 35, opacity: 0.52 },
      { id: 9, left: '26%', size: 16, delay: '-4.9s', duration: '10s', sway: 21, kind: 'emerald', rotateStart: 65, opacity: 0.62 },
      { id: 10, left: '29%', size: 15, delay: '-10.5s', duration: '13s', sway: -21, kind: 'mint', rotateStart: 155, opacity: 0.60 },
      { id: 11, left: '32%', size: 14, delay: '-1.8s', duration: '8.8s', sway: 18, kind: 'sage', rotateStart: 285, opacity: 0.54 },
      { id: 12, left: '35%', size: 16, delay: '-6.7s', duration: '11.4s', sway: -20, kind: 'forest', rotateStart: 195, opacity: 0.58 },
      { id: 13, left: '38%', size: 15, delay: '-3.1s', duration: '10.5s', sway: 20, kind: 'emerald', rotateStart: 85, opacity: 0.60 },
      { id: 14, left: '41%', size: 14, delay: '-9.1s', duration: '12.2s', sway: -18, kind: 'mint', rotateStart: 315, opacity: 0.56 },
      { id: 15, left: '44%', size: 17, delay: '-5.8s', duration: '9.6s', sway: 22, kind: 'emerald', rotateStart: 105, opacity: 0.62 },
      { id: 16, left: '47%', size: 14, delay: '-11.8s', duration: '13.2s', sway: -19, kind: 'sage', rotateStart: 145, opacity: 0.52 },
      { id: 17, left: '50%', size: 15, delay: '-2.9s', duration: '9.8s', sway: 18, kind: 'forest', rotateStart: 50, opacity: 0.58 },
      { id: 18, left: '53%', size: 15, delay: '-7.9s', duration: '11.2s', sway: -21, kind: 'mint', rotateStart: 215, opacity: 0.58 },
      { id: 19, left: '56%', size: 14, delay: '-0.8s', duration: '8.6s', sway: 16, kind: 'emerald', rotateStart: 225, opacity: 0.54 },
      { id: 20, left: '59%', size: 16, delay: '-8.9s', duration: '12.4s', sway: -20, kind: 'sage', rotateStart: 95, opacity: 0.62 },
      { id: 21, left: '62%', size: 15, delay: '-3.5s', duration: '10.1s', sway: 20, kind: 'mint', rotateStart: 40, opacity: 0.58 },
      { id: 22, left: '65%', size: 14, delay: '-6.2s', duration: '11.6s', sway: -19, kind: 'forest', rotateStart: 180, opacity: 0.56 },
      { id: 23, left: '68%', size: 16, delay: '-10.1s', duration: '10.8s', sway: 18, kind: 'emerald', rotateStart: 270, opacity: 0.58 },
      { id: 24, left: '71%', size: 14, delay: '-4.2s', duration: '12.6s', sway: -17, kind: 'sage', rotateStart: 170, opacity: 0.54 },
      { id: 25, left: '74%', size: 15, delay: '-9.4s', duration: '9.3s', sway: 19, kind: 'mint', rotateStart: 15, opacity: 0.60 },
      { id: 26, left: '77%', size: 14, delay: '-1.5s', duration: '10.4s', sway: -16, kind: 'emerald', rotateStart: 300, opacity: 0.56 },
      { id: 27, left: '80%', size: 16, delay: '-7.1s', duration: '9.7s', sway: 20, kind: 'forest', rotateStart: 120, opacity: 0.60 },
      { id: 28, left: '83%', size: 15, delay: '-11.4s', duration: '11.8s', sway: -18, kind: 'mint', rotateStart: 255, opacity: 0.60 },
      { id: 29, left: '86%', size: 14, delay: '-3.6s', duration: '9.1s', sway: 17, kind: 'sage', rotateStart: 60, opacity: 0.54 },
      { id: 30, left: '89%', size: 15, delay: '-8.2s', duration: '10.9s', sway: -19, kind: 'emerald', rotateStart: 200, opacity: 0.58 },
      { id: 31, left: '92%', size: 16, delay: '-5.4s', duration: '10.3s', sway: 18, kind: 'forest', rotateStart: 15, opacity: 0.58 },
      { id: 32, left: '95%', size: 14, delay: '-12.1s', duration: '12.5s', sway: -16, kind: 'mint', rotateStart: 140, opacity: 0.56 },
      { id: 33, left: '13%', size: 13, delay: '-0.5s', duration: '8.9s', sway: 16, kind: 'emerald', rotateStart: 290, opacity: 0.56 },
      { id: 34, left: '36%', size: 13, delay: '-4.4s', duration: '9.4s', sway: -16, kind: 'sage', rotateStart: 80, opacity: 0.52 },
      { id: 35, left: '61%', size: 14, delay: '-9.8s', duration: '8.7s', sway: 17, kind: 'mint', rotateStart: 210, opacity: 0.56 },
      { id: 36, left: '85%', size: 13, delay: '-6.9s', duration: '9.6s', sway: -16, kind: 'forest', rotateStart: 325, opacity: 0.54 }
    ];

    const renderLeafGlyph = (kind: 'emerald' | 'mint' | 'forest' | 'sage') => {
      if (kind === 'sage') {
        // Slender willow-style green leaf
        return (
          <svg viewBox="0 0 24 24" className="w-full h-full block">
            <path
              d="M12 2.2C8.4 6.2 7.2 11.4 8.6 16.6C9.5 19.6 10.9 21.3 12 22C13.1 21.3 14.5 19.6 15.4 16.6C16.8 11.4 15.6 6.2 12 2.2Z"
              fill="url(#nt-leaf-grad-sage)"
              stroke="rgba(236, 253, 245, 0.5)"
              strokeWidth="0.55"
            />
            <path
              d="M12 3.8C12.1 9.2 12 15 12 20.4"
              stroke="rgba(236, 253, 245, 0.55)"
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
              stroke="rgba(236, 253, 245, 0.5)"
              strokeWidth="0.6"
            />
            <path
              d="M5.6 18.4C9.5 14.5 13.7 10.3 18.2 5.8"
              stroke="rgba(236, 253, 245, 0.55)"
              strokeWidth="1"
              strokeLinecap="round"
            />
            <path
              d="M9.6 14.4L8.5 10.8M13.2 10.8L12.2 7.5M12 12L15.4 12.9"
              stroke="rgba(236, 253, 245, 0.34)"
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
            stroke="rgba(236, 253, 245, 0.52)"
            strokeWidth="0.6"
          />
          <path
            d="M5.2 18.8C9.2 14.8 13.8 10.2 18.8 5.2"
            stroke="rgba(236, 253, 245, 0.58)"
            strokeWidth="1.05"
            strokeLinecap="round"
          />
          <path
            d="M9.4 14.6L8.2 10.6M13.2 10.8L12.1 7.2M11.8 12.2L15.6 13.1"
            stroke="rgba(236, 253, 245, 0.35)"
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
              <stop offset="0%" stopColor="#A7F3D0" stopOpacity="0.48" />
              <stop offset="52%" stopColor="#34D399" stopOpacity="0.64" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.76" />
            </linearGradient>
            <linearGradient id="nt-leaf-grad-mint" x1="15%" y1="85%" x2="85%" y2="15%">
              <stop offset="0%" stopColor="#D1FAE5" stopOpacity="0.48" />
              <stop offset="55%" stopColor="#6EE7B7" stopOpacity="0.62" />
              <stop offset="100%" stopColor="#34D399" stopOpacity="0.74" />
            </linearGradient>
            <linearGradient id="nt-leaf-grad-forest" x1="15%" y1="85%" x2="85%" y2="15%">
              <stop offset="0%" stopColor="#6EE7B7" stopOpacity="0.5" />
              <stop offset="52%" stopColor="#10B981" stopOpacity="0.66" />
              <stop offset="100%" stopColor="#059669" stopOpacity="0.76" />
            </linearGradient>
            <linearGradient id="nt-leaf-grad-sage" x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stopColor="#BBF7D0" stopOpacity="0.48" />
              <stop offset="55%" stopColor="#4ADE80" stopOpacity="0.62" />
              <stop offset="100%" stopColor="#16A34A" stopOpacity="0.72" />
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
              'linear-gradient(160deg, #F8FBFA 0%, #F2F6F4 48%, #F7FAF8 100%)'
          }}
        >
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(60% 48% at 10% 8%, rgba(16, 185, 129, 0.055) 0%, transparent 66%), radial-gradient(52% 44% at 90% 14%, rgba(148, 163, 184, 0.07) 0%, transparent 68%), radial-gradient(56% 44% at 82% 88%, rgba(16, 185, 129, 0.045) 0%, transparent 68%)'
            }}
          />
          {FALLING_LEAVES.map((leaf) => (
            <span
              key={leaf.id}
              className="nt-falling-leaf nt-falling-leaf--leaf"
              style={
                {
                  left: leaf.left,
                  width: `${leaf.size}px`,
                  height: `${leaf.size}px`,
                  animationDuration: leaf.duration,
                  animationDelay: leaf.delay,
                  opacity: Math.max(0.36, leaf.opacity - 0.14),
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
            'radial-gradient(60% 46% at 12% 10%, rgba(56, 189, 248, 0.14) 0%, transparent 68%), radial-gradient(52% 44% at 88% 12%, rgba(59, 130, 246, 0.10) 0%, transparent 68%), radial-gradient(56% 44% at 80% 90%, rgba(99, 102, 241, 0.08) 0%, transparent 70%)'
        }}
      />
    </div>
  );
};
