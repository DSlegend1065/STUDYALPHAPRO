import React, { Suspense, useState, useEffect, useRef } from 'react';
import { MotionConfig } from 'framer-motion';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { StudyProvider, useStudy } from './context/StudyContext';
import { MotionBlurProvider, emitCrispBlurTransition } from './context/MotionBlurContext';
import {
  initSilentBackgroundOptimizer,
  runSilentRuntimeOptimization
} from './services/backgroundOptimizerService';
import {
  hasCourseProgressHistory,
  schedulePredictiveVideoPreload
} from './services/predictiveVideoPreloader';
import { Header, MainNavTab } from './components/Header';
import { HomePage, BatchViewId } from './pages/HomePage';
import { LightsOutOverlay } from './components/LightsOutOverlay';
import { TelegramModal } from './components/TelegramModal';
import { AppLoadingScreen } from './components/AppLoadingScreen';
import {
  GlobalPageTransitionOverlay,
  PageLoadingScreen
} from './components/PageTransitionLoader';
import { ModeSwitchWelcomeOverlay } from './components/WelcomeBootOnboarding';
import { AdminPinModal } from './components/AdminPinModal';
import { DeviceIdentityOnboardingModal } from './components/DeviceIdentityOnboardingModal';
import { ProxyBlockedOverlay } from './components/ProxyBlockedOverlay';
import { evaluateDeviceIdentityAndProxy } from './services/deviceIdentityGuard';
import {
  markDeviceWelcomeAnimationsSeen
} from './services/authAndDeviceService';

const AdminPortalPage = lazyWithRetry(() =>
  import('./pages/AdminPortalPage').then((m) => ({ default: m.AdminPortalPage }))
);
const SupportPage = lazyWithRetry(() =>
  import('./pages/SupportPage').then((m) => ({ default: m.SupportPage }))
);
const LecturePlayerModal = lazyWithRetry(() =>
  import('./components/LecturePlayerModal').then((m) => ({ default: m.LecturePlayerModal }))
);
const StudyPhotoPreviewModal = lazyWithRetry(() =>
  import('./components/StudyPhotoPreviewModal').then((m) => ({ default: m.StudyPhotoPreviewModal }))
);
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AmbientSmokeBackground } from './components/AmbientSmokeBackground';
import { LivingBottomBubble } from './components/LivingBottomBubble';
import { StudyMaterialMemeWidget } from './components/StudyMaterialMemeWidget';
import { OfflineStatusIndicator } from './components/OfflineStatusIndicator';
import {
  detectAndApplyDeviceOptimizations,
  initLiquidGlassRefractionTracker
} from './utils/deviceAdapter';
import { warmUpAllFolderDps } from './utils/imagePreloader';
import { playSound } from './utils/soundAndHaptics';
import { resetModalSavedScrollPosition } from './utils/useModalScrollLock';
import { PowerOff, ShieldCheck } from 'lucide-react';
import { AppToastStack } from './components/AppToastStack';
import { NewYearConfettiOverlay } from './components/NewYearCelebration';
import { LiveNotificationPermissionPrompt } from './components/LiveNotificationPermissionPrompt';
const NAV_TREE_STORAGE_KEY = 'sapro_nav_tree_state_v1';
const NAV_SCROLL_STORAGE_KEY = 'sapro_nav_scroll_positions_v1';
const INTRO_PLAYED_SESSION_KEY = 'sapro_intro_played_this_session_v1';
const INTRO_SEEN_PERSISTENT_KEY = 'sapro_intro_seen_before_v1';

function hasPlayedIntroThisSession(): boolean {
  try {
    if (sessionStorage.getItem(INTRO_PLAYED_SESSION_KEY) === '1') return true;
    if (localStorage.getItem(INTRO_SEEN_PERSISTENT_KEY) === '1') return true;
    const cachedVault = localStorage.getItem('sapro_vault_v1');
    return Boolean(cachedVault && cachedVault.length > 20);
  } catch {
    return false;
  }
}

function markIntroPlayedThisSession(): void {
  try {
    sessionStorage.setItem(INTRO_PLAYED_SESSION_KEY, '1');
    localStorage.setItem(INTRO_SEEN_PERSISTENT_KEY, '1');
  } catch {}
}

interface CachedNavTreeState {
  activeNavTab?: MainNavTab;
  homeView?: BatchViewId;
  selectedSubjectId?: string | null;
  selectedSubFolderId?: string | null;
}

function readCachedNavTree(): CachedNavTreeState {
  try {
    const raw = sessionStorage.getItem(NAV_TREE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CachedNavTreeState;
    const rawView = (parsed.homeView || '').toLowerCase();
    const rawSub = (parsed.selectedSubjectId || '').toLowerCase();
    if (rawView === 'udaan_10' || rawSub.startsWith('udaan_')) {
      return {
        ...parsed,
        homeView: 'pw',
        selectedSubjectId: null,
        selectedSubFolderId: null
      };
    }
    return parsed;
  } catch {
    return {};
  }
}

function writeCachedNavTree(state: CachedNavTreeState): void {
  try {
    sessionStorage.setItem(NAV_TREE_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export function saveNavLevelScrollPosition(levelKey: string): void {
  try {
    const raw = sessionStorage.getItem(NAV_SCROLL_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[levelKey] = window.scrollY || 0;
    sessionStorage.setItem(NAV_SCROLL_STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export function restoreNavLevelScrollPosition(levelKey: string, fallbackTop = 0): void {
  try {
    const raw = sessionStorage.getItem(NAV_SCROLL_STORAGE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const savedY = typeof map[levelKey] === 'number' ? map[levelKey] : fallbackTop;
    window.requestAnimationFrame(() => {
      window.scrollTo({ top: savedY, left: 0, behavior: 'instant' });
    });
  } catch {
    window.scrollTo({ top: fallbackTop, left: 0, behavior: 'instant' });
  }
}

const MainAppContent: React.FC = () => {
  const {
    studyMaterials,
    customFolders,
    selectedSubjectId,
    setSelectedSubjectId,
    selectedSubFolderId,
    setSelectedSubFolderId,
    activePreviewMaterial,
    setActivePreviewMaterial,
    isAdmin,
    setIsAdmin,
    toasts,
    removeToast,
    authReady,
    onboardingRequired,
    uiMode,
    modeSwitchTransition,
    modeSwitchRequiresContinue,
    clearModeSwitchTransition,
    soundEnabled,
    lightsOutEnabled,
    setLightsOutEnabled,
    showToast,
    openFolderWithLoading
  } = useStudy();

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [bootStage, setBootStage] = useState<'loading' | 'welcome' | 'done'>(() =>
    hasPlayedIntroThisSession() ? 'done' : 'loading'
  );
  const [activeNavTab, setActiveNavTab] = useState<MainNavTab>(() => {
    const cached = readCachedNavTree();
    const savedTab = cached.activeNavTab as string | undefined;
    if (savedTab === 'support') {
      return savedTab;
    }
    return 'explore';
  });
  const [homeView, setHomeView] = useState<BatchViewId>(() => {
    const cached = readCachedNavTree();
    return cached.homeView || 'root';
  });
  const [isAdminPortalOpen, setIsAdminPortalOpen] = useState<boolean>(false);
  const [isAdminPinModalOpen, setIsAdminPinModalOpen] = useState<boolean>(false);
  const [lightsOutPinSource, setLightsOutPinSource] = useState<'button' | 'dial'>('button');
  const [preservePlayerFullscreen, setPreservePlayerFullscreen] = useState<boolean>(false);
  const [homeEnterPulse, setHomeEnterPulse] = useState<number>(0);
  const [identityState, setIdentityState] = useState<{
    checked: boolean;
    shouldPrompt: boolean;
    proxyBlocked: boolean;
    proxyReasons: string[];
  }>({
    checked: false,
    shouldPrompt: false,
    proxyBlocked: false,
    proxyReasons: []
  });
  const prevModeSwitchRef = useRef<typeof modeSwitchTransition>(modeSwitchTransition);
  const lectureDeepLinkHandledRef = useRef<boolean>(false);
  const preLectureUrlRef = useRef<string | null>(null);
  const defaultDocTitleRef = useRef<string | null>(null);
  const wasLectureOpenRef = useRef<boolean>(false);
  const enteredViaLectureDeepLinkRef = useRef<boolean>(false);

  // Run one-time device identity + anti-proxy evaluation
  useEffect(() => {
    let active = true;
    evaluateDeviceIdentityAndProxy()
      .then((res) => {
        if (!active) return;
        setIdentityState({
          checked: true,
          shouldPrompt: res.shouldPrompt,
          proxyBlocked: res.proxyBlocked,
          proxyReasons: res.proxyReasons
        });
      })
      .catch(() => {
        if (!active) return;
        setIdentityState((prev) => ({
          ...prev,
          checked: true
        }));
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRecheckProxy = async () => {
    const res = await evaluateDeviceIdentityAndProxy(true);
    setIdentityState({
      checked: true,
      shouldPrompt: res.shouldPrompt,
      proxyBlocked: res.proxyBlocked,
      proxyReasons: res.proxyReasons
    });
    if (!res.proxyBlocked) {
      showToast('Direct connection verified!', 'success');
    } else {
      showToast('Proxy or VPN is still active. Please disable it and try again.', 'error');
    }
  };

  // Restore cached selectedSubjectId and selectedSubFolderId on initial mount
  useEffect(() => {
    const cached = readCachedNavTree();
    if (cached.selectedSubjectId) {
      setSelectedSubjectId(cached.selectedSubjectId);
    }
    if (cached.selectedSubFolderId) {
      setSelectedSubFolderId(cached.selectedSubFolderId);
    }
  }, []);

  // Persist navigation tree state in sessionStorage for instant 0ms restoration
  useEffect(() => {
    writeCachedNavTree({
      activeNavTab,
      homeView,
      selectedSubjectId,
      selectedSubFolderId
    });
  }, [activeNavTab, homeView, selectedSubjectId, selectedSubFolderId]);

  useEffect(() => {
    detectAndApplyDeviceOptimizations();
    const warmTimer = window.setTimeout(() => {
      warmUpAllFolderDps();
    }, 350);
    const stopBgOptimizer = initSilentBackgroundOptimizer(uiMode);
    const stopGlassTracker = initLiquidGlassRefractionTracker();

    return () => {
      window.clearTimeout(warmTimer);
      stopBgOptimizer();
      stopGlassTracker();
    };
  }, []);

  useEffect(() => {
    if (onboardingRequired) {
      setIsLoading(false);
    }
  }, [onboardingRequired]);

  // Open direct /lecture/<id> or ?lecture=<id> links straight inside LecturePlayerModal
  useEffect(() => {
    if (lectureDeepLinkHandledRef.current || typeof window === 'undefined') return;
    if (lightsOutEnabled && !isAdmin) return;
    if (studyMaterials.length === 0) return;

    const pathMatch = window.location.pathname.match(/^\/lecture\/([^/]+)/);
    const searchLectureId = new URLSearchParams(window.location.search).get('lecture');
    const rawId = pathMatch?.[1] || searchLectureId || '';
    if (!rawId) {
      lectureDeepLinkHandledRef.current = true;
      return;
    }

    let decodedId = rawId;
    try {
      decodedId = decodeURIComponent(rawId);
    } catch {}

    const target = studyMaterials.find(
      (item) =>
        item.id === decodedId &&
        item.type !== 'photo' &&
        item.subFolderId !== 'photos'
    );

    if (!target) {
      return;
    }

    lectureDeepLinkHandledRef.current = true;
    enteredViaLectureDeepLinkRef.current = true;
    markIntroPlayedThisSession();
    markDeviceWelcomeAnimationsSeen();
    setBootStage('done');
    setIsLoading(false);
    setActiveNavTab('explore');
    setIsAdminPortalOpen(false);
    setIsTelegramModalOpen(false);
    setActivePreviewMaterial(target);
  }, [studyMaterials, lightsOutEnabled, isAdmin, setActivePreviewMaterial]);

  // Open lecture directly when user clicks "Watch Lecture" banner or a native browser/SW notification
  const studyMaterialsRef = useRef(studyMaterials);
  studyMaterialsRef.current = studyMaterials;
  useEffect(() => {
    const openMaterialById = (rawId: string) => {
      const cleanId = String(rawId || '').trim();
      if (!cleanId) return;
      const target = studyMaterialsRef.current.find(
        (item) =>
          item.id === cleanId &&
          item.type !== 'photo' &&
          item.subFolderId !== 'photos'
      );
      if (target) {
        setActiveNavTab('explore');
        setIsAdminPortalOpen(false);
        setIsTelegramModalOpen(false);
        setActivePreviewMaterial(target);
      }
    };

    const handleOpenEvent = (ev: Event) => {
      const materialId = (ev as CustomEvent<{ materialId?: string }>).detail?.materialId;
      if (materialId) openMaterialById(materialId);
    };

    const handleSwMessage = (ev: MessageEvent) => {
      const data = ev.data as {
        type?: string;
        payload?: { materialId?: string; url?: string };
      } | null;
      if (!data || data.type !== 'LIVE_NOTIFICATION_CLICK') return;
      if (data.payload?.materialId) {
        openMaterialById(data.payload.materialId);
        return;
      }
      if (data.payload?.url) {
        try {
          const parsed = new URL(data.payload.url, window.location.origin);
          const qId = parsed.searchParams.get('lecture');
          if (qId) openMaterialById(qId);
        } catch {}
      }
    };

    window.addEventListener('sapro-open-lecture-by-id', handleOpenEvent);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      window.removeEventListener('sapro-open-lecture-by-id', handleOpenEvent);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [setActivePreviewMaterial]);

  // Keep every in-app lecture on the unified /lecture URL (preserving /lecture/<id> only for direct deep-link entries)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const isLectureModalOpen = Boolean(
      activePreviewMaterial &&
        activePreviewMaterial.type !== 'photo' &&
        activePreviewMaterial.subFolderId !== 'photos'
    );

    if (isLectureModalOpen && activePreviewMaterial) {
      if (defaultDocTitleRef.current === null) {
        defaultDocTitleRef.current = document.title;
      }
      document.title = `${activePreviewMaterial.title} | Study Alpha pro`;

      const currentIsLectureUrl =
        window.location.pathname === '/lecture' ||
        /^\/lecture\//.test(window.location.pathname) ||
        new URLSearchParams(window.location.search).has('lecture');
      if (!currentIsLectureUrl && preLectureUrlRef.current === null) {
        preLectureUrlRef.current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      }

      const targetPath = enteredViaLectureDeepLinkRef.current
        ? `/lecture/${encodeURIComponent(activePreviewMaterial.id)}`
        : '/lecture';
      if (`${window.location.pathname}${window.location.search}` !== targetPath) {
        window.history.replaceState(window.history.state, '', targetPath);
      }
      wasLectureOpenRef.current = true;
      return;
    }

    if (wasLectureOpenRef.current) {
      wasLectureOpenRef.current = false;
      enteredViaLectureDeepLinkRef.current = false;
      if (defaultDocTitleRef.current !== null) {
        document.title = defaultDocTitleRef.current;
        defaultDocTitleRef.current = null;
      }
      if (
        window.location.pathname === '/lecture' ||
        /^\/lecture\//.test(window.location.pathname) ||
        new URLSearchParams(window.location.search).has('lecture')
      ) {
        window.history.replaceState(window.history.state, '', preLectureUrlRef.current || '/');
      }
      preLectureUrlRef.current = null;
    }
  }, [activePreviewMaterial]);

  useEffect(() => {
    if (modeSwitchTransition) {
      setIsLoading(false);
    } else if (prevModeSwitchRef.current && !modeSwitchTransition) {
      setHomeEnterPulse((n) => n + 1);
    }
    prevModeSwitchRef.current = modeSwitchTransition;
  }, [modeSwitchTransition]);

  // Returning learners: gently pre-buffer the next 30 seconds of their highest-probability active course video on Home idle
  useEffect(() => {
    if (isLoading || activePreviewMaterial || selectedSubjectId || studyMaterials.length === 0) {
      return;
    }
    if (!hasCourseProgressHistory(studyMaterials)) return;
    const timer = window.setTimeout(() => {
      schedulePredictiveVideoPreload(
        {
          allMaterials: studyMaterials,
          maxCandidates: 1
        },
        300
      );
    }, 900);
    return () => {
      window.clearTimeout(timer);
    };
  }, [isLoading, activePreviewMaterial, selectedSubjectId, studyMaterials]);

  // Soft water-drop audio feedback in Varom UI only (zero visual touch tap ripples or contact flashes)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (uiMode === 'old') return;

    const handleGlobalInteractiveClick = (e: MouseEvent) => {
      if (!soundEnabled) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-modal="true"], [data-meme-widget="true"]')) return;
      const interactive = target.closest(
        'button, a, [role="button"], .coloros-folder-card, .coloros17-note-card, .varom-os-note-card, .liquid-btn'
      );
      if (interactive) {
        playSound('water', true);
      }
    };

    window.addEventListener('click', handleGlobalInteractiveClick, { capture: true, passive: true });
    return () => {
      window.removeEventListener('click', handleGlobalInteractiveClick, { capture: true });
    };
  }, [soundEnabled, uiMode]);

  useEffect(() => {
    const handleRemoteReset = () => {
      setActiveNavTab('explore');
      setHomeView('root');
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      setIsAdminPortalOpen(false);
      setIsAdminPinModalOpen(false);
      setIsTelegramModalOpen(false);
      setBootStage('loading');
      resetModalSavedScrollPosition();
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };
    window.addEventListener('study-alpha-remote-reset', handleRemoteReset);
    return () => window.removeEventListener('study-alpha-remote-reset', handleRemoteReset);
  }, []);

  useEffect(() => {
    runSilentRuntimeOptimization({
      uiMode,
      activeMaterialType: null
    }).catch(() => {});
  }, [uiMode]);

  useEffect(() => {
    resetModalSavedScrollPosition();
    if (isAdminPortalOpen || activeNavTab !== 'explore') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, [isAdminPortalOpen, activeNavTab]);

  const handleNavTabChange = (tab: MainNavTab) => {
    if (tab === activeNavTab && !isAdminPortalOpen && homeView === 'root' && !selectedSubjectId) {
      return;
    }
    if (tab === 'explore') {
      emitCrispBlurTransition('crisp');
      setActiveNavTab('explore');
      setHomeView('root');
      setIsAdminPortalOpen(false);
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      return;
    }
    openFolderWithLoading(
      () => {
        setActiveNavTab(tab);
        setHomeView('root');
        setIsAdminPortalOpen(false);
        setSelectedSubjectId(null);
        setSelectedSubFolderId(null);
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      },
      {
        label: 'Loading Support...',
        tone: 'blue',
        minDurationMs: 320
      }
    );
  };

  const [isTelegramModalOpen, setIsTelegramModalOpen] = useState<boolean>(false);
  const [telegramLoginEpoch, setTelegramLoginEpoch] = useState<number>(0);
  const prevTelegramZoneRef = useRef<'none' | 'dashboard' | 'other'>('none');

  useEffect(() => {
    const handleUserLoggedIn = () => {
      prevTelegramZoneRef.current = 'none';
      setTelegramLoginEpoch((n) => n + 1);
    };
    window.addEventListener('study-alpha-user-logged-in', handleUserLoggedIn);
    return () => {
      window.removeEventListener('study-alpha-user-logged-in', handleUserLoggedIn);
    };
  }, []);

  useEffect(() => {
    if (lightsOutEnabled && !isAdmin) {
      setActivePreviewMaterial(null);
      setIsTelegramModalOpen(false);
      setIsAdminPortalOpen(false);
    }
  }, [lightsOutEnabled, isAdmin, setActivePreviewMaterial]);

  const currentTelegramZone: 'dashboard' | 'other' =
    !(isAdminPortalOpen && isAdmin) &&
    activeNavTab === 'explore' &&
    homeView === 'root' &&
    !selectedSubjectId &&
    !activePreviewMaterial
      ? 'dashboard'
      : 'other';

  useEffect(() => {
    if (
      (lightsOutEnabled && !isAdmin) ||
      !identityState.checked ||
      identityState.shouldPrompt ||
      (identityState.proxyBlocked && !isAdmin)
    ) {
      prevTelegramZoneRef.current = 'other';
      setIsTelegramModalOpen(false);
      return;
    }
    if (bootStage !== 'done') {
      return;
    }
    const prevZone = prevTelegramZoneRef.current;
    prevTelegramZoneRef.current = currentTelegramZone;

    if (currentTelegramZone !== 'dashboard') {
      setIsTelegramModalOpen(false);
      return;
    }

    if (prevZone !== 'dashboard') {
      const timer = window.setTimeout(() => {
        setIsTelegramModalOpen(true);
      }, 360);
      return () => window.clearTimeout(timer);
    }
  }, [
    currentTelegramZone,
    bootStage,
    telegramLoginEpoch,
    lightsOutEnabled,
    isAdmin,
    identityState.checked,
    identityState.shouldPrompt,
    identityState.proxyBlocked
  ]);

  const handleTelegramClose = () => {
    setIsTelegramModalOpen(false);
  };

  const handleOpenAdmin = () => {
    if (isAdmin) {
      openFolderWithLoading(
        () => {
          setIsAdminPortalOpen(true);
          setIsAdminPinModalOpen(false);
          window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
        },
        {
          label: 'Loading Admin Portal...',
          tone: 'blue',
          minDurationMs: 340
        }
      );
      return;
    }
    if (!isAdminPortalOpen) {
      emitCrispBlurTransition('micro');
      setIsAdminPinModalOpen(true);
    }
  };

  const viewKey =
    isAdminPortalOpen && isAdmin
      ? 'admin-portal'
      : activeNavTab;

  const showLightsOutLock = lightsOutEnabled && !isAdmin;

  if (showLightsOutLock) {
    return (
      <div
        data-ui-mode="varom"
        className="min-h-screen w-full bg-[#05060A] varom-ui-active"
      >
        <LightsOutOverlay
          onOpenAdminPin={(source = 'button') => {
            setLightsOutPinSource(source);
            setIsAdminPinModalOpen(true);
          }}
        />
        <AdminPinModal
          isOpen={isAdminPinModalOpen}
          title={lightsOutPinSource === 'dial' ? 'Enter Passcode' : 'Admin Keycode'}
          subtitle={
            lightsOutPinSource === 'dial'
              ? 'Enter admin passcode to open the website'
              : 'Enter admin password to open portal'
          }
          unlockLabel={lightsOutPinSource === 'dial' ? 'Open Website' : 'Unlock'}
          soundEnabled={soundEnabled}
          showToast={showToast}
          onClose={() => setIsAdminPinModalOpen(false)}
          onSuccess={() => {
            setIsAdmin(true);
            setIsAdminPortalOpen(lightsOutPinSource !== 'dial');
            setIsAdminPinModalOpen(false);
            setIsLoading(false);
            if (lightsOutPinSource === 'dial') {
              markIntroPlayedThisSession();
              markDeviceWelcomeAnimationsSeen();
              setBootStage('done');
              setHomeEnterPulse((n) => n + 1);
            }
          }}
        />
        <AppToastStack
          toasts={toasts}
          isOldUi={false}
          onDismiss={removeToast}
        />
      </div>
    );
  }

  if (identityState.proxyBlocked && !isAdmin) {
    return (
      <div data-ui-mode="varom" className="min-h-screen w-full bg-[#EAF3FD] varom-ui-active">
        <ProxyBlockedOverlay
          reasons={identityState.proxyReasons}
          onRetryCheck={handleRecheckProxy}
          onOpenAdminUnlock={() => setIsAdminPinModalOpen(true)}
        />
        <AdminPinModal
          isOpen={isAdminPinModalOpen}
          title="Admin Keycode"
          subtitle="Enter admin password to bypass proxy restriction"
          unlockLabel="Unlock Admin"
          soundEnabled={soundEnabled}
          showToast={showToast}
          onClose={() => setIsAdminPinModalOpen(false)}
          onSuccess={() => {
            setIsAdmin(true);
            setIsAdminPortalOpen(true);
            setIsAdminPinModalOpen(false);
            setIsLoading(false);
            markIntroPlayedThisSession();
            markDeviceWelcomeAnimationsSeen();
            setBootStage('done');
          }}
        />
        <AppToastStack
          toasts={toasts}
          isOldUi={false}
          onDismiss={removeToast}
        />
      </div>
    );
  }



  const isOldUi = uiMode === 'old';
  const ntSubjectSet = new Set([
    'next_chapter_talks',
    'marathon',
    'hindi',
    'english',
    'it_ai_doubt_test',
    'nt_test',
    'ai',
    'it',
    'science',
    'physics',
    'chemistry',
    'biology',
    'math',
    'sst',
    'sanskrit'
  ]);
  const selSubLower = (selectedSubjectId || '').toLowerCase();
  const isNextToppersViewportActive = (() => {
    if (isAdminPortalOpen && isAdmin) return false;
    if (activeNavTab !== 'explore') return false;
    const homeLower = (homeView || '').trim().toLowerCase();
    const isNtRootId = (id: string) =>
      id === 'next_toppers' || id === 'aarambh' || id === 'abhay_26';

    const isNtAncestor = (startId: string): boolean => {
      const visited = new Set<string>();
      let cursor = startId.trim().toLowerCase();
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        if (isNtRootId(cursor)) return true;
        const cf = customFolders.find((f) => f.id.toLowerCase() === cursor);
        if (!cf) break;
        const pLower = (cf.parentId || '').trim().toLowerCase();
        if (isNtRootId(pLower)) return true;
        cursor = pLower;
      }
      return false;
    };

    if (isNtRootId(homeLower) || (homeLower && homeLower !== 'root' && isNtAncestor(homeLower))) {
      return true;
    }

    if (
      homeLower === 'root' &&
      selSubLower &&
      (ntSubjectSet.has(selSubLower) ||
        selSubLower.startsWith('abhay_') ||
        selSubLower.startsWith('aarambh_') ||
        selSubLower.startsWith('next_toppers') ||
        isNtAncestor(selSubLower))
    ) {
      return true;
    }

    return false;
  })();

  const isPwViewportActive = (() => {
    if (isAdminPortalOpen && isAdmin) return false;
    if (activeNavTab !== 'explore') return false;
    if (isNextToppersViewportActive) return false;

    const homeLower = (homeView || '').trim().toLowerCase();
    if (homeLower === 'pw' || homeLower === 'project_45' || homeLower === 'udaan_10') {
      return true;
    }

    const isPwAncestor = (startId: string): boolean => {
      const visited = new Set<string>();
      let cursor = startId.trim().toLowerCase();
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        if (cursor === 'pw' || cursor === 'project_45' || cursor === 'udaan_10') {
          return true;
        }
        const cf = customFolders.find((f) => f.id.toLowerCase() === cursor);
        if (!cf) break;
        const pLower = (cf.parentId || '').trim().toLowerCase();
        if (pLower === 'pw' || pLower === 'project_45' || pLower === 'udaan_10') {
          return true;
        }
        cursor = pLower;
      }
      return false;
    };

    if (homeLower && homeLower !== 'root' && isPwAncestor(homeLower)) {
      return true;
    }

    if (selSubLower) {
      if (
        selSubLower.startsWith('p45_') ||
        selSubLower.startsWith('udaan_') ||
        isPwAncestor(selSubLower)
      ) {
        return true;
      }
    }

    return false;
  })();

  const isPortalSubViewActive =
    !(isAdminPortalOpen && isAdmin) &&
    activeNavTab === 'explore' &&
    (homeView !== 'root' || Boolean(selectedSubjectId));

  const hideTopHeader = isPortalSubViewActive;

  return (
    <>
      <div
        data-ui-mode="varom"
        className={`min-h-screen w-full antialiased flex flex-col relative font-sans transition-colors duration-200 varom-ui-active ${
          isPwViewportActive
            ? 'pw-storm-active bg-[#030712] text-slate-100 selection:bg-sky-500/30 selection:text-sky-100'
            : isNextToppersViewportActive
            ? 'bg-[#F4FBF7] text-[#0F172A] selection:bg-emerald-500/20 selection:text-emerald-950'
            : 'bg-[#EAF3FD] text-[#0F172A] selection:bg-sky-500/20 selection:text-blue-950'
        }`}
      >
      {/* Static Backdrop */}
      <AmbientSmokeBackground
        subjectId={selectedSubjectId}
        isNextToppersActive={isNextToppersViewportActive}
        isPwActive={isPwViewportActive}
      />

      <div id="ambient-effects-root" className="fixed inset-0 pointer-events-none z-0 overflow-hidden" />

      <OfflineStatusIndicator />

      {/* 100% Full-Screen Viewport */}
      <div
        id="coloros-spring-viewport"
        className="relative z-10 flex-1 flex flex-col w-full min-h-screen"
      >
        {!hideTopHeader && (
          <Header
            activeNavTab={activeNavTab}
            setActiveNavTab={handleNavTabChange}
            onOpenAdminPinModal={handleOpenAdmin}
          />
        )}

        {lightsOutEnabled && isAdmin && !isAdminPortalOpen && (
          <div className="relative z-20 w-full bg-rose-600/95 text-white border-b border-rose-400/35 px-3 py-2 shadow-md">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <div className="flex items-center gap-2">
                <PowerOff className="w-4 h-4 shrink-0" />
                <span>Lights Out is ON — Website is shut down for all users. Only Admins can access right now.</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAdminPortalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white font-bold transition cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Admin Portal</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const res = await setLightsOutEnabled(false);
                    if (res.ok && res.syncedCloud) {
                      showToast('Lights Out is OFF — Website is now live for all users.', 'success');
                    } else {
                      showToast(res.error || 'Could not sync Lights Out to cloud.', 'error');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white text-rose-700 hover:bg-rose-50 font-extrabold transition cursor-pointer"
                >
                  <span>Turn Off Lights Out</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <main
          id="main-content-area"
          style={{
            paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 2.5rem)'
          }}
          className={
            isPortalSubViewActive
              ? 'relative z-10 flex-1 w-full min-h-[65dvh] max-w-7xl mx-auto px-0 sm:px-6 lg:px-8 pt-0 sm:pt-4 min-w-0'
              : 'relative z-10 flex-1 w-full min-h-[65dvh] max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-2.5 sm:pt-3 min-w-0'
          }
        >
          <div
            key={`${uiMode}-${viewKey}-${homeEnterPulse}`}
            className={`${
              viewKey === 'explore' && homeEnterPulse > 0
                ? 'sapro-home-enter-blur'
                : 'sapro-crisp-blur-in'
            } w-full`}
          >
            <Suspense
              fallback={
                <PageLoadingScreen
                  variant="overlay"
                  label={
                    isAdminPortalOpen && isAdmin
                      ? 'Loading Admin Portal...'
                      : activeNavTab === 'support'
                      ? 'Loading Support...'
                      : 'Loading Batches...'
                  }
                  tone={
                    isPwViewportActive
                      ? 'dark'
                      : isNextToppersViewportActive
                      ? 'emerald'
                      : 'blue'
                  }
                />
              }
            >
              {isAdminPortalOpen && isAdmin ? (
                <AdminPortalPage
                  onSwitchToLiveMode={() => {
                    emitCrispBlurTransition('home');
                    setIsAdminPortalOpen(false);
                    setHomeEnterPulse((n) => n + 1);
                    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                  }}
                />
              ) : activeNavTab === 'support' ? (
                <SupportPage />
              ) : (
                <HomePage
                  currentView={homeView}
                  onViewChange={setHomeView}
                  onSelectSubject={(subId) => {
                    setSelectedSubjectId(subId);
                    setSelectedSubFolderId(null);
                    setIsAdminPortalOpen(false);
                  }}
                  onOpenAdmin={handleOpenAdmin}
                />
              )}
            </Suspense>
          </div>
        </main>

        <Footer
          forceDarkCanvas={isPwViewportActive}
          accentTone={isNextToppersViewportActive ? 'emerald' : 'blue'}
        />
      </div>

      <LivingBottomBubble />
      <StudyMaterialMemeWidget />

      <Suspense
        fallback={
          activePreviewMaterial ? (
            <PageLoadingScreen
              variant="cinema-modal"
              label={
                activePreviewMaterial.type === 'photo' ||
                activePreviewMaterial.subFolderId === 'photos'
                  ? 'Opening Photo...'
                  : 'Loading Player...'
              }
            />
          ) : null
        }
      >
        {activePreviewMaterial &&
        (activePreviewMaterial.type === 'photo' || activePreviewMaterial.subFolderId === 'photos') ? (
          <StudyPhotoPreviewModal
            key={`photo-${activePreviewMaterial.id}`}
            material={activePreviewMaterial}
            onClose={() => setActivePreviewMaterial(null)}
          />
        ) : activePreviewMaterial ? (
          <LecturePlayerModal
            key={`doc-${activePreviewMaterial.id}`}
            material={activePreviewMaterial}
            initialFullscreen={preservePlayerFullscreen}
            onSelectMaterial={(nextMat, keepFs) => {
              emitCrispBlurTransition('micro');
              setPreservePlayerFullscreen(Boolean(keepFs));
              setActivePreviewMaterial(nextMat);
            }}
            onClose={() => {
              emitCrispBlurTransition('micro');
              setPreservePlayerFullscreen(false);
              setActivePreviewMaterial(null);
            }}
          />
        ) : null}
      </Suspense>

      <AdminPinModal
        isOpen={isAdminPinModalOpen}
        onClose={() => setIsAdminPinModalOpen(false)}
        onSuccess={() => {
          openFolderWithLoading(
            () => {
              setIsAdmin(true);
              setIsAdminPortalOpen(true);
              window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            },
            {
              label: 'Loading Admin Portal...',
              tone: 'blue',
              minDurationMs: 340
            }
          );
        }}
      />

      <TelegramModal
        isOpen={
          isTelegramModalOpen &&
          currentTelegramZone === 'dashboard' &&
          identityState.checked &&
          !identityState.shouldPrompt &&
          !identityState.proxyBlocked
        }
        onClose={handleTelegramClose}
      />

      <DeviceIdentityOnboardingModal
        isOpen={
          !(lightsOutEnabled && !isAdmin) &&
          !identityState.proxyBlocked &&
          bootStage === 'done' &&
          identityState.checked &&
          identityState.shouldPrompt
        }
        onCompleted={() => {
          setIdentityState((prev) => ({ ...prev, shouldPrompt: false }));
        }}
        onProxyBlocked={(reasons) => {
          setIdentityState((prev) => ({
            ...prev,
            shouldPrompt: false,
            proxyBlocked: true,
            proxyReasons: reasons
          }));
        }}
      />

      {!(lightsOutEnabled && !isAdmin) && bootStage === 'loading' && (
        <AppLoadingScreen
          isReady
          onComplete={() => {
            setBootStage('welcome');
            setHomeEnterPulse((n) => n + 1);
          }}
          onSkip={() => {
            setBootStage('welcome');
            setHomeEnterPulse((n) => n + 1);
          }}
        />
      )}

      {!(lightsOutEnabled && !isAdmin) && (
        <ModeSwitchWelcomeOverlay
          mode={bootStage === 'welcome' ? 'varom' : null}
          onDismiss={() => {
            markIntroPlayedThisSession();
            markDeviceWelcomeAnimationsSeen();
            setBootStage('done');
          }}
        />
      )}

      <AppToastStack
        toasts={toasts}
        isOldUi={isOldUi}
        onDismiss={removeToast}
      />

      <GlobalPageTransitionOverlay />
      <NewYearConfettiOverlay />
      <LiveNotificationPermissionPrompt />

      </div>
    </>
  );
};

const AdaptiveMotionWrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </MotionConfig>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StudyProvider>
        <MotionBlurProvider>
          <AdaptiveMotionWrapper>
            <MainAppContent />
          </AdaptiveMotionWrapper>
        </MotionBlurProvider>
      </StudyProvider>
    </ErrorBoundary>
  );
}
