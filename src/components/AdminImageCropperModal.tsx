import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Crop as CropIcon,
  Eraser,
  FlipHorizontal2,
  Grid3X3,
  Highlighter,
  Loader2,
  Paintbrush,
  RotateCcw,
  RotateCw,
  Scissors,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { useModalScrollLock } from '../utils/useModalScrollLock';
import { fetchApiWithFallback } from '../utils/liveVoiceClient';

export type CropAspectPresetId = 'free' | '1:1' | '16:9' | '4:3';

type StudioToolMode = 'crop' | 'select' | 'color';

interface AdminImageCropperModalProps {
  isOpen: boolean;
  imageSrc: string;
  title?: string;
  defaultAspect?: CropAspectPresetId;
  onCancel: () => void;
  onApply: (croppedDataUrl: string) => void | Promise<void>;
}

interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ImageRenderBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

type DragMode =
  | { kind: 'pan'; startX: number; startY: number; initPanX: number; initPanY: number }
  | {
      kind: 'handle';
      handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
      startX: number;
      startY: number;
      initCrop: CropRect;
    };

interface UndoSnapshot {
  workingDataUrl: string;
  zoom: number;
  panX: number;
  panY: number;
  rotationDeg: number;
  flipH: boolean;
  cropRect: CropRect;
}

const COLOR_SWATCHES = [
  '#38BDF8',
  '#10B981',
  '#F59E0B',
  '#F43F5E',
  '#A855F7',
  '#EC4899',
  '#FFFFFF',
  '#0F172A'
] as const;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0
    };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 56, g: 189, b: 248 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

/**
 * Onion-peel boundary-inward texture/gradient synthesis for erasing masked pixels cleanly
 * using direction hints & feather parameters from Gemini vision analysis.
 */
function runOnionPeelEraseOnCanvas(
  workCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  options: {
    sampleDirections: Array<'left' | 'right' | 'top' | 'bottom' | 'all'>;
    featherRadiusPx: number;
    textureGrain: number;
  }
): boolean {
  const w = workCanvas.width;
  const h = workCanvas.height;
  const wctx = workCanvas.getContext('2d', { willReadFrequently: true });
  const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!wctx || !mctx || w < 4 || h < 4) return false;

  const workImg = wctx.getImageData(0, 0, w, h);
  const maskImg = mctx.getImageData(0, 0, w, h);
  const data = workImg.data;
  const mdata = maskImg.data;

  const total = w * h;
  // 0 = known background, 1 = inside mask to fill
  const maskState = new Uint8Array(total);
  const originalMask = new Uint8Array(total);
  let maskedCount = 0;

  for (let i = 0; i < total; i++) {
    const alpha = mdata[i * 4 + 3];
    if (alpha > 20) {
      maskState[i] = 1;
      originalMask[i] = 1;
      maskedCount++;
    }
  }
  if (maskedCount === 0) return false;

  const dirs = new Set(options.sampleDirections);
  const allowAll = dirs.size === 0 || dirs.has('all');

  const offsets: Array<{ dx: number; dy: number; weight: number }> = [];
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (dx === 0 && dy === 0) continue;
      const dist = Math.hypot(dx, dy);
      if (dist > 3.6) continue;
      let dirBoost = 1;
      if (!allowAll) {
        if (dx < 0 && dirs.has('left')) dirBoost += 1.5;
        if (dx > 0 && dirs.has('right')) dirBoost += 1.5;
        if (dy < 0 && dirs.has('top')) dirBoost += 1.5;
        if (dy > 0 && dirs.has('bottom')) dirBoost += 1.5;
      }
      offsets.push({ dx, dy, weight: dirBoost / (dist * dist) });
    }
  }

  // Clone source for smooth read during each concentric peel ring
  const snap = new Uint8ClampedArray(data);

  // Repeatedly fill boundary pixels (adjacent to known pixels) moving inward
  let remaining = maskedCount;
  const maxPasses = Math.max(w, h) + 20;
  let pass = 0;

  while (remaining > 0 && pass < maxPasses) {
    pass++;
    const filledThisPass: number[] = [];

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (maskState[idx] !== 1) continue;

        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumW = 0;
        let knownNeighbors = 0;

        for (let k = 0; k < offsets.length; k++) {
          const nx = x + offsets[k].dx;
          const ny = y + offsets[k].dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const nIdx = ny * w + nx;
          if (maskState[nIdx] === 0) {
            knownNeighbors++;
            const wgt = offsets[k].weight;
            const p = nIdx * 4;
            sumR += snap[p] * wgt;
            sumG += snap[p + 1] * wgt;
            sumB += snap[p + 2] * wgt;
            sumW += wgt;
          }
        }

        if (knownNeighbors >= 1 && sumW > 0) {
          const p = idx * 4;
          const grainAmp = options.textureGrain * 18;
          const jitter =
            grainAmp > 0 ? (Math.sin(x * 12.9898 + y * 78.233 + pass) * 43758.5453 % 1) * grainAmp - grainAmp * 0.5 : 0;
          data[p] = clamp(Math.round(sumR / sumW + jitter), 0, 255);
          data[p + 1] = clamp(Math.round(sumG / sumW + jitter), 0, 255);
          data[p + 2] = clamp(Math.round(sumB / sumW + jitter), 0, 255);
          data[p + 3] = 255;
          filledThisPass.push(idx);
        }
      }
    }

    if (filledThisPass.length === 0) break;
    for (let i = 0; i < filledThisPass.length; i++) {
      const idx = filledThisPass[i];
      maskState[idx] = 0;
      const p = idx * 4;
      snap[p] = data[p];
      snap[p + 1] = data[p + 1];
      snap[p + 2] = data[p + 2];
      snap[p + 3] = data[p + 3];
    }
    remaining -= filledThisPass.length;
  }

  // Smooth inward feather diffusion pass inside original mask for seamless blend
  const smoothPasses = clamp(Math.round(options.featherRadiusPx / 2), 2, 7);
  for (let sp = 0; sp < smoothPasses; sp++) {
    const temp = new Uint8ClampedArray(data);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (originalMask[idx] !== 1) continue;
        const p = idx * 4;
        const pL = (idx - 1) * 4;
        const pR = (idx + 1) * 4;
        const pT = (idx - w) * 4;
        const pB = (idx + w) * 4;
        data[p] = Math.round((temp[p] * 2 + temp[pL] + temp[pR] + temp[pT] + temp[pB]) / 6);
        data[p + 1] = Math.round(
          (temp[p + 1] * 2 + temp[pL + 1] + temp[pR + 1] + temp[pT + 1] + temp[pB + 1]) / 6
        );
        data[p + 2] = Math.round(
          (temp[p + 2] * 2 + temp[pL + 2] + temp[pR + 2] + temp[pT + 2] + temp[pB + 2]) / 6
        );
      }
    }
  }

  wctx.putImageData(workImg, 0, 0);
  return true;
}

export const AdminImageCropperModal: React.FC<AdminImageCropperModalProps> = ({
  isOpen,
  imageSrc,
  title = 'Gemini Photo Studio',
  onCancel,
  onApply
}) => {
  useModalScrollLock(isOpen);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const workingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragMode | null>(null);
  const isPaintingRef = useRef<boolean>(false);
  const lastBrushPtRef = useRef<{ x: number; y: number } | null>(null);

  const [toolMode, setToolMode] = useState<StudioToolMode>('crop');
  const [brushSize, setBrushSize] = useState<number>(28);
  const [selectedColor, setSelectedColor] = useState<string>('#38BDF8');
  const [ideaPrompt, setIdeaPrompt] = useState<string>('');

  const [workingVersion, setWorkingVersion] = useState<number>(0);
  const [originalDataUrl, setOriginalDataUrl] = useState<string>('');
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [hasSelectionMask, setHasSelectionMask] = useState<boolean>(false);
  const [maskPreviewTick, setMaskPreviewTick] = useState<number>(0);

  const [isLoadingImage, setIsLoadingImage] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aiBusyLabel, setAiBusyLabel] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; tone: 'info' | 'error' } | null>(
    null
  );

  const [zoom, setZoom] = useState<number>(1);
  const [panX, setPanX] = useState<number>(0);
  const [panY, setPanY] = useState<number>(0);
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [flipH, setFlipH] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [cropRect, setCropRect] = useState<CropRect>({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 540, h: 420 });
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Measure stage dimensions
  useEffect(() => {
    if (!isOpen) return;
    const node = stageRef.current;
    if (!node) return;
    const updateSize = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(node);
    return () => ro.disconnect();
  }, [isOpen]);

  // Clear mask canvas helper
  const clearSelectionMask = useCallback(() => {
    const mc = maskCanvasRef.current;
    if (mc) {
      const ctx = mc.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, mc.width, mc.height);
    }
    setHasSelectionMask(false);
    setMaskPreviewTick((t) => t + 1);
  }, []);

  // Load source image into workingCanvas & maskCanvas
  useEffect(() => {
    if (!isOpen || !imageSrc) return;
    let cancelled = false;
    setIsLoadingImage(true);
    setLoadError(null);
    setStatusMessage(null);
    setToolMode('crop');
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setRotationDeg(0);
    setFlipH(false);
    setCropRect({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
    setUndoStack([]);
    setIdeaPrompt('');

    const loadUrl = (src: string, useCrossOrigin: boolean): Promise<HTMLImageElement> =>
      new Promise((resolve, reject) => {
        const img = new window.Image();
        if (useCrossOrigin) img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Could not decode image'));
        img.src = src;
      });

    const isHttp = /^https?:\/\//i.test(imageSrc.trim());

    (async () => {
      try {
        let img: HTMLImageElement;
        try {
          img = await loadUrl(imageSrc, isHttp);
        } catch {
          if (isHttp) {
            const proxied = `/api/media/proxy?url=${encodeURIComponent(imageSrc.trim())}`;
            img = await loadUrl(proxied, true);
          } else {
            throw new Error('Could not load image');
          }
        }
        if (cancelled) return;

        // Normalize into max 1280px working buffer so brush/AI/canvas ops run at crisp 60fps
        const maxEdge = 1280;
        const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const cw = Math.max(64, Math.round((img.naturalWidth || 512) * scale));
        const ch = Math.max(64, Math.round((img.naturalHeight || 512) * scale));

        const wc = document.createElement('canvas');
        wc.width = cw;
        wc.height = ch;
        const wctx = wc.getContext('2d', { willReadFrequently: true });
        if (!wctx) throw new Error('Canvas unavailable');
        wctx.imageSmoothingEnabled = true;
        wctx.imageSmoothingQuality = 'high';
        wctx.drawImage(img, 0, 0, cw, ch);

        const mc = document.createElement('canvas');
        mc.width = cw;
        mc.height = ch;

        workingCanvasRef.current = wc;
        maskCanvasRef.current = mc;
        setOriginalDataUrl(wc.toDataURL('image/png'));
        setHasSelectionMask(false);
        setWorkingVersion((v) => v + 1);
        setIsLoadingImage(false);
      } catch {
        if (!cancelled) {
          setLoadError('Unable to load this image into the editor. Try uploading directly from device.');
          setIsLoadingImage(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen, imageSrc]);

  const workingSize = useMemo(() => {
    const wc = workingCanvasRef.current;
    if (!wc) return { w: 1, h: 1 };
    return { w: wc.width, h: wc.height };
  }, [workingVersion]);

  const workingPreviewUrl = useMemo(() => {
    const wc = workingCanvasRef.current;
    if (!wc || workingVersion === 0) return '';
    return wc.toDataURL('image/png');
  }, [workingVersion]);

  const maskPreviewUrl = useMemo(() => {
    const mc = maskCanvasRef.current;
    if (!mc || !hasSelectionMask) return '';
    return mc.toDataURL('image/png');
  }, [hasSelectionMask, maskPreviewTick]);

  const pushUndoSnapshot = useCallback(() => {
    const wc = workingCanvasRef.current;
    if (!wc) return;
    const snapshot: UndoSnapshot = {
      workingDataUrl: wc.toDataURL('image/png'),
      zoom,
      panX,
      panY,
      rotationDeg,
      flipH,
      cropRect: { ...cropRect }
    };
    setUndoStack((prev) => [...prev.slice(-11), snapshot]);
  }, [zoom, panX, panY, rotationDeg, flipH, cropRect]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0 || aiBusyLabel || isSaving) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));

    const img = new window.Image();
    img.onload = () => {
      const wc = workingCanvasRef.current;
      if (!wc) return;
      const ctx = wc.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, wc.width, wc.height);
      ctx.drawImage(img, 0, 0, wc.width, wc.height);
      setZoom(last.zoom);
      setPanX(last.panX);
      setPanY(last.panY);
      setRotationDeg(last.rotationDeg);
      setFlipH(last.flipH);
      setCropRect(last.cropRect);
      setWorkingVersion((v) => v + 1);
      setStatusMessage({ text: 'Reverted last edit.', tone: 'info' });
    };
    img.src = last.workingDataUrl;
  }, [undoStack, aiBusyLabel, isSaving]);

  const handleResetAll = () => {
    if (!originalDataUrl || aiBusyLabel || isSaving) return;
    pushUndoSnapshot();
    const img = new window.Image();
    img.onload = () => {
      const wc = workingCanvasRef.current;
      if (!wc) return;
      const ctx = wc.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.clearRect(0, 0, wc.width, wc.height);
      ctx.drawImage(img, 0, 0, wc.width, wc.height);
      clearSelectionMask();
      setZoom(1);
      setPanX(0);
      setPanY(0);
      setRotationDeg(0);
      setFlipH(false);
      setCropRect({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
      setWorkingVersion((v) => v + 1);
      setStatusMessage({ text: 'Reset to original photo.', tone: 'info' });
    };
    img.src = originalDataUrl;
  };

  // Compute rendered image box inside stage pixels
  const imageBox = useMemo<ImageRenderBox>(() => {
    const rotNorm = ((rotationDeg % 360) + 360) % 360;
    const isSwapped = rotNorm === 90 || rotNorm === 270;
    const effW = isSwapped ? workingSize.h : workingSize.w;
    const effH = isSwapped ? workingSize.w : workingSize.h;
    const imgAspect = effW / Math.max(1, effH);

    const fitW = stageSize.w * 0.88;
    const fitH = stageSize.h * 0.88;
    let baseW = fitW;
    let baseH = baseW / Math.max(0.05, imgAspect);
    if (baseH > fitH) {
      baseH = fitH;
      baseW = baseH * imgAspect;
    }

    const w = baseW * zoom;
    const h = baseH * zoom;
    const cx = stageSize.w / 2 + panX * stageSize.w;
    const cy = stageSize.h / 2 + panY * stageSize.h;
    return {
      x: cx - w / 2,
      y: cy - h / 2,
      w,
      h
    };
  }, [workingSize, rotationDeg, stageSize, zoom, panX, panY]);

  // Convert pointer stage clientX/Y into workingCanvas pixel coordinates
  const clientPointToWorkingPixel = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const stage = stageRef.current;
      const wc = workingCanvasRef.current;
      if (!stage || !wc) return null;
      const rect = stage.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;

      const cx = imageBox.x + imageBox.w / 2;
      const cy = imageBox.y + imageBox.h / 2;

      const rotNorm = ((rotationDeg % 360) + 360) % 360;
      const isSwapped = rotNorm === 90 || rotNorm === 270;
      const dispW = isSwapped ? imageBox.h : imageBox.w;
      const dispH = isSwapped ? imageBox.w : imageBox.h;

      // Inverse transform relative to image center
      const dx = sx - cx;
      const dy = sy - cy;
      const rad = (-rotationDeg * Math.PI) / 180;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      const fx = flipH ? -rx : rx;

      const u = (fx + dispW / 2) / Math.max(1, dispW);
      const v = (ry + dispH / 2) / Math.max(1, dispH);
      if (u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) return null;
      return {
        x: clamp(u, 0, 1) * wc.width,
        y: clamp(v, 0, 1) * wc.height
      };
    },
    [imageBox, rotationDeg, flipH]
  );

  // Brush stroke drawing (Select Area mask OR Color Brush paint)
  const drawBrushAt = useCallback(
    (pt: { x: number; y: number }, prevPt: { x: number; y: number } | null, mode: 'select' | 'color') => {
      const wc = workingCanvasRef.current;
      const mc = maskCanvasRef.current;
      if (!wc || !mc) return;

      // Scale brush radius relative to displayed image size so brush size matches visual circle
      const pxPerStagePx = wc.width / Math.max(40, imageBox.w);
      const radius = Math.max(4, brushSize * 0.5 * pxPerStagePx);

      const targetCtx =
        mode === 'select'
          ? mc.getContext('2d', { willReadFrequently: true })
          : wc.getContext('2d', { willReadFrequently: true });
      if (!targetCtx) return;

      targetCtx.save();
      targetCtx.lineCap = 'round';
      targetCtx.lineJoin = 'round';
      targetCtx.lineWidth = radius * 2;
      if (mode === 'select') {
        targetCtx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
        targetCtx.fillStyle = 'rgba(244, 63, 94, 0.72)';
      } else {
        targetCtx.globalAlpha = 0.55;
        targetCtx.strokeStyle = selectedColor;
        targetCtx.fillStyle = selectedColor;
      }

      if (prevPt) {
        targetCtx.beginPath();
        targetCtx.moveTo(prevPt.x, prevPt.y);
        targetCtx.lineTo(pt.x, pt.y);
        targetCtx.stroke();
      } else {
        targetCtx.beginPath();
        targetCtx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        targetCtx.fill();
      }
      targetCtx.restore();

      if (mode === 'select') {
        setHasSelectionMask(true);
        setMaskPreviewTick((t) => t + 1);
      } else {
        setWorkingVersion((v) => v + 1);
      }
    },
    [brushSize, imageBox.w, selectedColor]
  );

  // Render final cropped output from workingCanvas
  const renderCropToCanvas = useCallback(
    (targetCanvas: HTMLCanvasElement, maxOutputEdge: number): boolean => {
      const wc = workingCanvasRef.current;
      if (!wc) return false;
      const cropPxX = cropRect.x * stageSize.w;
      const cropPxY = cropRect.y * stageSize.h;
      const cropPxW = Math.max(8, cropRect.w * stageSize.w);
      const cropPxH = Math.max(8, cropRect.h * stageSize.h);

      const outAspect = cropPxW / cropPxH;
      let outW = maxOutputEdge;
      let outH = Math.round(outW / outAspect);
      if (outH > maxOutputEdge) {
        outH = maxOutputEdge;
        outW = Math.round(outH * outAspect);
      }
      outW = Math.max(32, outW);
      outH = Math.max(32, outH);

      targetCanvas.width = outW;
      targetCanvas.height = outH;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return false;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, outW, outH);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, outW, outH);

      const scaleX = outW / cropPxW;
      const scaleY = outH / cropPxH;
      const imgCenterX = (imageBox.x + imageBox.w / 2 - cropPxX) * scaleX;
      const imgCenterY = (imageBox.y + imageBox.h / 2 - cropPxY) * scaleY;

      const rotNorm = ((rotationDeg % 360) + 360) % 360;
      const isSwapped = rotNorm === 90 || rotNorm === 270;
      const drawW = (isSwapped ? imageBox.h : imageBox.w) * scaleX;
      const drawH = (isSwapped ? imageBox.w : imageBox.h) * scaleY;

      ctx.save();
      ctx.translate(imgCenterX, imgCenterY);
      ctx.rotate((rotationDeg * Math.PI) / 180);
      if (flipH) ctx.scale(-1, 1);
      ctx.drawImage(wc, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
      return true;
    },
    [cropRect, stageSize, imageBox, rotationDeg, flipH, workingVersion]
  );

  // Auto-Trim Black Bars
  const handleAutoTrimBlackBars = () => {
    const wc = workingCanvasRef.current;
    if (!wc) return;
    const rotNorm = ((rotationDeg % 360) + 360) % 360;
    const isSwapped = rotNorm === 90 || rotNorm === 270;
    const natW = isSwapped ? wc.height : wc.width;
    const natH = isSwapped ? wc.width : wc.height;

    const sampleSize = 220;
    const ratio = natW / Math.max(1, natH);
    const sw = ratio >= 1 ? sampleSize : Math.max(32, Math.round(sampleSize * ratio));
    const sh = ratio >= 1 ? Math.max(32, Math.round(sampleSize / ratio)) : sampleSize;

    const probe = document.createElement('canvas');
    probe.width = sw;
    probe.height = sh;
    const pctx = probe.getContext('2d');
    if (!pctx) return;

    pctx.save();
    pctx.translate(sw / 2, sh / 2);
    pctx.rotate((rotationDeg * Math.PI) / 180);
    if (flipH) pctx.scale(-1, 1);
    const dw = isSwapped ? sh : sw;
    const dh = isSwapped ? sw : sh;
    pctx.drawImage(wc, -dw / 2, -dh / 2, dw, dh);
    pctx.restore();

    const data = pctx.getImageData(0, 0, sw, sh).data;
    const isPixelBlack = (x: number, y: number) => {
      const idx = (y * sw + x) * 4;
      return data[idx + 3] < 24 || (data[idx] <= 26 && data[idx + 1] <= 26 && data[idx + 2] <= 26);
    };
    const isColBlack = (x: number) => {
      let dark = 0;
      for (let y = 0; y < sh; y++) if (isPixelBlack(x, y)) dark++;
      return dark / sh >= 0.94;
    };
    const isRowBlack = (y: number) => {
      let dark = 0;
      for (let x = 0; x < sw; x++) if (isPixelBlack(x, y)) dark++;
      return dark / sw >= 0.94;
    };

    let left = 0;
    while (left < sw - 8 && isColBlack(left)) left++;
    let right = sw - 1;
    while (right > left + 8 && isColBlack(right)) right--;
    let top = 0;
    while (top < sh - 8 && isRowBlack(top)) top++;
    let bottom = sh - 1;
    while (bottom > top + 8 && isRowBlack(bottom)) bottom--;

    if (left === 0 && right === sw - 1 && top === 0 && bottom === sh - 1) {
      setStatusMessage({ text: 'No outer black bars detected — drag corners freely to reframe.', tone: 'info' });
      return;
    }

    const u0 = left / sw;
    const u1 = (right + 1) / sw;
    const v0 = top / sh;
    const v1 = (bottom + 1) / sh;
    const activeWFrac = Math.max(0.15, u1 - u0);
    const activeHFrac = Math.max(0.15, v1 - v0);

    const fitW = stageSize.w * 0.88;
    const fitH = stageSize.h * 0.88;
    const imgAspect = natW / Math.max(1, natH);
    let baseW = fitW;
    let baseH = baseW / Math.max(0.05, imgAspect);
    if (baseH > fitH) {
      baseH = fitH;
      baseW = baseH * imgAspect;
    }

    const cropPxW = cropRect.w * stageSize.w;
    const cropPxH = cropRect.h * stageSize.h;
    const nextZoom = clamp(
      Math.max(cropPxW / (baseW * activeWFrac), cropPxH / (baseH * activeHFrac)),
      1,
      4.5
    );

    const zoomedW = baseW * nextZoom;
    const zoomedH = baseH * nextZoom;
    const cropCenterPxX = (cropRect.x + cropRect.w / 2) * stageSize.w;
    const cropCenterPxY = (cropRect.y + cropRect.h / 2) * stageSize.h;
    const nextImgCenterX = cropCenterPxX - ((u0 + u1) / 2 - 0.5) * zoomedW;
    const nextImgCenterY = cropCenterPxY - ((v0 + v1) / 2 - 0.5) * zoomedH;

    setZoom(Number(nextZoom.toFixed(2)));
    setPanX((nextImgCenterX - stageSize.w / 2) / stageSize.w);
    setPanY((nextImgCenterY - stageSize.h / 2) / stageSize.h);
    setStatusMessage({ text: 'Trimmed outer black borders cleanly.', tone: 'info' });
  };

  // AI Erase Selected Area
  const handleAiEraseSelection = async () => {
    const wc = workingCanvasRef.current;
    const mc = maskCanvasRef.current;
    if (!wc || !mc || !hasSelectionMask || aiBusyLabel || isSaving) return;

    setAiBusyLabel('Erasing selected area with AI...');
    setStatusMessage(null);
    try {
      const resp = await fetchApiWithFallback('/api/ai/edit-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'erase',
          imageDataUrl: wc.toDataURL('image/jpeg', 0.88),
          maskDataUrl: mc.toDataURL('image/png')
        })
      });
      const payload = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        erase?: {
          strategy: 'onion_texture' | 'gradient_fill' | 'surround_sample';
          sampleDirections: Array<'left' | 'right' | 'top' | 'bottom' | 'all'>;
          featherRadiusPx: number;
          textureGrain: number;
          summary: string;
        };
      } | null;

      if (!resp.ok || !payload?.ok || !payload.erase) {
        throw new Error(payload?.message || 'AI could not analyze the selected region.');
      }

      pushUndoSnapshot();
      const applied = runOnionPeelEraseOnCanvas(wc, mc, {
        sampleDirections: payload.erase.sampleDirections,
        featherRadiusPx: payload.erase.featherRadiusPx,
        textureGrain: payload.erase.textureGrain
      });
      if (applied) {
        clearSelectionMask();
        setWorkingVersion((v) => v + 1);
        setStatusMessage({
          text: payload.erase.summary || 'Selected area erased and blended.',
          tone: 'info'
        });
      }
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'AI erase request failed.',
        tone: 'error'
      });
    } finally {
      setAiBusyLabel(null);
    }
  };

  // Apply Color Recolor via AI harmony
  const handleAiRecolor = async () => {
    const wc = workingCanvasRef.current;
    const mc = maskCanvasRef.current;
    if (!wc || aiBusyLabel || isSaving) return;

    setAiBusyLabel('Applying smart recolor...');
    setStatusMessage(null);
    try {
      const resp = await fetchApiWithFallback('/api/ai/edit-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'recolor',
          imageDataUrl: wc.toDataURL('image/jpeg', 0.88),
          ...(hasSelectionMask && mc ? { maskDataUrl: mc.toDataURL('image/png') } : {}),
          targetColor: selectedColor
        })
      });
      const payload = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        recolor?: {
          tintOpacity: number;
          preserveLuminance: boolean;
          saturationBoost: number;
          summary: string;
        };
      } | null;

      if (!resp.ok || !payload?.ok || !payload.recolor) {
        throw new Error(payload?.message || 'AI recolor could not be applied.');
      }

      pushUndoSnapshot();
      const wctx = wc.getContext('2d', { willReadFrequently: true });
      const mctx = mc?.getContext('2d', { willReadFrequently: true });
      if (!wctx) throw new Error('Canvas unavailable');

      const w = wc.width;
      const h = wc.height;
      const imgData = wctx.getImageData(0, 0, w, h);
      const data = imgData.data;
      const maskData = hasSelectionMask && mctx ? mctx.getImageData(0, 0, w, h).data : null;
      const rgb = hexToRgb(selectedColor);
      const strength = payload.recolor.tintOpacity;

      for (let i = 0; i < w * h; i++) {
        const p = i * 4;
        const maskWeight = maskData ? clamp(maskData[p + 3] / 180, 0, 1) : 1;
        if (maskWeight <= 0) continue;

        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;

        const tr = payload.recolor.preserveLuminance ? rgb.r * (0.35 + lum * 0.85) : rgb.r;
        const tg = payload.recolor.preserveLuminance ? rgb.g * (0.35 + lum * 0.85) : rgb.g;
        const tb = payload.recolor.preserveLuminance ? rgb.b * (0.35 + lum * 0.85) : rgb.b;

        const blend = strength * maskWeight;
        data[p] = clamp(Math.round(r * (1 - blend) + tr * blend), 0, 255);
        data[p + 1] = clamp(Math.round(g * (1 - blend) + tg * blend), 0, 255);
        data[p + 2] = clamp(Math.round(b * (1 - blend) + tb * blend), 0, 255);
      }
      wctx.putImageData(imgData, 0, 0);
      setWorkingVersion((v) => v + 1);
      setStatusMessage({
        text: payload.recolor.summary || 'Color applied.',
        tone: 'info'
      });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Color adjustment failed.',
        tone: 'error'
      });
    } finally {
      setAiBusyLabel(null);
    }
  };

  // Apply Describe Your Ideas AI Edit
  const handleApplyAiIdea = async () => {
    const prompt = ideaPrompt.trim();
    const wc = workingCanvasRef.current;
    const mc = maskCanvasRef.current;
    if (!wc || !prompt || aiBusyLabel || isSaving) return;

    setAiBusyLabel('Gemini is editing your image...');
    setStatusMessage(null);
    try {
      const resp = await fetchApiWithFallback('/api/ai/edit-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'idea',
          prompt,
          imageDataUrl: wc.toDataURL('image/jpeg', 0.88),
          ...(hasSelectionMask && mc ? { maskDataUrl: mc.toDataURL('image/png') } : {})
        })
      });
      const payload = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        message?: string;
        idea?: {
          brightnessDelta: number;
          contrastDelta: number;
          saturationDelta: number;
          hueRotateDeg: number;
          warmthDelta: number;
          vignetteStrength: number;
          tintHex: string;
          tintOpacity: number;
          eraseMaskedArea: boolean;
          overlaySvg: string;
          summary: string;
        };
      } | null;

      if (!resp.ok || !payload?.ok || !payload.idea) {
        throw new Error(payload?.message || 'AI could not apply this edit idea.');
      }

      pushUndoSnapshot();
      const idea = payload.idea;

      if (idea.eraseMaskedArea && hasSelectionMask && mc) {
        runOnionPeelEraseOnCanvas(wc, mc, {
          sampleDirections: ['all'],
          featherRadiusPx: 8,
          textureGrain: 0.08
        });
        clearSelectionMask();
      }

      const w = wc.width;
      const h = wc.height;
      const temp = document.createElement('canvas');
      temp.width = w;
      temp.height = h;
      const tctx = temp.getContext('2d');
      const wctx = wc.getContext('2d', { willReadFrequently: true });
      if (!tctx || !wctx) throw new Error('Canvas unavailable');

      tctx.drawImage(wc, 0, 0);

      // Apply CSS-grade tone & color filter pass cleanly
      const brightness = clamp(1 + idea.brightnessDelta, 0.4, 1.7);
      const contrast = clamp(1 + idea.contrastDelta, 0.4, 1.7);
      const saturate = clamp(1 + idea.saturationDelta, 0.1, 2.2);
      const hue = Math.round(clamp(idea.hueRotateDeg, -180, 180));

      wctx.save();
      wctx.clearRect(0, 0, w, h);
      wctx.filter = `brightness(${brightness.toFixed(2)}) contrast(${contrast.toFixed(2)}) saturate(${saturate.toFixed(2)}) hue-rotate(${hue}deg)`;
      wctx.drawImage(temp, 0, 0);
      wctx.restore();

      // Warmth & Tint pass
      if (Math.abs(idea.warmthDelta) > 0.02 || (idea.tintHex && idea.tintOpacity > 0.01)) {
        const imgData = wctx.getImageData(0, 0, w, h);
        const data = imgData.data;
        const tintRgb = idea.tintHex ? hexToRgb(idea.tintHex) : null;
        const tintOp = idea.tintOpacity;
        const warmShift = idea.warmthDelta * 55;
        for (let i = 0; i < w * h; i++) {
          const p = i * 4;
          let r = data[p] + warmShift;
          let g = data[p + 1] + warmShift * 0.2;
          let b = data[p + 2] - warmShift;
          if (tintRgb && tintOp > 0) {
            r = r * (1 - tintOp) + tintRgb.r * tintOp;
            g = g * (1 - tintOp) + tintRgb.g * tintOp;
            b = b * (1 - tintOp) + tintRgb.b * tintOp;
          }
          data[p] = clamp(Math.round(r), 0, 255);
          data[p + 1] = clamp(Math.round(g), 0, 255);
          data[p + 2] = clamp(Math.round(b), 0, 255);
        }
        wctx.putImageData(imgData, 0, 0);
      }

      // Radial vignette
      if (idea.vignetteStrength > 0.02) {
        const grad = wctx.createRadialGradient(
          w / 2,
          h / 2,
          Math.min(w, h) * 0.25,
          w / 2,
          h / 2,
          Math.max(w, h) * 0.72
        );
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(0,0,0,${clamp(idea.vignetteStrength, 0, 0.85).toFixed(2)})`);
        wctx.fillStyle = grad;
        wctx.fillRect(0, 0, w, h);
      }

      // Optional safe SVG overlay
      if (idea.overlaySvg) {
        await new Promise<void>((resolve) => {
          const svgBlob = new Blob([idea.overlaySvg], { type: 'image/svg+xml;charset=utf-8' });
          const url = URL.createObjectURL(svgBlob);
          const svgImg = new window.Image();
          svgImg.onload = () => {
            wctx.drawImage(svgImg, 0, 0, w, h);
            URL.revokeObjectURL(url);
            resolve();
          };
          svgImg.onerror = () => {
            URL.revokeObjectURL(url);
            resolve();
          };
          svgImg.src = url;
        });
      }

      setWorkingVersion((v) => v + 1);
      setStatusMessage({ text: idea.summary || 'Idea applied.', tone: 'info' });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Could not apply AI idea.',
        tone: 'error'
      });
    } finally {
      setAiBusyLabel(null);
    }
  };

  // Pointer handlers for stage
  const startStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isLoadingImage || loadError || aiBusyLabel || isSaving) return;
    if (toolMode === 'select' || toolMode === 'color') {
      const pt = clientPointToWorkingPixel(e.clientX, e.clientY);
      if (!pt) return;
      e.preventDefault();
      e.stopPropagation();
      if (toolMode === 'color') {
        pushUndoSnapshot();
      }
      isPaintingRef.current = true;
      lastBrushPtRef.current = pt;
      drawBrushAt(pt, null, toolMode);
      return;
    }

    // Crop mode -> pan image
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      initPanX: panX,
      initPanY: panY
    };
  };

  const startHandleDrag = (
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      kind: 'handle',
      handle,
      startX: e.clientX,
      startY: e.clientY,
      initCrop: { ...cropRect }
    };
  };

  useEffect(() => {
    if (!isOpen) return;
    const onPointerMove = (e: PointerEvent) => {
      if (isPaintingRef.current && (toolMode === 'select' || toolMode === 'color')) {
        const pt = clientPointToWorkingPixel(e.clientX, e.clientY);
        if (pt) {
          drawBrushAt(pt, lastBrushPtRef.current, toolMode);
          lastBrushPtRef.current = pt;
        }
        return;
      }

      const drag = dragRef.current;
      if (!drag) return;
      const dx = (e.clientX - drag.startX) / Math.max(100, stageSize.w);
      const dy = (e.clientY - drag.startY) / Math.max(100, stageSize.h);

      if (drag.kind === 'pan') {
        setPanX(clamp(drag.initPanX + dx, -0.95, 0.95));
        setPanY(clamp(drag.initPanY + dy, -0.95, 0.95));
        return;
      }

      // Free-form resize (no aspect locks)
      const { handle, initCrop } = drag;
      const minSize = 0.12;
      let left = initCrop.x;
      let top = initCrop.y;
      let right = initCrop.x + initCrop.w;
      let bottom = initCrop.y + initCrop.h;

      if (handle.includes('w')) left = clamp(initCrop.x + dx, 0.02, right - minSize);
      if (handle.includes('e')) right = clamp(initCrop.x + initCrop.w + dx, left + minSize, 0.98);
      if (handle.includes('n')) top = clamp(initCrop.y + dy, 0.02, bottom - minSize);
      if (handle.includes('s')) bottom = clamp(initCrop.y + initCrop.h + dy, top + minSize, 0.98);

      setCropRect({
        x: left,
        y: top,
        w: Math.max(minSize, right - left),
        h: Math.max(minSize, bottom - top)
      });
    };

    const onPointerUp = () => {
      dragRef.current = null;
      isPaintingRef.current = false;
      lastBrushPtRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [isOpen, stageSize, toolMode, clientPointToWorkingPixel, drawBrushAt]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving && !aiBusyLabel) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, aiBusyLabel, onCancel]);

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((prev) => clamp(Number((prev + step).toFixed(2)), 0.75, 4.5));
  };

  const handleApplyCrop = async () => {
    if (!workingCanvasRef.current || isSaving || aiBusyLabel) return;
    setIsSaving(true);
    try {
      const outCanvas = document.createElement('canvas');
      const ok = renderCropToCanvas(outCanvas, 820);
      if (!ok) throw new Error('Could not export image.');
      const dataUrl = outCanvas.toDataURL('image/jpeg', 0.88);
      await onApply(dataUrl);
    } catch {
      setStatusMessage({
        text: 'Failed to export edited image. Try uploading the image from device storage.',
        tone: 'error'
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const cropPx = {
    left: cropRect.x * stageSize.w,
    top: cropRect.y * stageSize.h,
    width: cropRect.w * stageSize.w,
    height: cropRect.h * stageSize.h
  };

  const rotNorm = ((rotationDeg % 360) + 360) % 360;
  const isSwapped = rotNorm === 90 || rotNorm === 270;
  const elW = isSwapped ? imageBox.h : imageBox.w;
  const elH = isSwapped ? imageBox.w : imageBox.h;
  const cx = imageBox.x + imageBox.w / 2;
  const cy = imageBox.y + imageBox.h / 2;

  return createPortal(
    <div
      data-modal="true"
      data-modal-root="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving && !aiBusyLabel) onCancel();
      }}
      className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black p-2 sm:p-4 overflow-y-auto overscroll-contain select-none"
    >
      {/* Gemini-Inspired Obsidian Solid Liquid-Glass Editor Shell */}
      <div
        data-modal-card="true"
        className="relative w-full max-w-6xl rounded-[28px] bg-[#06070A] border border-white/[0.14] shadow-[0_30px_90px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.12)] text-white overflow-hidden flex flex-col max-h-[94dvh]"
      >
        {/* Crisp Top Header Bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.10] bg-[#0A0C12] flex items-center justify-between gap-3 shrink-0 shadow-[inset_0_-1px_0_rgba(255,255,255,0.04)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-white/[0.08] border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] text-sky-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate tracking-tight">
                {title}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                Free crop · Select area &amp; AI erase · Color brush · Describe ideas
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={undoStack.length === 0 || isSaving || Boolean(aiBusyLabel)}
              onClick={handleUndo}
              title="Undo last edit"
              className="no-liquid h-9 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.14] text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Undo</span>
            </button>
            <button
              type="button"
              disabled={!workingPreviewUrl || isSaving || Boolean(aiBusyLabel)}
              onClick={handleResetAll}
              className="no-liquid h-9 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.14] text-xs font-semibold text-zinc-200 cursor-pointer disabled:opacity-40 transition"
            >
              Reset
            </button>
            <button
              type="button"
              disabled={isSaving || Boolean(aiBusyLabel)}
              onClick={onCancel}
              aria-label="Close photo editor"
              className="no-liquid w-9 h-9 rounded-full bg-white/[0.08] hover:bg-rose-600 border border-white/[0.14] text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Studio Split: Left Gemini Controls + Right Image Stage */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-4 sm:gap-5 bg-black">
          {/* LEFT PANEL — Gemini Edit Controls */}
          <div className="flex flex-col gap-3.5 order-2 lg:order-1">
            {/* Solid Liquid Glass Mode Selector */}
            <div className="rounded-[22px] bg-[#0B0D12] border border-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.10)] p-1.5 grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'crop', label: 'Free Crop', icon: CropIcon },
                  { id: 'select', label: 'Select Area', icon: Highlighter },
                  { id: 'color', label: 'Color', icon: Paintbrush }
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = toolMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setToolMode(tab.id)}
                    className={`no-liquid h-9 px-2 rounded-[16px] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                      active
                        ? 'bg-white text-black shadow-sm'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.07]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* 1. Select the area + AI Erase */}
            <div className="rounded-[22px] bg-[#0B0D12] border border-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.10)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-white flex items-center gap-1.5">
                  <Highlighter className="w-3.5 h-3.5 text-rose-400" />
                  <span>Select the area</span>
                </span>
                {hasSelectionMask && (
                  <button
                    type="button"
                    onClick={clearSelectionMask}
                    className="no-liquid text-[11px] font-semibold text-zinc-400 hover:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setToolMode('select')}
                  className={`no-liquid flex-1 h-9 px-3 rounded-xl text-xs font-semibold border cursor-pointer transition inline-flex items-center justify-center gap-1.5 ${
                    toolMode === 'select'
                      ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                      : 'bg-white/[0.06] hover:bg-white/[0.10] border-white/[0.12] text-zinc-200'
                  }`}
                >
                  <Highlighter className="w-3.5 h-3.5" />
                  <span>{toolMode === 'select' ? 'Painting Selection' : 'Paint Mask'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2.5 text-[11px] text-zinc-400">
                <span className="shrink-0">Brush</span>
                <input
                  type="range"
                  min={8}
                  max={72}
                  step={2}
                  value={brushSize}
                  onChange={(e) => setBrushSize(Number(e.target.value))}
                  aria-label="Brush size"
                  className="flex-1 accent-sky-400 cursor-pointer"
                />
                <span className="w-9 text-right font-mono tabular-nums text-zinc-300">
                  {brushSize}px
                </span>
              </div>

              <button
                type="button"
                disabled={!hasSelectionMask || !workingPreviewUrl || Boolean(aiBusyLabel) || isSaving}
                onClick={handleAiEraseSelection}
                className="no-liquid w-full h-10 px-3.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:brightness-110 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 transition shadow-[0_8px_20px_-8px_rgba(244,63,94,0.6)]"
              >
                {aiBusyLabel?.includes('Erasing') ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Eraser className="w-3.5 h-3.5" />
                )}
                <span>Erase Selected Area (AI)</span>
              </button>
            </div>

            {/* 2. Color the image */}
            <div className="rounded-[22px] bg-[#0B0D12] border border-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.10)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-wide text-white flex items-center gap-1.5">
                  <Paintbrush className="w-3.5 h-3.5 text-sky-400" />
                  <span>Color the image</span>
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-300 cursor-pointer">
                  <span>{selectedColor.toUpperCase()}</span>
                  <input
                    type="color"
                    value={selectedColor}
                    onChange={(e) => setSelectedColor(e.target.value)}
                    aria-label="Custom paint color"
                    className="w-5 h-5 rounded-md border border-white/25 bg-transparent cursor-pointer"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-1.5">
                {COLOR_SWATCHES.map((swatch) => {
                  const isSel = selectedColor.toLowerCase() === swatch.toLowerCase();
                  return (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setSelectedColor(swatch)}
                      aria-label={`Select color ${swatch}`}
                      style={{ backgroundColor: swatch }}
                      className={`no-liquid w-7 h-7 rounded-full cursor-pointer transition-transform ${
                        isSel
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0B0D12] scale-110'
                          : 'border border-white/25 hover:scale-105'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setToolMode('color')}
                  className={`no-liquid h-9 px-2.5 rounded-xl text-xs font-semibold border cursor-pointer transition inline-flex items-center justify-center gap-1.5 ${
                    toolMode === 'color'
                      ? 'bg-sky-500/25 border-sky-400/60 text-sky-200'
                      : 'bg-white/[0.06] hover:bg-white/[0.10] border-white/[0.12] text-zinc-200'
                  }`}
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  <span>Color Brush</span>
                </button>
                <button
                  type="button"
                  disabled={!workingPreviewUrl || Boolean(aiBusyLabel) || isSaving}
                  onClick={handleAiRecolor}
                  className="no-liquid h-9 px-2.5 rounded-xl bg-white/[0.09] hover:bg-white/[0.15] border border-white/[0.16] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition"
                >
                  <Wand2 className="w-3.5 h-3.5 text-sky-400" />
                  <span>AI Recolor</span>
                </button>
              </div>
            </div>

            {/* 3. Describe your ideas */}
            <div className="rounded-[22px] bg-[#0B0D12] border border-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.10)] p-4 space-y-2.5">
              <span className="text-xs font-bold tracking-wide text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>Describe your ideas</span>
              </span>
              <textarea
                rows={2}
                value={ideaPrompt}
                onChange={(e) => setIdeaPrompt(e.target.value)}
                placeholder="e.g., Brighten cleanly, warm studio lighting, or erase painted mark..."
                className="w-full rounded-xl bg-black border border-white/[0.14] focus:border-sky-400/70 focus:outline-none px-3 py-2 text-xs text-white placeholder:text-zinc-500 resize-none"
              />
              <button
                type="button"
                disabled={!ideaPrompt.trim() || !workingPreviewUrl || Boolean(aiBusyLabel) || isSaving}
                onClick={handleApplyAiIdea}
                className="no-liquid w-full h-9 px-3.5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-110 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition"
              >
                {aiBusyLabel?.includes('editing') ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Apply Idea</span>
              </button>
            </div>

            {statusMessage && (
              <div
                className={`rounded-xl px-3.5 py-2 text-xs border ${
                  statusMessage.tone === 'error'
                    ? 'bg-rose-950/70 border-rose-500/40 text-rose-200'
                    : 'bg-white/[0.06] border-white/[0.14] text-sky-200'
                }`}
              >
                {statusMessage.text}
              </div>
            )}
          </div>

          {/* RIGHT STAGE — Interactive Photo Canvas */}
          <div className="flex flex-col gap-3 min-w-0 order-1 lg:order-2">
            <div
              ref={stageRef}
              onWheel={handleStageWheel}
              className="relative w-full h-[320px] sm:h-[440px] lg:h-[480px] rounded-[24px] overflow-hidden bg-black border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] touch-none"
            >
              {isLoadingImage ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-zinc-300">
                  <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
                  <span className="text-xs font-medium">Loading photo into Gemini studio...</span>
                </div>
              ) : loadError ? (
                <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
                  <p className="text-xs sm:text-sm text-rose-300 max-w-sm">{loadError}</p>
                </div>
              ) : workingPreviewUrl ? (
                <>
                  {/* Main Interactive Surface */}
                  <div
                    onPointerDown={startStagePointerDown}
                    className={`absolute inset-0 ${
                      toolMode === 'crop'
                        ? 'cursor-grab active:cursor-grabbing'
                        : 'cursor-crosshair'
                    }`}
                  >
                    <img
                      src={workingPreviewUrl}
                      alt="Edited studio photo"
                      draggable={false}
                      style={{
                        position: 'absolute',
                        left: `${cx - elW / 2}px`,
                        top: `${cy - elH / 2}px`,
                        width: `${elW}px`,
                        height: `${elH}px`,
                        transform: `rotate(${rotationDeg}deg) scaleX(${flipH ? -1 : 1})`,
                        transformOrigin: 'center center',
                        maxWidth: 'none',
                        maxHeight: 'none',
                        pointerEvents: 'none'
                      }}
                    />

                    {maskPreviewUrl && (
                      <img
                        src={maskPreviewUrl}
                        alt=""
                        aria-hidden="true"
                        draggable={false}
                        style={{
                          position: 'absolute',
                          left: `${cx - elW / 2}px`,
                          top: `${cy - elH / 2}px`,
                          width: `${elW}px`,
                          height: `${elH}px`,
                          transform: `rotate(${rotationDeg}deg) scaleX(${flipH ? -1 : 1})`,
                          transformOrigin: 'center center',
                          maxWidth: 'none',
                          maxHeight: 'none',
                          pointerEvents: 'none'
                        }}
                      />
                    )}
                  </div>

                  {/* Outer Dimming Mask + Free Crop Frame (active in Crop Mode) */}
                  {toolMode === 'crop' && (
                    <>
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.72)',
                          left: `${cropPx.left}px`,
                          top: `${cropPx.top}px`,
                          width: `${cropPx.width}px`,
                          height: `${cropPx.height}px`
                        }}
                      />

                      <div
                        onPointerDown={startStagePointerDown}
                        style={{
                          left: `${cropPx.left}px`,
                          top: `${cropPx.top}px`,
                          width: `${cropPx.width}px`,
                          height: `${cropPx.height}px`
                        }}
                        className="absolute border-2 border-white shadow-[0_0_0_1px_rgba(255,255,255,0.2)] cursor-move"
                      >
                        {showGrid && (
                          <div className="pointer-events-none absolute inset-0">
                            <div className="absolute inset-y-0 left-1/3 w-px bg-white/30" />
                            <div className="absolute inset-y-0 left-2/3 w-px bg-white/30" />
                            <div className="absolute inset-x-0 top-1/3 h-px bg-white/30" />
                            <div className="absolute inset-x-0 top-2/3 h-px bg-white/30" />
                          </div>
                        )}

                        {(
                          [
                            { id: 'nw', cls: '-top-2 -left-2 cursor-nwse-resize' },
                            { id: 'n', cls: '-top-2 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                            { id: 'ne', cls: '-top-2 -right-2 cursor-nesw-resize' },
                            { id: 'e', cls: 'top-1/2 -right-2 -translate-y-1/2 cursor-ew-resize' },
                            { id: 'se', cls: '-bottom-2 -right-2 cursor-nwse-resize' },
                            { id: 's', cls: '-bottom-2 left-1/2 -translate-x-1/2 cursor-ns-resize' },
                            { id: 'sw', cls: '-bottom-2 -left-2 cursor-nesw-resize' },
                            { id: 'w', cls: 'top-1/2 -left-2 -translate-y-1/2 cursor-ew-resize' }
                          ] as const
                        ).map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            aria-label={`Resize ${h.id}`}
                            onPointerDown={(e) => startHandleDrag(h.id, e)}
                            className={`no-liquid absolute ${h.cls} w-4 h-4 rounded-full bg-white border-2 border-sky-500 shadow-md z-20 touch-none`}
                          />
                        ))}
                      </div>
                    </>
                  )}

                  {aiBusyLabel && (
                    <div className="absolute inset-0 z-30 bg-black/70 flex flex-col items-center justify-center gap-2 text-white">
                      <Loader2 className="w-7 h-7 animate-spin text-sky-400" />
                      <span className="text-xs font-semibold">{aiBusyLabel}</span>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {/* Bottom Framing Toolbar + Save Actions */}
            <div className="rounded-[22px] bg-[#0B0D12] border border-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.10)] p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                <button
                  type="button"
                  onClick={() => setZoom((z) => clamp(Number((z - 0.15).toFixed(2)), 0.75, 4.5))}
                  aria-label="Zoom out"
                  className="no-liquid w-8 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-zinc-200 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <input
                  type="range"
                  min={0.75}
                  max={4.5}
                  step={0.02}
                  value={zoom}
                  onChange={(e) => setZoom(parseFloat(e.target.value))}
                  aria-label="Zoom level"
                  className="flex-1 accent-sky-400 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setZoom((z) => clamp(Number((z + 0.15).toFixed(2)), 0.75, 4.5))}
                  aria-label="Zoom in"
                  className="no-liquid w-8 h-8 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-zinc-200 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono text-zinc-300 tabular-nums w-11 text-right shrink-0">
                  {zoom.toFixed(1)}x
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotationDeg((r) => (r - 90) % 360)}
                  title="Rotate left"
                  className="no-liquid h-8 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-zinc-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>-90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRotationDeg((r) => (r + 90) % 360)}
                  title="Rotate right"
                  className="no-liquid h-8 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-zinc-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>+90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFlipH((f) => !f)}
                  title="Flip horizontal"
                  className={`no-liquid h-8 px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                    flipH
                      ? 'bg-sky-500 text-white border-sky-400'
                      : 'bg-white/[0.07] hover:bg-white/[0.13] border-white/[0.1] text-zinc-200'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  title="Toggle grid"
                  className={`no-liquid h-8 px-2.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                    showGrid
                      ? 'bg-sky-500 text-white border-sky-400'
                      : 'bg-white/[0.07] hover:bg-white/[0.13] border-white/[0.1] text-zinc-200'
                  }`}
                >
                  <Grid3X3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!workingPreviewUrl || isSaving}
                  onClick={handleAutoTrimBlackBars}
                  title="Auto-trim black borders"
                  className="no-liquid h-8 px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Trim Bars</span>
                </button>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  disabled={isSaving || Boolean(aiBusyLabel)}
                  onClick={onCancel}
                  className="no-liquid h-9 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-zinc-200 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!workingPreviewUrl || isLoadingImage || isSaving || Boolean(aiBusyLabel)}
                  onClick={handleApplyCrop}
                  className="no-liquid h-9 px-5 rounded-xl bg-white text-black hover:bg-zinc-200 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap shadow-md"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>{isSaving ? 'Saving...' : 'Apply & Save'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
