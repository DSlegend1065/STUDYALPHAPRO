import React, { useEffect, useRef, useState } from 'react';

declare global {
  interface Window {
    adsbygoogle?: unknown[];
  }
}

const ADSENSE_CLIENT = 'ca-pub-8507188004147251';
const ADSENSE_SLOT = '3147155351';
const ADSENSE_SCRIPT_SRC = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;

let adSenseScriptPromise: Promise<boolean> | null = null;

function ensureAdSenseScriptLoaded(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src^="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]`
  );
  if (existing) {
    if (existing.dataset.loaded === '1' || Array.isArray(window.adsbygoogle)) {
      return Promise.resolve(true);
    }
    if (adSenseScriptPromise) return adSenseScriptPromise;
  }

  if (adSenseScriptPromise) return adSenseScriptPromise;

  adSenseScriptPromise = new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = ADSENSE_SCRIPT_SRC;
    script.crossOrigin = 'anonymous';
    script.dataset.lectureOnlyAdsense = '1';
    script.onload = () => {
      script.dataset.loaded = '1';
      resolve(true);
    };
    script.onerror = () => {
      adSenseScriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return adSenseScriptPromise;
}

interface LectureAdBannerProps {
  materialId: string;
}

export const LectureAdBanner: React.FC<LectureAdBannerProps> = ({ materialId }) => {
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedKeyRef = useRef<string>('');
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    setHidden(false);
    let cancelled = false;
    let observer: MutationObserver | null = null;

    void ensureAdSenseScriptLoaded().then((loaded) => {
      if (cancelled || !loaded) {
        if (!cancelled) setHidden(true);
        return;
      }

      const insEl = insRef.current;
      if (!insEl) return;

      const mountKey = `${materialId}-${ADSENSE_SLOT}`;
      if (
        pushedKeyRef.current === mountKey ||
        insEl.getAttribute('data-adsbygoogle-status') === 'done'
      ) {
        return;
      }

      observer = new MutationObserver(() => {
        const status = insEl.getAttribute('data-ad-status');
        if (status === 'unfilled') {
          setHidden(true);
        }
      });
      observer.observe(insEl, { attributes: true, attributeFilter: ['data-ad-status'] });

      try {
        window.adsbygoogle = window.adsbygoogle || [];
        window.adsbygoogle.push({});
        pushedKeyRef.current = mountKey;
      } catch {
        setHidden(true);
      }
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [materialId]);

  if (hidden) return null;

  return (
    <aside
      aria-label="Advertisement"
      className="w-full max-w-5xl mx-auto px-3 sm:px-5 pt-1 pb-5"
    >
      <div className="w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 overflow-hidden">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/40">
          Advertisement
        </p>
        <div className="w-full min-h-[60px] flex items-center justify-center overflow-hidden">
          <ins
            key={materialId}
            ref={insRef}
            className="adsbygoogle block w-full"
            data-ad-client={ADSENSE_CLIENT}
            data-ad-slot={ADSENSE_SLOT}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        </div>
      </div>
    </aside>
  );
};
