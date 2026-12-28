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
      kind: 'green' | 'pink' | 'mint' | 'rose' | 'blossom';
      rotateStart: number;
      opacity: number;
    }> = [
      { id: 1, left: '3%', size: 13, delay: '-2s', duration: '21s', sway: 24, kind: 'blossom', rotateStart: 25, opacity: 0.56 },
      { id: 2, left: '7%', size: 11, delay: '-14s', duration: '25s', sway: -20, kind: 'green', rotateStart: 110, opacity: 0.48 },
      { id: 3, left: '11%', size: 14, delay: '-7s', duration: '19s', sway: 26, kind: 'pink', rotateStart: 45, opacity: 0.52 },
      { id: 4, left: '15%', size: 12, delay: '-18s', duration: '24s', sway: -22, kind: 'mint', rotateStart: 195, opacity: 0.46 },
      { id: 5, left: '19%', size: 11, delay: '-9s', duration: '22s', sway: 18, kind: 'green', rotateStart: 130, opacity: 0.48 },
      { id: 6, left: '23%', size: 15, delay: '-22s', duration: '26s', sway: -26, kind: 'blossom', rotateStart: 75, opacity: 0.54 },
      { id: 7, left: '27%', size: 12, delay: '-4s', duration: '20s', sway: 22, kind: 'rose', rotateStart: 240, opacity: 0.50 },
      { id: 8, left: '31%', size: 11, delay: '-16s', duration: '23s', sway: -18, kind: 'green', rotateStart: 35, opacity: 0.46 },
      { id: 9, left: '35%', size: 13, delay: '-11s', duration: '21.5s', sway: 24, kind: 'pink', rotateStart: 65, opacity: 0.52 },
      { id: 10, left: '39%', size: 12, delay: '-25s', duration: '27s', sway: -24, kind: 'blossom', rotateStart: 155, opacity: 0.54 },
      { id: 11, left: '43%', size: 11, delay: '-6s', duration: '19.5s', sway: 20, kind: 'mint', rotateStart: 285, opacity: 0.46 },
      { id: 12, left: '47%', size: 14, delay: '-20s', duration: '24.5s', sway: -24, kind: 'green', rotateStart: 195, opacity: 0.48 },
      { id: 13, left: '51%', size: 12, delay: '-12s', duration: '22s', sway: 22, kind: 'rose', rotateStart: 85, opacity: 0.50 },
      { id: 14, left: '55%', size: 11, delay: '-3s', duration: '25.5s', sway: -20, kind: 'pink', rotateStart: 315, opacity: 0.48 },
      { id: 15, left: '59%', size: 15, delay: '-15s', duration: '20.5s', sway: 26, kind: 'blossom', rotateStart: 105, opacity: 0.56 },
      { id: 16, left: '63%', size: 11, delay: '-23s', duration: '26.5s', sway: -22, kind: 'mint', rotateStart: 145, opacity: 0.45 },
      { id: 17, left: '67%', size: 13, delay: '-8s', duration: '21s', sway: 20, kind: 'green', rotateStart: 50, opacity: 0.50 },
      { id: 18, left: '71%', size: 12, delay: '-17s', duration: '23.5s', sway: -24, kind: 'rose', rotateStart: 215, opacity: 0.52 },
      { id: 19, left: '75%', size: 11, delay: '-1s', duration: '19s', sway: 18, kind: 'green', rotateStart: 225, opacity: 0.48 },
      { id: 20, left: '79%', size: 14, delay: '-19s', duration: '25s', sway: -22, kind: 'blossom', rotateStart: 95, opacity: 0.55 },
      { id: 21, left: '83%', size: 12, delay: '-5s', duration: '21.5s', sway: 24, kind: 'pink', rotateStart: 40, opacity: 0.50 },
      { id: 22, left: '87%', size: 12, delay: '-13s', duration: '24s', sway: -22, kind: 'rose', rotateStart: 180, opacity: 0.48 },
      { id: 23, left: '91%', size: 13, delay: '-21s', duration: '22.5s', sway: 20, kind: 'green', rotateStart: 270, opacity: 0.50 },
      { id: 24, left: '95%', size: 11, delay: '-10s', duration: '26s', sway: -18, kind: 'mint', rotateStart: 170, opacity: 0.46 },
      { id: 25, left: '13%', size: 10, delay: '-26s', duration: '18.5s', sway: 16, kind: 'blossom', rotateStart: 15, opacity: 0.46 },
      { id: 26, left: '37%', size: 10, delay: '-14.5s', duration: '17.5s', sway: -16, kind: 'green', rotateStart: 300, opacity: 0.44 },
      { id: 27, left: '61%', size: 10, delay: '-22.5s', duration: '18s', sway: 18, kind: 'pink', rotateStart: 120, opacity: 0.46 },
      { id: 28, left: '85%', size: 10, delay: '-7.5s', duration: '19.5s', sway: -16, kind: 'blossom', rotateStart: 255, opacity: 0.48 }
    ];

    const LEAF_FILL: Record<'green' | 'pink' | 'mint' | 'rose' | 'blossom', string> = {
      green: '#10B981',
      mint: '#34D399',
      pink: '#F472B6',
      rose: '#FB7185',
      blossom: '#F9A8D4'
    };

    const renderLeafGlyph = (kind: 'green' | 'pink' | 'mint' | 'rose' | 'blossom') => {
      if (kind === 'blossom') {
        return (
          <svg viewBox="0 0 24 24" className="w-full h-full block">
            <g transform="translate(12,12)">
              {[0, 72, 144, 216, 288].map((deg) => (
                <ellipse
                  key={deg}
                  cx="0"
                  cy="-5.2"
                  rx="3.3"
                  ry="5"
                  fill={deg % 144 === 0 ? '#F9A8D4' : '#FBCFE8'}
                  transform={`rotate(${deg})`}
                />
              ))}
              <circle cx="0" cy="0" r="2" fill="#FDE68A" />
            </g>
          </svg>
        );
      }
      if (kind === 'pink' || kind === 'rose') {
        return (
          <svg viewBox="0 0 24 24" className="w-full h-full block" fill={LEAF_FILL[kind]}>
            <path d="M12 2.2C8.2 5.4 5.2 9.8 6.8 15C7.9 18.6 10.2 20.8 12 21.6C13.8 20.8 16.1 18.6 17.2 15C18.8 9.8 15.8 5.4 12 2.2Z" />
            <path d="M12 3.5C12.3 8 12.1 14 12 20.2" stroke="rgba(255,255,255,0.4)" strokeWidth="1" strokeLinecap="round" />
          </svg>
        );
      }
      return (
        <svg viewBox="0 0 24 24" className="w-full h-full block" fill={LEAF_FILL[kind]}>
          <path d="M20.5 3.5C12.8 3.2 5.2 7.5 3.6 15.1C3.2 17.1 3.7 19.2 4.7 20.6C6.1 21.6 8.2 22 10.2 21.6C17.8 20 22.1 12.4 20.5 3.5Z" />
          <path
            d="M5.2 18.8C9.2 14.8 13.8 10.2 18.8 5.2"
            stroke="rgba(255,255,255,0.48)"
            strokeWidth="1.25"
            strokeLinecap="round"
          />
        </svg>
      );
    };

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
            'linear-gradient(160deg, #E2F5EB 0%, #EAF8F0 42%, #F1FBF5 76%, #F6FCF8 100%)'
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(62% 48% at 10% 8%, rgba(16, 185, 129, 0.14) 0%, transparent 66%), radial-gradient(50% 42% at 90% 12%, rgba(244, 114, 182, 0.08) 0%, transparent 68%), radial-gradient(58% 46% at 84% 88%, rgba(5, 150, 105, 0.11) 0%, transparent 68%), radial-gradient(56% 44% at 14% 92%, rgba(52, 211, 153, 0.12) 0%, transparent 66%)'
          }}
        />
        {FALLING_LEAVES.map((leaf) => (
          <span
            key={leaf.id}
            className="nt-falling-leaf"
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
