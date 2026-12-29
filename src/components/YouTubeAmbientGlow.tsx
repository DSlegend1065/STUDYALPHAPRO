import React, { useEffect, useRef, useState } from 'react';

interface YouTubeAmbientGlowProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  active: boolean;
  variant?: 'portrait' | 'fullscreen';
  streamKey?: string;
  onAmbientColorChange?: (rgb: string | null) => void;
}

/**
 * Fast 2-pass separable box blur over a small RGBA buffer (48x27 = 1,296 px).
 * Two box-blur passes approximate a true Gaussian blur with zero CSS filter()
 * GPU tile dropouts inside rotated mobile fullscreen layers.
 */
function boxBlurRgba(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  const tmp = new Uint8ClampedArray(src.length);
  const dst = new Uint8ClampedArray(src.length);
  const win = radius * 2 + 1;

  // Horizontal pass -> tmp
  for (let y = 0; y < height; y++) {
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let k = -radius; k <= radius; k++) {
        const sx = Math.max(0, Math.min(width - 1, x + k));
        const idx = rowOff + sx * 4;
        r += src[idx];
        g += src[idx + 1];
        b += src[idx + 2];
        a += src[idx + 3];
      }
      const out = rowOff + x * 4;
      tmp[out] = r / win;
      tmp[out + 1] = g / win;
      tmp[out + 2] = b / win;
      tmp[out + 3] = a / win;
    }
  }

  // Vertical pass -> dst
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let k = -radius; k <= radius; k++) {
        const sy = Math.max(0, Math.min(height - 1, y + k));
        const idx = (sy * width + x) * 4;
        r += tmp[idx];
        g += tmp[idx + 1];
        b += tmp[idx + 2];
        a += tmp[idx + 3];
      }
      const out = (y * width + x) * 4;
      dst[out] = r / win;
      dst[out + 1] = g / win;
      dst[out + 2] = b / win;
      dst[out + 3] = a / win;
    }
  }

  return dst;
}

/**
 * Normalizes a pixel RGB value so dark scenes (like #1A1B41 navy smartboards)
 * radiate rich atmospheric color smoothly while preserving local highlights
 * (yellow chalk, white bars, warm diagrams) in their exact spatial positions.
 */
function liftPixelForAmbient(r: number, g: number, b: number): [number, number, number] {
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);

  if (maxC < 8) {
    return [36, 48, 108];
  }

  let nr = r;
  let ng = g;
  let nb = b;

  // Lift dim backgrounds gently into visible cinema glow range
  if (maxC < 175) {
    const targetPeak = Math.min(185, maxC * 2.15 + 48);
    const scale = targetPeak / maxC;
    nr *= scale;
    ng *= scale;
    nb *= scale;
  }

  // Subtle saturation lift so colors feel alive like YouTube Ambient Mode
  const avg = (nr + ng + nb) / 3;
  const satBoost = maxC - minC < 16 ? 1.15 : 1.38;
  nr = Math.max(0, Math.min(255, avg + (nr - avg) * satBoost));
  ng = Math.max(0, Math.min(255, avg + (ng - avg) * satBoost));
  nb = Math.max(0, Math.min(255, avg + (nb - avg) * satBoost));

  return [
    Math.round(Math.pow(nr / 255, 0.86) * 255),
    Math.round(Math.pow(ng / 255, 0.86) * 255),
    Math.round(Math.pow(nb / 255, 0.86) * 255)
  ];
}

const SAMPLE_W = 48;
const SAMPLE_H = 27;

/**
 * Real YouTube Ambient Mode:
 * Draws live video frames onto a 48x27 canvas, runs a true multi-pass 2D Gaussian
 * blur across the actual spatial video colors (no static CSS gradient strips),
 * and smoothly fades out past the frame edges.
 */
export const YouTubeAmbientGlow: React.FC<YouTubeAmbientGlowProps> = ({
  videoRef,
  active,
  variant = 'portrait',
  streamKey,
  onAmbientColorChange
}) => {
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const midCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const onAmbientColorChangeRef = useRef(onAmbientColorChange);
  onAmbientColorChangeRef.current = onAmbientColorChange;

  const [hasFrame, setHasFrame] = useState(false);
  const hasPaintedRef = useRef(false);

  useEffect(() => {
    hasPaintedRef.current = false;
    setHasFrame(false);
    onAmbientColorChangeRef.current?.(null);
    const dc = displayCanvasRef.current;
    if (dc) {
      dc.getContext('2d')?.clearRect(0, 0, dc.width, dc.height);
    }
  }, [streamKey]);

  useEffect(() => {
    if (!active) {
      onAmbientColorChangeRef.current?.(null);
      return;
    }

    if (!sampleCanvasRef.current && typeof document !== 'undefined') {
      const sc = document.createElement('canvas');
      sc.width = SAMPLE_W;
      sc.height = SAMPLE_H;
      sampleCanvasRef.current = sc;
    }
    if (!midCanvasRef.current && typeof document !== 'undefined') {
      const mc = document.createElement('canvas');
      mc.width = 18;
      mc.height = 10;
      midCanvasRef.current = mc;
    }

    let stopped = false;
    let lastSampleMs = 0;
    let timerId = 0;
    let attachedVid: HTMLVideoElement | null = null;
    let taintedMode = false;

    const paintTaintedBlur = (vid: HTMLVideoElement) => {
      const dc = displayCanvasRef.current;
      const mc = midCanvasRef.current;
      if (!dc || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) return;
      const dCtx = dc.getContext('2d');
      if (!dCtx) return;

      try {
        // Draw at 48x27 with luminance lift via 'screen' + real 2D canvas filter blur when supported
        dCtx.save();
        dCtx.imageSmoothingEnabled = true;
        dCtx.imageSmoothingQuality = 'high';
        dCtx.globalCompositeOperation = 'source-over';
        dCtx.globalAlpha = 1;
        dCtx.clearRect(0, 0, dc.width, dc.height);
        dCtx.drawImage(vid, 0, 0, dc.width, dc.height);

        dCtx.globalCompositeOperation = 'screen';
        for (let pass = 0; pass < 3; pass++) {
          dCtx.globalAlpha = 0.85;
          dCtx.drawImage(vid, 0, 0, dc.width, dc.height);
        }

        // Apply multi-pass 18x10 -> 48x27 soft blur in 2D canvas (+ ctx.filter if available)
        if (mc) {
          const mCtx = mc.getContext('2d');
          if (mCtx) {
            mCtx.imageSmoothingEnabled = true;
            mCtx.imageSmoothingQuality = 'high';
            mCtx.clearRect(0, 0, mc.width, mc.height);
            try {
              if ('filter' in mCtx) {
                (mCtx as CanvasRenderingContext2D & { filter: string }).filter =
                  'blur(2px) saturate(1.35)';
              }
            } catch {}
            mCtx.drawImage(dc, 0, 0, mc.width, mc.height);
            try {
              if ('filter' in mCtx) {
                (mCtx as CanvasRenderingContext2D & { filter: string }).filter = 'none';
              }
            } catch {}

            dCtx.globalCompositeOperation = 'source-over';
            dCtx.globalAlpha = 1;
            dCtx.clearRect(0, 0, dc.width, dc.height);
            try {
              if ('filter' in dCtx) {
                (dCtx as CanvasRenderingContext2D & { filter: string }).filter =
                  'blur(4px) saturate(1.25)';
              }
            } catch {}
            dCtx.drawImage(mc, 0, 0, dc.width, dc.height);
          }
        }
        dCtx.restore();
        hasPaintedRef.current = true;
        setHasFrame(true);
      } catch {}
    };

    const sampleAndPaint = () => {
      if (stopped) return;
      const vid = videoRef.current;
      const dc = displayCanvasRef.current;
      if (!vid || !dc || vid.readyState < 2 || vid.videoWidth <= 0 || vid.videoHeight <= 0) {
        return;
      }

      if (taintedMode) {
        paintTaintedBlur(vid);
        return;
      }

      const sc = sampleCanvasRef.current;
      if (!sc) return;
      const sCtx = sc.getContext('2d', { willReadFrequently: true });
      const dCtx = dc.getContext('2d');
      if (!sCtx || !dCtx) return;

      try {
        sCtx.drawImage(vid, 0, 0, SAMPLE_W, SAMPLE_H);
        const img = sCtx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
        const data = img.data;

        let avgR = 0,
          avgG = 0,
          avgB = 0,
          avgN = 0;

        for (let i = 0; i < data.length; i += 4) {
          const [lr, lg, lb] = liftPixelForAmbient(data[i], data[i + 1], data[i + 2]);
          data[i] = lr;
          data[i + 1] = lg;
          data[i + 2] = lb;
          data[i + 3] = 255;
          avgR += lr;
          avgG += lg;
          avgB += lb;
          avgN++;
        }

        // True 2-pass separable Gaussian-like blur directly on the 48x27 pixel buffer
        const pass1 = boxBlurRgba(data, SAMPLE_W, SAMPLE_H, 4);
        const pass2 = boxBlurRgba(pass1, SAMPLE_W, SAMPLE_H, 3);
        const outImg = new ImageData(
          new Uint8ClampedArray(pass2),
          SAMPLE_W,
          SAMPLE_H
        );
        sCtx.putImageData(outImg, 0, 0);

        dCtx.save();
        dCtx.imageSmoothingEnabled = true;
        dCtx.imageSmoothingQuality = 'high';
        dCtx.clearRect(0, 0, dc.width, dc.height);
        dCtx.drawImage(sc, 0, 0, dc.width, dc.height);
        dCtx.restore();

        if (avgN > 0 && onAmbientColorChangeRef.current) {
          onAmbientColorChangeRef.current(
            `rgb(${Math.round(avgR / avgN)}, ${Math.round(avgG / avgN)}, ${Math.round(avgB / avgN)})`
          );
        }

        hasPaintedRef.current = true;
        setHasFrame(true);
      } catch {
        // Cross-origin video without CORS headers -> switch to tainted 2D blur mode
        taintedMode = true;
        paintTaintedBlur(vid);
      }
    };

    const syncListeners = () => {
      const currentVid = videoRef.current;
      if (currentVid !== attachedVid) {
        if (attachedVid) {
          attachedVid.removeEventListener('loadeddata', sampleAndPaint);
          attachedVid.removeEventListener('seeked', sampleAndPaint);
          attachedVid.removeEventListener('playing', sampleAndPaint);
        }
        attachedVid = currentVid;
        if (attachedVid) {
          attachedVid.addEventListener('loadeddata', sampleAndPaint);
          attachedVid.addEventListener('seeked', sampleAndPaint);
          attachedVid.addEventListener('playing', sampleAndPaint);
          if (attachedVid.readyState >= 2) {
            sampleAndPaint();
          }
        }
      }
    };

    const loop = () => {
      if (stopped) return;
      syncListeners();
      const now = performance.now();
      const vid = videoRef.current;
      if (
        vid &&
        vid.readyState >= 2 &&
        (!vid.paused || !hasPaintedRef.current) &&
        now - lastSampleMs >= 140
      ) {
        lastSampleMs = now;
        sampleAndPaint();
      }
      timerId = window.setTimeout(loop, 150);
    };

    syncListeners();
    sampleAndPaint();
    timerId = window.setTimeout(loop, 150);

    return () => {
      stopped = true;
      window.clearTimeout(timerId);
      if (attachedVid) {
        attachedVid.removeEventListener('loadeddata', sampleAndPaint);
        attachedVid.removeEventListener('seeked', sampleAndPaint);
        attachedVid.removeEventListener('playing', sampleAndPaint);
      }
    };
  }, [active, videoRef, streamKey]);

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className={
        variant === 'fullscreen'
          ? 'pointer-events-none absolute inset-0 z-0 overflow-hidden select-none'
          : 'pointer-events-none absolute -top-6 -inset-x-6 -bottom-36 z-0 overflow-visible select-none'
      }
    >
      <canvas
        ref={displayCanvasRef}
        width={SAMPLE_W}
        height={SAMPLE_H}
        className={`max-w-none block transition-opacity duration-500 ${
          hasFrame
            ? variant === 'fullscreen'
              ? 'opacity-82'
              : 'opacity-72'
            : 'opacity-0'
        }`}
        style={
          variant === 'fullscreen'
            ? {
                position: 'absolute',
                top: '-10%',
                left: '-10%',
                width: '120%',
                height: '120%',
                imageRendering: 'auto',
                WebkitMaskImage:
                  'radial-gradient(ellipse 96% 96% at 50% 50%, #000 58%, rgba(0,0,0,0.45) 84%, transparent 100%)',
                maskImage:
                  'radial-gradient(ellipse 96% 96% at 50% 50%, #000 58%, rgba(0,0,0,0.45) 84%, transparent 100%)',
                willChange: 'opacity'
              }
            : {
                position: 'absolute',
                top: '-8%',
                left: '-10%',
                width: '120%',
                height: '132%',
                imageRendering: 'auto',
                WebkitMaskImage:
                  'radial-gradient(ellipse 92% 84% at 50% 34%, #000 32%, rgba(0,0,0,0.52) 64%, transparent 98%)',
                maskImage:
                  'radial-gradient(ellipse 92% 84% at 50% 34%, #000 32%, rgba(0,0,0,0.52) 64%, transparent 98%)',
                willChange: 'opacity'
              }
        }
      />
    </div>
  );
};
