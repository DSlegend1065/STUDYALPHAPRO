import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveOptimizedImageSources } from '../assets/mpsGlassAssets';
import {
  ensureFolderDpCached,
  getCachedFolderDpUrlSync,
  invalidateCachedFolderDpUrl,
  isImageWarmInMemory,
  markImageWarmInMemory,
  subscribeCachedFolderDp
} from '../utils/imagePreloader';

interface ProgressiveFolderImageProps {
  src: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  fallbackSrc?: string;
  priority?: 'auto' | 'high' | 'low';
  objectFit?: 'cover' | 'contain';
  imgStyle?: React.CSSProperties;
  onAllFailed?: () => void;
}

export const DefaultFolderIcon: React.FC<{
  className?: string;
  iconClassName?: string;
}> = ({
  className = 'w-full h-full flex items-center justify-center bg-[#EFF6FF] dark:bg-slate-800/85',
  iconClassName = 'w-9 h-8 sm:w-11 sm:h-9'
}) => (
  <div className={className} aria-hidden="true">
    <svg viewBox="0 0 36 32" className={`${iconClassName} block drop-shadow-[0_2px_6px_rgba(232,190,66,0.28)]`}>
      <path
        d="M2 6C2 3.79 3.79 2 6 2H13.2C14.26 2 15.28 2.42 16.03 3.17L18.2 5.34C18.67 5.81 19.31 6.08 19.98 6.08H30C32.21 6.08 34 7.87 34 10.08V12H2V6Z"
        fill="#E8BE42"
      />
      <rect x="2" y="8" width="32" height="22" rx="3.5" fill="#F5D55C" />
    </svg>
  </div>
);

/**
 * Ultra-Speed Zero-Delay Folder & DP Image Renderer
 * Serves IndexedDB-cached folder DPs synchronously from in-memory blob URLs on revisits,
 * and falls back cleanly to compact AVIF/WebP <picture> variants on first visit.
 */
const ProgressiveFolderImageInner: React.FC<ProgressiveFolderImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover object-center',
  wrapperClassName = 'relative w-full h-full overflow-hidden',
  fallbackSrc,
  priority = 'auto',
  imgStyle,
  onAllFailed
}) => {
  const cleanInitialSrc = (src || '').trim();
  const imgRef = useRef<HTMLImageElement | null>(null);
  const loadedFromNetworkRef = useRef<boolean>(false);
  const [activeSrc, setActiveSrc] = useState<string>(cleanInitialSrc);
  const [cachedBlobUrl, setCachedBlobUrl] = useState<string | null>(() =>
    cleanInitialSrc ? getCachedFolderDpUrlSync(cleanInitialSrc) : null
  );
  const [blobFailed, setBlobFailed] = useState<boolean>(false);
  const [disableModernVariants, setDisableModernVariants] = useState<boolean>(false);
  const [fallbackTried, setFallbackTried] = useState<boolean>(false);
  const [failedCompletely, setFailedCompletely] = useState<boolean>(!cleanInitialSrc);

  const activeBlobUrl = !blobFailed ? cachedBlobUrl : null;
  const isWarm = Boolean(activeBlobUrl) || (Boolean(activeSrc) && isImageWarmInMemory(activeSrc));
  const isEager = priority === 'high' || isWarm || activeSrc.startsWith('/');

  const handleImgRef = useCallback(
    (node: HTMLImageElement | null) => {
      imgRef.current = node;
      if (node && node.complete && node.naturalWidth > 0) {
        loadedFromNetworkRef.current = true;
        markImageWarmInMemory(activeSrc);
      }
    },
    [activeSrc]
  );

  useEffect(() => {
    const nextSrc = (src || '').trim();
    loadedFromNetworkRef.current = false;
    setActiveSrc(nextSrc);
    setCachedBlobUrl(nextSrc ? getCachedFolderDpUrlSync(nextSrc) : null);
    setBlobFailed(false);
    setDisableModernVariants(false);
    setFallbackTried(false);
    setFailedCompletely(!nextSrc);
    if (nextSrc && isImageWarmInMemory(nextSrc)) {
      markImageWarmInMemory(nextSrc);
    }
  }, [src]);

  useEffect(() => {
    if (blobFailed || !activeSrc) return;
    const syncHit = getCachedFolderDpUrlSync(activeSrc);
    if (syncHit) {
      setCachedBlobUrl(syncHit);
      return;
    }
    return subscribeCachedFolderDp(activeSrc, (blobUrl) => {
      if (!loadedFromNetworkRef.current) {
        setCachedBlobUrl(blobUrl);
      }
    });
  }, [activeSrc, blobFailed]);

  const sources = useMemo(() => resolveOptimizedImageSources(activeSrc), [activeSrc]);
  const hasModernVariants = Boolean(!disableModernVariants && (sources.avif || sources.webp));

  const handleBlobError = () => {
    invalidateCachedFolderDpUrl(activeSrc);
    setBlobFailed(true);
    setCachedBlobUrl(null);
  };

  const handleImageError = () => {
    // First fallback: if AVIF/WebP <source> failed to load or decode, drop <picture> variants and load the original image directly
    if (hasModernVariants) {
      setDisableModernVariants(true);
      return;
    }
    if (!fallbackTried && fallbackSrc && fallbackSrc !== activeSrc) {
      setFallbackTried(true);
      setDisableModernVariants(true);
      setBlobFailed(false);
      setCachedBlobUrl(getCachedFolderDpUrlSync(fallbackSrc));
      setActiveSrc(fallbackSrc);
      return;
    }
    setFailedCompletely(true);
    if (onAllFailed) onAllFailed();
  };

  const handleImageLoad = () => {
    loadedFromNetworkRef.current = true;
    markImageWarmInMemory(activeSrc);
    // Quietly persist any newly loaded same-origin folder DP into IndexedDB for next visit
    if (
      !activeBlobUrl &&
      activeSrc.startsWith('/') &&
      !getCachedFolderDpUrlSync(activeSrc)
    ) {
      void ensureFolderDpCached(activeSrc, false);
    }
  };

  if (failedCompletely || !activeSrc) {
    return (
      <div className={wrapperClassName} aria-label={alt}>
        <DefaultFolderIcon />
      </div>
    );
  }

  return (
    <div
      className={`${wrapperClassName} bg-gradient-to-br from-slate-200/50 to-slate-300/40 dark:from-zinc-900 dark:to-zinc-800/80`}
    >
      {activeBlobUrl ? (
        <img
          ref={handleImgRef}
          src={activeBlobUrl}
          alt={alt}
          draggable={false}
          loading="eager"
          decoding={priority === 'high' ? 'sync' : 'async'}
          {...({
            fetchpriority: 'high'
          } as React.ImgHTMLAttributes<HTMLImageElement>)}
          referrerPolicy="no-referrer"
          onLoad={handleImageLoad}
          onError={handleBlobError}
          style={{
            WebkitUserSelect: 'none',
            userSelect: 'none',
            WebkitTouchCallout: 'none',
            touchAction: 'pan-x pan-y',
            ...imgStyle
          }}
          className={`block pointer-events-none select-none ${className}`}
        />
      ) : hasModernVariants ? (
        <picture className="block w-full h-full">
          {sources.avif && <source type="image/avif" srcSet={sources.avif} />}
          {sources.webp && <source type="image/webp" srcSet={sources.webp} />}
          <img
            ref={handleImgRef}
            src={sources.fallback}
            alt={alt}
            draggable={false}
            loading={isEager ? 'eager' : 'lazy'}
            decoding={priority === 'high' ? 'sync' : 'async'}
            {...({
              fetchpriority: priority === 'high' || isWarm ? 'high' : priority
            } as React.ImgHTMLAttributes<HTMLImageElement>)}
            referrerPolicy="no-referrer"
            onLoad={handleImageLoad}
            onError={handleImageError}
            style={{
              WebkitUserSelect: 'none',
              userSelect: 'none',
              WebkitTouchCallout: 'none',
              touchAction: 'pan-x pan-y',
              ...imgStyle
            }}
            className={`block pointer-events-none select-none ${className}`}
          />
        </picture>
      ) : (
        <img
          ref={handleImgRef}
          src={sources.fallback || activeSrc}
          alt={alt}
          draggable={false}
          loading={isEager ? 'eager' : 'lazy'}
          decoding={priority === 'high' ? 'sync' : 'async'}
          {...({
            fetchpriority: priority === 'high' || isWarm ? 'high' : priority
          } as React.ImgHTMLAttributes<HTMLImageElement>)}
          referrerPolicy="no-referrer"
          onLoad={handleImageLoad}
          onError={handleImageError}
          style={{
            WebkitUserSelect: 'none',
            userSelect: 'none',
            WebkitTouchCallout: 'none',
            touchAction: 'pan-x pan-y',
            ...imgStyle
          }}
          className={`block pointer-events-none select-none ${className}`}
        />
      )}
    </div>
  );
};

export const ProgressiveFolderImage = React.memo(ProgressiveFolderImageInner);
