import React, { useCallback, useEffect, useRef } from 'react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

export const NEW_YEAR_DISPLAY_YEAR = 2027;
const NEW_YEAR_AUTO_BURST_SESSION_KEY = 'sapro_new_year_2027_burst_seen_v1';
const NEW_YEAR_CONFETTI_EVENT = 'sapro:new-year-confetti';

export function isNewYearSearchQuery(rawQuery: string): boolean {
  const q = (rawQuery || '').trim().toLowerCase();
  if (!q) return false;
  return /\b(happy\s*new\s*year|new\s*year|newyear|2027|happy\s*2027)\b/i.test(q);
}

export function triggerNewYearConfetti(intensity: 'gentle' | 'grand' = 'grand'): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(NEW_YEAR_CONFETTI_EVENT, { detail: { intensity } })
  );
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  height: number;
  rotation: number;
  vRot: number;
  color: string;
  shape: 'ribbon' | 'spark' | 'circle';
  alpha: number;
  decay: number;
  gravity: number;
  drag: number;
  wobble: number;
  wobbleSpeed: number;
}

const FESTIVE_COLORS = [
  '#2563EB', // Royal Sapphire
  '#0EA5E9', // Sky Azure
  '#F59E0B', // Warm Gold
  '#FBBF24', // Bright Amber
  '#10B981', // Emerald
  '#E11D48', // Festive Crimson
  '#6366F1'  // Indigo
];

export const NewYearConfettiOverlay: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<ConfettiParticle[]>([]);
  const rafRef = useRef<number | null>(null);

  const spawnBurst = useCallback((intensity: 'gentle' | 'grand') => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const w = window.innerWidth;
    const h = window.innerHeight;
    const countPerSide = intensity === 'grand' ? 48 : 26;

    const addCannon = (
      originX: number,
      originY: number,
      baseAngle: number,
      spread: number,
      count: number
    ) => {
      for (let i = 0; i < count; i++) {
        const angle = baseAngle + (Math.random() - 0.5) * spread;
        const speed = (intensity === 'grand' ? 8.5 : 6.5) + Math.random() * 10.5;
        const roll = Math.random();
        const shape: ConfettiParticle['shape'] =
          roll < 0.62 ? 'ribbon' : roll < 0.84 ? 'circle' : 'spark';
        particlesRef.current.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2,
          size: shape === 'circle' ? 3 + Math.random() * 3.5 : 6 + Math.random() * 6,
          height: 3.5 + Math.random() * 4.5,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.22,
          color: FESTIVE_COLORS[Math.floor(Math.random() * FESTIVE_COLORS.length)],
          shape,
          alpha: 1,
          decay: 0.0058 + Math.random() * 0.005,
          gravity: 0.24 + Math.random() * 0.1,
          drag: 0.985,
          wobble: Math.random() * Math.PI * 2,
          wobbleSpeed: 0.08 + Math.random() * 0.1
        });
      }
    };

    addCannon(w * 0.15, h * 0.86, -Math.PI * 0.36, 0.58, countPerSide);
    addCannon(w * 0.85, h * 0.86, -Math.PI * 0.64, 0.58, countPerSide);
    if (intensity === 'grand') {
      addCannon(w * 0.5, h * 0.24, Math.PI * 0.5, 2.1, 36);
    }

    if (particlesRef.current.length > 300) {
      particlesRef.current = particlesRef.current.slice(-300);
    }
  }, []);

  useEffect(() => {
    const startLoop = () => {
      if (rafRef.current !== null) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const syncSize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = window.innerWidth;
        const h = window.innerHeight;
        if (
          canvas.width !== Math.floor(w * dpr) ||
          canvas.height !== Math.floor(h * dpr)
        ) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
          canvas.style.width = `${w}px`;
          canvas.style.height = `${h}px`;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { w, h };
      };

      const tick = () => {
        const { w, h } = syncSize();
        ctx.clearRect(0, 0, w, h);

        const next: ConfettiParticle[] = [];
        for (const p of particlesRef.current) {
          p.vx *= p.drag;
          p.vy = p.vy * p.drag + p.gravity;
          p.wobble += p.wobbleSpeed;
          p.x += p.vx + Math.sin(p.wobble) * 0.7;
          p.y += p.vy;
          p.rotation += p.vRot;
          p.alpha -= p.decay;

          if (p.alpha <= 0.02 || p.y > h + 40) continue;

          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;

          if (p.shape === 'ribbon') {
            const foldScale = Math.cos(p.wobble);
            ctx.scale(1, Math.max(0.25, Math.abs(foldScale)));
            ctx.fillRect(-p.size / 2, -p.height / 2, p.size, p.height);
          } else if (p.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
            ctx.fill();
          } else {
            const r = p.size * 0.65;
            ctx.beginPath();
            ctx.moveTo(0, -r);
            ctx.lineTo(r * 0.32, -r * 0.32);
            ctx.lineTo(r, 0);
            ctx.lineTo(r * 0.32, r * 0.32);
            ctx.lineTo(0, r);
            ctx.lineTo(-r * 0.32, r * 0.32);
            ctx.lineTo(-r, 0);
            ctx.lineTo(-r * 0.32, -r * 0.32);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();

          next.push(p);
        }

        particlesRef.current = next;
        if (next.length > 0) {
          rafRef.current = window.requestAnimationFrame(tick);
        } else {
          ctx.clearRect(0, 0, w, h);
          rafRef.current = null;
        }
      };

      rafRef.current = window.requestAnimationFrame(tick);
    };

    const handleBurstEvent = (ev: Event) => {
      const custom = ev as CustomEvent<{ intensity?: 'gentle' | 'grand' }>;
      spawnBurst(custom.detail?.intensity || 'grand');
      startLoop();
    };

    window.addEventListener(NEW_YEAR_CONFETTI_EVENT, handleBurstEvent);
    return () => {
      window.removeEventListener(NEW_YEAR_CONFETTI_EVENT, handleBurstEvent);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [spawnBurst]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[120]"
    />
  );
};

type PennantTone = 'royal' | 'gold' | 'crimson' | 'azure' | 'emerald';

interface PennantSpec {
  char: string;
  slot: number;
  tone: PennantTone;
  swayClass: string;
}

const UPPER_PENNANTS: PennantSpec[] = [
  // H A P P Y
  { char: 'H', slot: 0, tone: 'crimson', swayClass: 'ny-flag-sway-0' },
  { char: 'A', slot: 1, tone: 'gold', swayClass: 'ny-flag-sway-1' },
  { char: 'P', slot: 2, tone: 'royal', swayClass: 'ny-flag-sway-2' },
  { char: 'P', slot: 3, tone: 'emerald', swayClass: 'ny-flag-sway-3' },
  { char: 'Y', slot: 4, tone: 'azure', swayClass: 'ny-flag-sway-4' },
  // N E W
  { char: 'N', slot: 5.75, tone: 'gold', swayClass: 'ny-flag-sway-5' },
  { char: 'E', slot: 6.75, tone: 'crimson', swayClass: 'ny-flag-sway-1' },
  { char: 'W', slot: 7.75, tone: 'royal', swayClass: 'ny-flag-sway-2' },
  // Y E A R
  { char: 'Y', slot: 9.5, tone: 'emerald', swayClass: 'ny-flag-sway-3' },
  { char: 'E', slot: 10.5, tone: 'azure', swayClass: 'ny-flag-sway-4' },
  { char: 'A', slot: 11.5, tone: 'gold', swayClass: 'ny-flag-sway-0' },
  { char: 'R', slot: 12.5, tone: 'crimson', swayClass: 'ny-flag-sway-5' }
];

const LOWER_YEAR_PENNANTS: Array<{
  char: string;
  x: number;
  tone: PennantTone;
  swayClass: string;
}> = [
  { char: '2', x: 355, tone: 'royal', swayClass: 'ny-flag-sway-1' },
  { char: '0', x: 425, tone: 'gold', swayClass: 'ny-flag-sway-3' },
  { char: '2', x: 495, tone: 'crimson', swayClass: 'ny-flag-sway-0' },
  { char: '7', x: 565, tone: 'emerald', swayClass: 'ny-flag-sway-4' }
];

const PENNANT_FILL_MAP: Record<PennantTone, string> = {
  royal: 'url(#nyPennantRoyal)',
  gold: 'url(#nyPennantGold)',
  crimson: 'url(#nyPennantCrimson)',
  azure: 'url(#nyPennantAzure)',
  emerald: 'url(#nyPennantEmerald)'
};

function quadBezierY(x: number, x0: number, x2: number, yEnd: number, yCtrl: number): number {
  const t = (x - x0) / (x2 - x0);
  const omt = 1 - t;
  return omt * omt * yEnd + 2 * omt * t * yCtrl + t * t * yEnd;
}

const HangingBuntingGarlandSvg: React.FC<{ onInteract?: () => void }> = ({
  onInteract
}) => {
  // Upper cord: M 34 26 Q 460 100 886 26 -> spans 852px
  const upperStartX = 116;
  const upperSlotWidth = 55;

  return (
    <svg
      viewBox="0 0 920 248"
      role="img"
      aria-label={`Happy New Year ${NEW_YEAR_DISPLAY_YEAR} decorative hanging banner`}
      onClick={onInteract}
      className="w-full h-auto max-w-[820px] mx-auto block select-none overflow-visible cursor-pointer"
    >
      <defs>
        <filter id="nyFlagShadow" x="-25%" y="-15%" width="150%" height="150%">
          <feDropShadow
            dx="0"
            dy="4"
            stdDeviation="3"
            floodColor="#0F172A"
            floodOpacity="0.16"
          />
        </filter>

        <linearGradient id="nyCordGold" x1="34" y1="26" x2="886" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D97706" />
          <stop offset="28%" stopColor="#FBBF24" />
          <stop offset="50%" stopColor="#FEF08A" />
          <stop offset="72%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>

        <linearGradient id="nyPennantRoyal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id="nyPennantGold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id="nyPennantCrimson" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FB7185" />
          <stop offset="100%" stopColor="#BE123C" />
        </linearGradient>
        <linearGradient id="nyPennantAzure" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#0369A1" />
        </linearGradient>
        <linearGradient id="nyPennantEmerald" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>

        <radialGradient id="nyRosetteGold" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#FEF3C7" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#B45309" />
        </radialGradient>
      </defs>

      {/* Ambient twinkling celebration sparkles */}
      <g aria-hidden="true">
        <g transform="translate(82 68)">
          <path
            d="M0 -9 L2.4 -2.4 L9 0 L2.4 2.4 L0 9 L-2.4 2.4 L-9 0 L-2.4 -2.4 Z"
            fill="#F59E0B"
            className="ny-sparkle-twinkle"
          />
        </g>
        <g transform="translate(838 68)">
          <path
            d="M0 -9 L2.4 -2.4 L9 0 L2.4 2.4 L0 9 L-2.4 2.4 L-9 0 L-2.4 -2.4 Z"
            fill="#3B82F6"
            className="ny-sparkle-twinkle"
          />
        </g>
        <g transform="translate(212 168)">
          <path
            d="M0 -7 L1.9 -1.9 L7 0 L1.9 1.9 L0 7 L-1.9 1.9 L-7 0 L-1.9 -1.9 Z"
            fill="#FBBF24"
            className="ny-sparkle-twinkle"
          />
        </g>
        <g transform="translate(708 168)">
          <path
            d="M0 -7 L1.9 -1.9 L7 0 L1.9 1.9 L0 7 L-1.9 1.9 L-7 0 L-1.9 -1.9 Z"
            fill="#10B981"
            className="ny-sparkle-twinkle"
          />
        </g>
        <circle cx="152" cy="136" r="3" fill="#F59E0B" className="ny-sparkle-twinkle" />
        <circle cx="768" cy="136" r="3" fill="#0EA5E9" className="ny-sparkle-twinkle" />
      </g>

      {/* Left & right hanging curled ribbon streamers */}
      <g aria-hidden="true">
        <path
          d="M34 26 C 22 46, 44 62, 26 84 C 17 95, 29 108, 22 120"
          fill="none"
          stroke="#F59E0B"
          strokeWidth="3"
          strokeLinecap="round"
          className="ny-charm-pendulum"
        />
        <path
          d="M34 26 C 48 44, 34 60, 46 78"
          fill="none"
          stroke="#3B82F6"
          strokeWidth="2.4"
          strokeLinecap="round"
          className="ny-charm-pendulum"
        />
        <path
          d="M886 26 C 898 46, 876 62, 894 84 C 903 95, 891 108, 898 120"
          fill="none"
          stroke="#F59E0B"
          strokeWidth="3"
          strokeLinecap="round"
          className="ny-charm-pendulum"
        />
        <path
          d="M886 26 C 872 44, 886 60, 874 78"
          fill="none"
          stroke="#E11D48"
          strokeWidth="2.4"
          strokeLinecap="round"
          className="ny-charm-pendulum"
        />
      </g>

      {/* Lower draped golden cord for 2027 */}
      <path
        d="M 244 134 Q 460 186 676 134"
        fill="none"
        stroke="url(#nyCordGold)"
        strokeWidth="3.2"
        strokeLinecap="round"
      />

      {/* Hanging golden star charms on lower cord ends */}
      <g transform="translate(262 138)">
        <g className="ny-charm-pendulum">
          <line x1="0" y1="0" x2="0" y2="20" stroke="#D97706" strokeWidth="1.8" />
          <path
            d="M0 16 L3.8 23.6 L12 24.8 L6 30.6 L7.4 38.8 L0 34.8 L-7.4 38.8 L-6 30.6 L-12 24.8 L-3.8 23.6 Z"
            fill="url(#nyRosetteGold)"
            stroke="#FEF3C7"
            strokeWidth="1"
          />
        </g>
      </g>
      <g transform="translate(658 138)">
        <g className="ny-charm-pendulum">
          <line x1="0" y1="0" x2="0" y2="20" stroke="#D97706" strokeWidth="1.8" />
          <path
            d="M0 16 L3.8 23.6 L12 24.8 L6 30.6 L7.4 38.8 L0 34.8 L-7.4 38.8 L-6 30.6 L-12 24.8 L-3.8 23.6 Z"
            fill="url(#nyRosetteGold)"
            stroke="#FEF3C7"
            strokeWidth="1"
          />
        </g>
      </g>

      {/* Lower 2027 pennant flags */}
      {LOWER_YEAR_PENNANTS.map((item) => {
        const y = quadBezierY(item.x, 244, 676, 134, 186);
        return (
          <g key={`year-${item.x}`} transform={`translate(${item.x.toFixed(1)} ${y.toFixed(1)})`}>
            <g className={`ny-flag-pendulum ${item.swayClass}`} filter="url(#nyFlagShadow)">
              {/* Golden hanging loop & ribbon */}
              <circle cx="0" cy="0" r="4.2" fill="#FEF3C7" stroke="#B45309" strokeWidth="1.8" />
              {/* Swallowtail / scalloped paper banner flag */}
              <path
                d="M -26 4 L 26 4 L 26 52 L 0 68 L -26 52 Z"
                fill={PENNANT_FILL_MAP[item.tone]}
                stroke="#FEF3C7"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              {/* Subtle stitched inner border */}
              <path
                d="M -21 9 L 21 9 L 21 48 L 0 61 L -21 48 Z"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.34"
                strokeWidth="1.1"
                strokeDasharray="3 2.5"
              />
              {/* Year digit */}
              <text
                x="0"
                y="41"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="30"
                fontWeight="900"
                fontFamily="Georgia, 'Times New Roman', serif"
              >
                {item.char}
              </text>
            </g>
          </g>
        );
      })}

      {/* Upper draped golden cord for HAPPY NEW YEAR */}
      <path
        d="M 34 26 Q 460 100 886 26"
        fill="none"
        stroke="url(#nyCordGold)"
        strokeWidth="3.8"
        strokeLinecap="round"
      />

      {/* Upper HAPPY NEW YEAR swallowtail letter flags */}
      {UPPER_PENNANTS.map((flag, idx) => {
        const x = upperStartX + flag.slot * upperSlotWidth;
        const y = quadBezierY(x, 34, 886, 26, 100);
        return (
          <g key={`upper-${idx}-${flag.char}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
            <g className={`ny-flag-pendulum ${flag.swayClass}`} filter="url(#nyFlagShadow)">
              {/* Brass grommet ring clipped directly onto the cord */}
              <circle cx="0" cy="0" r="3.8" fill="#FEF3C7" stroke="#B45309" strokeWidth="1.7" />
              {/* Swallowtail pennant strip */}
              <path
                d="M -22 3 L 22 3 L 22 46 L 0 61 L -22 46 Z"
                fill={PENNANT_FILL_MAP[flag.tone]}
                stroke="#FEF3C7"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              {/* Top paper fold sheen */}
              <path
                d="M -20 5 L 20 5 L 20 13 L -20 13 Z"
                fill="#FFFFFF"
                fillOpacity="0.16"
              />
              {/* Inner dashed festive trim */}
              <path
                d="M -17.5 8 L 17.5 8 L 17.5 43 L 0 55 L -17.5 43 Z"
                fill="none"
                stroke="#FFFFFF"
                strokeOpacity="0.32"
                strokeWidth="1"
                strokeDasharray="2.5 2.5"
              />
              {/* Bold crisp letter */}
              <text
                x="0"
                y="37"
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize="24"
                fontWeight="900"
                fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
              >
                {flag.char}
              </text>
            </g>
          </g>
        );
      })}

      {/* End rosette anchor pins holding the hanging banner */}
      <g aria-hidden="true">
        <circle cx="34" cy="26" r="7.5" fill="url(#nyRosetteGold)" stroke="#FEF3C7" strokeWidth="1.5" />
        <circle cx="34" cy="26" r="2.6" fill="#FEF3C7" />
        <circle cx="886" cy="26" r="7.5" fill="url(#nyRosetteGold)" stroke="#FEF3C7" strokeWidth="1.5" />
        <circle cx="886" cy="26" r="2.6" fill="#FEF3C7" />

        <circle cx="244" cy="134" r="5.5" fill="url(#nyRosetteGold)" stroke="#FEF3C7" strokeWidth="1.2" />
        <circle cx="676" cy="134" r="5.5" fill="url(#nyRosetteGold)" stroke="#FEF3C7" strokeWidth="1.2" />
      </g>
    </svg>
  );
};

interface NewYearCelebrationBannerProps {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
}

export const NewYearCelebrationBanner: React.FC<NewYearCelebrationBannerProps> = ({
  soundEnabled,
  hapticsEnabled
}) => {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (sessionStorage.getItem(NEW_YEAR_AUTO_BURST_SESSION_KEY) === '1') {
        return;
      }
      sessionStorage.setItem(NEW_YEAR_AUTO_BURST_SESSION_KEY, '1');
    } catch {}

    const timer = window.setTimeout(() => {
      triggerNewYearConfetti('gentle');
    }, 600);
    return () => window.clearTimeout(timer);
  }, []);

  const handleGarlandTap = () => {
    playSound('success', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    triggerNewYearConfetti('grand');
  };

  return (
    <section
      aria-label={`Happy New Year ${NEW_YEAR_DISPLAY_YEAR}`}
      className="ny-garland-unfurl relative w-full max-w-4xl mx-auto px-1 sm:px-4 pt-1 pb-2"
    >
      <HangingBuntingGarlandSvg onInteract={handleGarlandTap} />
    </section>
  );
};

interface NewYearSearchSpotlightCardProps {
  query: string;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  onClearSearch: () => void;
}

export const NewYearSearchSpotlightCard: React.FC<NewYearSearchSpotlightCardProps> = ({
  query,
  soundEnabled,
  hapticsEnabled,
  onClearSearch
}) => {
  const handleGarlandTap = () => {
    playSound('success', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    triggerNewYearConfetti('grand');
  };

  return (
    <div className="ny-garland-unfurl py-4 sm:py-6 px-2 text-center space-y-4">
      <HangingBuntingGarlandSvg onInteract={handleGarlandTap} />

      <div className="space-y-1.5 max-w-md mx-auto">
        <p className="text-xs sm:text-sm font-medium text-slate-600 leading-relaxed">
          Wishing you top marks, daily consistency, and a brilliant year ahead on Study Alpha Pro
          {query ? ` · Matched "${query.trim()}"` : ''}.
        </p>
      </div>

      <div className="flex items-center justify-center">
        <button
          type="button"
          onClick={onClearSearch}
          className="no-liquid h-10 px-5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
        >
          Show All Batches
        </button>
      </div>
    </div>
  );
};
