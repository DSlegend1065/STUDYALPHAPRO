import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { EXTRA_BATCH_DPS, NEXT_TOPPERS_SUBJECT_DPS } from '../data/initialData';
import {
  doesMaterialBelongToSubject,
  isSeparateScienceBranch,
  isSeparateLanguageCourseFolder,
  resolveMaterialPrimarySubFolderId
} from '../utils/scienceConsolidation';
import {
  Folder,
  ArrowLeft,
  ArrowUpRight,
  Search,
  ChevronRight,
  X,
  BookmarkCheck,
  BookmarkPlus,
  Lock,
  SlidersHorizontal,
  User
} from 'lucide-react';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { DefaultFolderIcon, ProgressiveFolderImage } from '../components/ProgressiveFolderImage';
import { MpsDpVideo } from '../components/MpsDpVideo';
import { InstagramLiveFollowersCard } from '../components/InstagramLiveFollowersCard';
import { useMotionBlur, emitCrispBlurTransition } from '../context/MotionBlurContext';

import { SubjectMaterialsPage } from './SubjectMaterialsPage';
import { PageLoaderTone } from '../components/PageTransitionLoader';
import {
  NextToppersBatchCourseTabs,
  NextToppersCourseTab
} from '../components/NextToppersBatchCourseTabs';
import {
  saveNavLevelScrollPosition,
  restoreNavLevelScrollPosition
} from '../App';
import { AdminPinModal } from '../components/AdminPinModal';
import { LiquidTouchBatchCard } from '../components/LiquidTouchBatchCard';
import { DeviceProfileModal } from '../components/DeviceProfileModal';
import { useDeviceProfileIdentity } from '../hooks/useDeviceProfileIdentity';
import {
  isMissionJeetTarget,
  isMissionJeetUnlocked,
  unlockMissionJeetSession,
  isPwBatchTarget,
  isPwBatchUnlocked,
  unlockPwBatchSession
} from '../utils/protectedAccess';
import { verifyPwPasscode } from '../services/pwKeyCodeConfigService';
import { SitemapVideoEnginePanel } from '../components/SitemapVideoEnginePanel';

export type BatchViewId =
  | 'root'
  | 'aarambh'
  | 'abhay_26'
  | 'udaan_10'
  | 'project_45'
  | 'mps'
  | 'next_toppers'
  | 'pw'
  | 'science_and_fun'
  | string;

interface HomePageProps {
  onSelectSubject: (subjectId: string) => void;
  onOpenAdmin: () => void;
  currentView?: BatchViewId;
  onViewChange?: (view: BatchViewId) => void;
}

interface SubBatchCardItem {
  id: string;
  title: string;
  image: string;
  languageTag?: string;
  subtitleLine1?: string;
  subtitleLine2?: string;
}


const CATEGORY_TABS = [
  'All (Class 10th)',
  'Marathon',
  'Science',
  'Mathematics',
  'Languages',
  'Social Science & IT'
];

const FAST_EASE = [0.16, 1, 0.3, 1] as const;

// Plays the root folder pop-up animation ONCE per app open (not on subsequent back/forth visits)
let hasPlayedFirstOpenFolderPop = false;

const AARAMBH_EXACT_FOLDER_ORDER = [
  'next_chapter_talks',
  'marathon',
  'hindi',
  'english',
  'it_ai_doubt_test',
  'nt_test',
  'ai',
  'it',
  'science',
  'math',
  'sst',
  'sanskrit'
] as const;

const ABHAY_EXACT_FOLDER_ORDER = [
  'abhay_science',
  'abhay_math',
  'abhay_sst',
  'abhay_english',
  'abhay_hindi',
  'abhay_sanskrit',
  'abhay_it',
  'abhay_ai'
] as const;

const BASE_ROOT_STUDY_BATCHES = [
  {
    id: 'next_toppers',
    title: 'Next Toppers',
    image: EXTRA_BATCH_DPS.next_toppers,
    isVideo: false
  },
  {
    id: 'pw',
    title: 'Physics Wallah',
    image: EXTRA_BATCH_DPS.pw,
    isVideo: false
  },
  {
    id: 'science_and_fun',
    title: 'Science and Fun',
    image: EXTRA_BATCH_DPS.science_and_fun,
    isVideo: false
  },
  {
    id: 'mps',
    title: 'Study with Alpha',
    image: EXTRA_BATCH_DPS.mps_works,
    isVideo: false
  }
];

export const HomePage: React.FC<HomePageProps> = ({
  onSelectSubject,
  onOpenAdmin,
  currentView: controlledView,
  onViewChange
}) => {
  const {
    subjects,
    studyMaterials,
    selectedSubjectId,
    setSelectedSubjectId,
    setSelectedSubFolderId,
    soundEnabled,
    hapticsEnabled,
    openFolderWithLoading,
    isAdmin,
    pwKeyCodeRequired,
    customFolders,
    folderDpOverrides,
    showToast
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();
  const [internalView, setInternalView] = useState<BatchViewId>('root');
  const currentView = controlledView ?? internalView;
  const setCurrentView = (next: BatchViewId) => {
    setInternalView(next);
    onViewChange?.(next);
  };
  const [playInitialFolderPop] = useState<boolean>(() => !hasPlayedFirstOpenFolderPop);
  const [selectedCategory, setSelectedCategory] = useState<string>('All (Class 10th)');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [rootBatchSearch, setRootBatchSearch] = useState<string>('');
  const [ntBatchTab, setNtBatchTab] = useState<'all' | 'my'>('all');
  const [ntCourseTab, setNtCourseTab] = useState<NextToppersCourseTab>('content');
  const [pwUnlocked, setPwUnlocked] = useState<boolean>(() => isPwBatchUnlocked());
  const [isPwKeyModalOpen, setIsPwKeyModalOpen] = useState<boolean>(false);
  const [pendingPwUnlockTarget, setPendingPwUnlockTarget] = useState<{
    kind: 'batch' | 'subject';
    id: string;
    title: string;
  } | null>(null);
  const [missionJeetUnlocked, setMissionJeetUnlocked] = useState<boolean>(() =>
    isMissionJeetUnlocked()
  );
  const [isMissionJeetPinModalOpen, setIsMissionJeetPinModalOpen] = useState<boolean>(false);
  const [pendingMissionJeetTarget, setPendingMissionJeetTarget] = useState<{
    kind: 'batch' | 'subject';
    id: string;
    title: string;
  } | null>(null);
  const [devOptionVisible, setDevOptionVisible] = useState<boolean>(false);
  const [isDevProfileOpen, setIsDevProfileOpen] = useState<boolean>(false);
  const profileIdentity = useDeviceProfileIdentity();
  const logoTapCountRef = useRef<number>(0);
  const logoTapResetRef = useRef<number | null>(null);

  useEffect(() => {
    const handleOpenProfileModal = () => {
      setIsDevProfileOpen(true);
    };
    window.addEventListener('sapro-open-device-profile', handleOpenProfileModal);
    return () => {
      window.removeEventListener('sapro-open-device-profile', handleOpenProfileModal);
      if (logoTapResetRef.current !== null) {
        window.clearTimeout(logoTapResetRef.current);
      }
    };
  }, []);

  const handleStudyAlphaLogoTap = () => {
    if (logoTapResetRef.current !== null) {
      window.clearTimeout(logoTapResetRef.current);
    }
    logoTapCountRef.current += 1;
    if (logoTapCountRef.current >= 7) {
      logoTapCountRef.current = 0;
      playSound('success', soundEnabled);
      triggerHaptic('medium', hapticsEnabled);
      setDevOptionVisible(true);
      showToast('Dev. Option', 'info', { title: 'Unlocked', durationMs: 3200 });
      return;
    }
    logoTapResetRef.current = window.setTimeout(() => {
      logoTapCountRef.current = 0;
      logoTapResetRef.current = null;
    }, 3000);
  };
  const [enrolledNtBatches, setEnrolledNtBatches] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('sapro_nt_enrolled_batches_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((id): id is string => typeof id === 'string');
        }
      }
    } catch {}
    return [];
  });

  const toggleEnrollNtBatch = (batchId: string, batchTitle: string) => {
    const isCurrentlyEnrolled = enrolledNtBatches.includes(batchId);
    const next = isCurrentlyEnrolled
      ? enrolledNtBatches.filter((id) => id !== batchId)
      : [...enrolledNtBatches, batchId];
    setEnrolledNtBatches(next);
    try {
      localStorage.setItem('sapro_nt_enrolled_batches_v1', JSON.stringify(next));
    } catch {}
    playSound(isCurrentlyEnrolled ? 'click' : 'success', soundEnabled);
    triggerHaptic(isCurrentlyEnrolled ? 'light' : 'medium', hapticsEnabled);
    showToast(
      isCurrentlyEnrolled
        ? `Removed "${batchTitle}" from My Batches.`
        : `Enrolled in "${batchTitle}"! Added to My Batches.`,
      isCurrentlyEnrolled ? 'info' : 'success'
    );
  };

  const getFolderPopMotion = (idx: number) => {
    const cappedIdx = Math.min(idx, 4);
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: {
        duration: isLowEndDevice ? 0.08 : 0.1,
        ease: FAST_EASE,
        delay: cappedIdx * 0.008
      }
    };
  };

  const getRootFolderPopMotion = (idx: number) => {
    const cappedIdx = Math.min(idx, 4);
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      transition: {
        duration: !playInitialFolderPop || isLowEndDevice ? 0.08 : 0.11,
        ease: FAST_EASE,
        delay: cappedIdx * 0.008
      }
    };
  };

  const rootStudyBatches = useMemo(() => {
    const builtIn = BASE_ROOT_STUDY_BATCHES.map((b) => {
      const overrideDp =
        folderDpOverrides[b.id] ||
        (b.id === 'mps' ? folderDpOverrides['mps_works'] : undefined);
      const finalImg = overrideDp || b.image;
      const isVideoUrl =
        Boolean(overrideDp && (overrideDp.endsWith('.mp4') || overrideDp.endsWith('.webm'))) ||
        (!overrideDp && b.isVideo);
      return {
        ...b,
        image: finalImg,
        isVideo: isVideoUrl
      };
    });

    const customRootBatches = customFolders
      .filter((f) => {
        const idLow = (f.id || '').toLowerCase();
        return (
          f.kind === 'batch' &&
          (!f.parentId || f.parentId === 'root') &&
          idLow !== 'exclusive' &&
          !idLow.startsWith('exclusive_') &&
          !isSeparateLanguageCourseFolder(f.id) &&
          !isSeparateLanguageCourseFolder(f.title)
        );
      })
      .map((f) => {
        const dp = folderDpOverrides[f.id] || f.avatarUrl || '';
        return {
          id: f.id,
          title: f.title,
          image: dp,
          isVideo: Boolean(dp && (dp.endsWith('.mp4') || dp.endsWith('.webm')))
        };
      });

    return [...builtIn, ...customRootBatches];
  }, [customFolders, folderDpOverrides]);

  const effectiveBatchView: BatchViewId = useMemo(() => {
    if (currentView === 'udaan_10') return 'pw';
    if (currentView !== 'root') return currentView;
    if (!selectedSubjectId) return 'root';
    if (selectedSubjectId === 'mps_works' || selectedSubjectId === 'mps') return 'mps';
    if (
      selectedSubjectId === 'next_toppers' ||
      selectedSubjectId === 'pw' ||
      selectedSubjectId === 'science_and_fun'
    ) {
      return selectedSubjectId;
    }

    if (selectedSubjectId.startsWith('udaan_')) return 'pw';
    if (selectedSubjectId.startsWith('p45_')) return 'project_45';
    if (selectedSubjectId.startsWith('abhay_')) return 'abhay_26';

    const matchingCustomFolder = customFolders.find((f) => f.id === selectedSubjectId);
    if (matchingCustomFolder) {
      if (matchingCustomFolder.kind === 'batch' || matchingCustomFolder.kind === 'sub_batch') {
        return matchingCustomFolder.id;
      }
      if (matchingCustomFolder.parentId) {
        return matchingCustomFolder.parentId;
      }
    }
    return 'aarambh';
  }, [currentView, selectedSubjectId, customFolders]);

  useEffect(() => {
    if (!playInitialFolderPop || effectiveBatchView !== 'root') return;
    const timer = window.setTimeout(() => {
      hasPlayedFirstOpenFolderPop = true;
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [playInitialFolderPop, effectiveBatchView]);

  useEffect(() => {
    if (!pwKeyCodeRequired && isPwKeyModalOpen) {
      const target = pendingPwUnlockTarget;
      setIsPwKeyModalOpen(false);
      setPendingPwUnlockTarget(null);
      if (target?.kind === 'subject' && target.id) {
        handleSelectSubject(target.id);
      } else if (target?.id) {
        handleOpenBatch(target.id);
      }
    }
  }, [pwKeyCodeRequired, isPwKeyModalOpen, pendingPwUnlockTarget]);

  // Prevent cached navigation or direct state from opening PW without PW Passcode
  useEffect(() => {
    if (isAdmin || !pwKeyCodeRequired || pwUnlocked) return;
    const isBlockedBatch =
      effectiveBatchView !== 'root' && isPwBatchTarget(effectiveBatchView, customFolders);
    const isBlockedSubject =
      Boolean(selectedSubjectId) && isPwBatchTarget(selectedSubjectId, customFolders);
    if (isBlockedBatch || isBlockedSubject) {
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      setCurrentView('root');
    }
  }, [isAdmin, pwKeyCodeRequired, pwUnlocked, effectiveBatchView, selectedSubjectId, customFolders]);

  // Prevent cached navigation or direct state from opening Missionjeet without Admin Portal code
  useEffect(() => {
    if (isAdmin || missionJeetUnlocked) return;
    const isBlockedBatch =
      effectiveBatchView !== 'root' && isMissionJeetTarget(effectiveBatchView, customFolders);
    const isBlockedSubject =
      Boolean(selectedSubjectId) && isMissionJeetTarget(selectedSubjectId, customFolders);
    if (isBlockedBatch || isBlockedSubject) {
      setSelectedSubjectId(null);
      setSelectedSubFolderId(null);
      setCurrentView('root');
    }
  }, [isAdmin, missionJeetUnlocked, effectiveBatchView, selectedSubjectId, customFolders]);

  const activeParentBatchMeta = useMemo(() => {
    const getDp = (id: string, fallback: string) => folderDpOverrides[id] || fallback;
    switch (effectiveBatchView) {
      case 'next_toppers':
        return {
          id: 'next_toppers',
          title: 'Next Toppers',
          image: getDp('next_toppers', EXTRA_BATCH_DPS.next_toppers),
          isVideo: false
        };
      case 'aarambh': {
        const customAarambhDp = folderDpOverrides['aarambh'];
        const normalizedAarambhDp =
          customAarambhDp &&
          !customAarambhDp.includes('aarambh-batch') &&
          !customAarambhDp.includes('aarambh-2027-batch') &&
          !customAarambhDp.includes('/assets/aistudio/') &&
          !customAarambhDp.includes('ytimg.com')
            ? customAarambhDp
            : EXTRA_BATCH_DPS.aarambh;
        return {
          id: 'aarambh',
          title: '10TH AARAMBH BATCH 2.0',
          image: normalizedAarambhDp,
          isVideo: false
        };
      }
      case 'abhay_26':
        return {
          id: 'abhay_26',
          title: '10TH ABHAY BATCH 2027',
          image: getDp('abhay_26', EXTRA_BATCH_DPS.abhay_26),
          isVideo: false
        };
      case 'pw':
        return {
          id: 'pw',
          title: 'Physics Wallah',
          image: getDp('pw', EXTRA_BATCH_DPS.pw),
          isVideo: false
        };
      case 'udaan_10': {
        const customUdaanDp = folderDpOverrides['udaan_10'];
        const normalizedUdaanDp =
          customUdaanDp &&
          !customUdaanDp.includes('udaan-10th-batch') &&
          !customUdaanDp.includes('/assets/aistudio/') &&
          !customUdaanDp.includes('ytimg.com')
            ? customUdaanDp
            : EXTRA_BATCH_DPS.udaan_10;
        return {
          id: 'udaan_10',
          title: '10TH UDAAN BATCH 2027',
          image: normalizedUdaanDp,
          isVideo: false
        };
      }
      case 'project_45':
        return {
          id: 'project_45',
          title: 'PROJECT 45 CLASS 10TH 2027',
          image: getDp('project_45', EXTRA_BATCH_DPS.project_45),
          isVideo: false
        };
      case 'science_and_fun':
        return {
          id: 'science_and_fun',
          title: 'Science and Fun',
          image: getDp('science_and_fun', EXTRA_BATCH_DPS.science_and_fun),
          isVideo: false
        };
      case 'mps': {
        const mpsOverride = folderDpOverrides['mps'] || folderDpOverrides['mps_works'];
        return {
          id: 'mps',
          title: 'Study with Alpha',
          image: mpsOverride || EXTRA_BATCH_DPS.mps_works,
          isVideo: Boolean(mpsOverride && (mpsOverride.endsWith('.mp4') || mpsOverride.endsWith('.webm')))
        };
      }
      default: {
        const customBatch = customFolders.find((f) => f.id === effectiveBatchView);
        if (customBatch) {
          const dp = folderDpOverrides[customBatch.id] || customBatch.avatarUrl || '';
          return {
            id: customBatch.id,
            title: customBatch.title,
            image: dp,
            isVideo: Boolean(dp && (dp.endsWith('.mp4') || dp.endsWith('.webm')))
          };
        }
        return null;
      }
    }
  }, [effectiveBatchView, subjects, folderDpOverrides, customFolders]);

  const subBatchFolders = useMemo<SubBatchCardItem[]>(() => {
    const customSubBatches: SubBatchCardItem[] = customFolders
      .filter(
        (f) =>
          f.kind === 'sub_batch' &&
          f.parentId === effectiveBatchView &&
          !isSeparateLanguageCourseFolder(f.id) &&
          !isSeparateLanguageCourseFolder(f.title)
      )
      .map((f) => ({
        id: f.id,
        title: f.title,
        image: folderDpOverrides[f.id] || f.avatarUrl || '',
        languageTag: 'Hinglish',
        subtitleLine1: 'Complete Batch Lectures & Notes',
        subtitleLine2: 'Full Access • Watch Anytime'
      }));

    if (effectiveBatchView === 'next_toppers') {
      const aarambhOverride = folderDpOverrides['aarambh'];
      const aarambhImage =
        aarambhOverride &&
        !aarambhOverride.includes('aarambh-batch') &&
        !aarambhOverride.includes('aarambh-2027-batch') &&
        !aarambhOverride.includes('/assets/aistudio/') &&
        !aarambhOverride.includes('ytimg.com')
          ? aarambhOverride
          : EXTRA_BATCH_DPS.aarambh;

      const countBatchFolders = (parentBatchId: 'aarambh' | 'abhay_26', orderList: readonly string[]) => {
        const subjectIds = new Set(subjects.map((s) => s.id.toLowerCase()));
        const builtInIds = orderList.filter((id) => subjectIds.has(id.toLowerCase()));
        const builtInSet = new Set(builtInIds.map((id) => id.toLowerCase()));
        const extraCustomCount = customFolders.filter(
          (f) =>
            f.kind === 'subject' &&
            f.parentId === parentBatchId &&
            !builtInSet.has(f.id.toLowerCase()) &&
            !isSeparateScienceBranch(f.id) &&
            !isSeparateScienceBranch(f.title) &&
            !isSeparateLanguageCourseFolder(f.id) &&
            !isSeparateLanguageCourseFolder(f.title)
        ).length;
        return builtInIds.length + extraCustomCount;
      };

      const aarambhFolderCount = countBatchFolders('aarambh', AARAMBH_EXACT_FOLDER_ORDER);
      const abhayFolderCount = countBatchFolders('abhay_26', ABHAY_EXACT_FOLDER_ORDER);

      return [
        {
          id: 'aarambh',
          title: '10TH AARAMBH BATCH 2.0',
          image: aarambhImage,
          languageTag: 'Hinglish',
          subtitleLine1: `${aarambhFolderCount} Study Folders • Lectures & Notes`,
          subtitleLine2: 'Full Access • Watch Anytime'
        },
        {
          id: 'abhay_26',
          title: '10TH Abhay Batch 2027 (Without Brahmastra)',
          image: folderDpOverrides['abhay_26'] || EXTRA_BATCH_DPS.abhay_26,
          languageTag: 'Hinglish',
          subtitleLine1: `${abhayFolderCount} Subjects · Live & Recorded · Valid till 30 Apr 2027`,
          subtitleLine2: 'Without Brahmastra • Free Digital Access'
        },
        ...customSubBatches
      ];
    }
    if (effectiveBatchView === 'pw') {
      const pwCustomSubBatches = customSubBatches.filter(
        (f) => f.id.toLowerCase() !== 'udaan_10'
      );
      return [
        {
          id: 'project_45',
          title: 'PROJECT 45 CLASS 10TH 2027',
          image: folderDpOverrides['project_45'] || EXTRA_BATCH_DPS.project_45,
          languageTag: 'Hinglish',
          subtitleLine1: 'Complete Batch Lectures & Notes',
          subtitleLine2: 'Full Access • Watch Anytime'
        },
        ...pwCustomSubBatches
      ];
    }
    return customSubBatches;
  }, [effectiveBatchView, customFolders, folderDpOverrides, subjects]);

  const batchSubjectList = useMemo(() => {
    const customSubjectsForView = customFolders
      .filter(
        (f) =>
          f.kind === 'subject' &&
          f.parentId === effectiveBatchView &&
          !isSeparateScienceBranch(f.id) &&
          !isSeparateScienceBranch(f.title) &&
          !isSeparateLanguageCourseFolder(f.id) &&
          !isSeparateLanguageCourseFolder(f.title)
      )
      .map((f) => ({
        id: f.id,
        title: f.title,
        code: f.code || 'SUBJ',
        description: f.description || `${f.title} Directory`,
        avatarUrl: folderDpOverrides[f.id] || f.avatarUrl || ''
      }));

    const batchPrefixMap: Record<string, string> = {
      udaan_10: 'udaan_',
      project_45: 'p45_',
      abhay_26: 'abhay_'
    };
    const batchPrefix = batchPrefixMap[effectiveBatchView];

    if (effectiveBatchView !== 'aarambh' && !batchPrefix) {
      return customSubjectsForView;
    }

    if (effectiveBatchView === 'aarambh') {
      const subjectById = new Map(subjects.map((s) => [s.id.toLowerCase(), s]));
      const builtIn = AARAMBH_EXACT_FOLDER_ORDER.map((id) => subjectById.get(id)).filter(
        (s): s is (typeof subjects)[number] => Boolean(s)
      );
      const existingIds = new Set(builtIn.map((s) => s.id.toLowerCase()));
      const nonDuplicateCustom = customSubjectsForView.filter(
        (c) => !existingIds.has(c.id.toLowerCase())
      );
      return [...builtIn, ...nonDuplicateCustom];
    }

    if (effectiveBatchView === 'abhay_26') {
      const subjectById = new Map(subjects.map((s) => [s.id.toLowerCase(), s]));
      const builtIn = ABHAY_EXACT_FOLDER_ORDER.map((id) => subjectById.get(id)).filter(
        (s): s is (typeof subjects)[number] => Boolean(s)
      );
      const existingIds = new Set(builtIn.map((s) => s.id.toLowerCase()));
      const nonDuplicateCustom = customSubjectsForView.filter(
        (c) => !existingIds.has(c.id.toLowerCase())
      );
      return [...builtIn, ...nonDuplicateCustom];
    }

    const builtInBatchCourses = subjects.filter((s) =>
      s.id.toLowerCase().startsWith(batchPrefix)
    );

    const existingIds = new Set(builtInBatchCourses.map((s) => s.id.toLowerCase()));
    const nonDuplicateCustom = customSubjectsForView.filter(
      (c) => !existingIds.has(c.id.toLowerCase())
    );

    return [...builtInBatchCourses, ...nonDuplicateCustom];
  }, [effectiveBatchView, subjects, customFolders, folderDpOverrides]);

  const isNextToppersView = useMemo(() => {
    const viewLower = (effectiveBatchView || '').trim().toLowerCase();
    if (!viewLower || viewLower === 'root') return false;
    if (viewLower === 'next_toppers' || viewLower === 'aarambh' || viewLower === 'abhay_26') {
      return true;
    }
    const visited = new Set<string>();
    let cursor = viewLower;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const cf = customFolders.find((f) => f.id.toLowerCase() === cursor);
      if (!cf) break;
      const pLower = (cf.parentId || '').trim().toLowerCase();
      if (pLower === 'next_toppers' || pLower === 'aarambh' || pLower === 'abhay_26') {
        return true;
      }
      cursor = pLower;
    }
    return false;
  }, [effectiveBatchView, customFolders]);

  const isPwStormView = useMemo(() => {
    const viewLower = (effectiveBatchView || '').trim().toLowerCase();
    if (!viewLower || viewLower === 'root') return false;
    if (viewLower === 'pw' || viewLower === 'project_45' || viewLower === 'udaan_10') {
      return true;
    }
    const visited = new Set<string>();
    let cursor = viewLower;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const cf = customFolders.find((f) => f.id.toLowerCase() === cursor);
      if (!cf) break;
      const pLower = (cf.parentId || '').trim().toLowerCase();
      if (pLower === 'pw' || pLower === 'project_45' || pLower === 'udaan_10') {
        return true;
      }
      cursor = pLower;
    }
    return false;
  }, [effectiveBatchView, customFolders]);

  const getNextToppersFolderStats = (subjectId: string) => {
    let lectures = 0;
    let docs = 0;
    let tests = 0;
    const folderSet = new Set<string>();
    for (const m of studyMaterials) {
      if (!doesMaterialBelongToSubject(m.subjectId, subjectId, customFolders)) continue;
      const primarySub = resolveMaterialPrimarySubFolderId(m);
      if (primarySub) {
        folderSet.add(primarySub);
      }
      if (primarySub === 'lecture' || m.type === 'video') {
        lectures += 1;
      } else if (primarySub === 'online_mcq' || primarySub === 'qna' || primarySub === 'test' || m.type === 'link') {
        tests += 1;
      } else {
        docs += 1;
      }
    }
    return {
      folders: folderSet.size,
      lectures,
      docs,
      tests,
      total: lectures + docs + tests
    };
  };

  const resolveBatchTone = (batchId: string | null | undefined): PageLoaderTone => {
    const start = (batchId || '').trim().toLowerCase();
    if (!start || start === 'root') return 'blue';
    const visited = new Set<string>();
    let cursor = start;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      if (cursor === 'next_toppers' || cursor === 'aarambh' || cursor === 'abhay_26') {
        return 'emerald';
      }
      if (cursor === 'pw' || cursor === 'project_45' || cursor === 'udaan_10') {
        return 'dark';
      }
      const cf = customFolders.find((f) => f.id.toLowerCase() === cursor);
      if (!cf) break;
      cursor = (cf.parentId || '').trim().toLowerCase();
    }
    return 'blue';
  };

  const resolveBatchLabel = (batchId: string): string => {
    const lower = batchId.trim().toLowerCase();
    if (lower === 'next_toppers') return 'Next Toppers';
    if (lower === 'aarambh') return 'Aarambh Batch 2026-27';
    if (lower === 'abhay_26') return 'Abhay 2026 Batch';
    if (lower === 'pw') return 'Physics Wallah';
    if (lower === 'project_45') return 'Project 45 Class 10th';
    if (lower === 'science_and_fun') return 'Science and Fun';
    if (lower === 'mps') return 'Study with Alpha';
    const matched =
      subBatchFolders.find((sb) => sb.id.toLowerCase() === lower) ||
      customFolders.find((f) => f.id.toLowerCase() === lower);
    return matched?.title || 'Batch';
  };

  const proceedOpenBatch = (batch: BatchViewId) => {
    if (batch === 'root' || batch === 'udaan_10') return;
    if (batch === 'aarambh' || batch === 'abhay_26') {
      saveNavLevelScrollPosition('batch-next_toppers');
    } else {
      saveNavLevelScrollPosition('batch-root');
    }

    const hasChildSubBatches =
      batch === 'next_toppers' ||
      batch === 'pw' ||
      customFolders.some((f) => f.kind === 'sub_batch' && f.parentId === batch);
    const hasChildSubjects =
      batch === 'aarambh' ||
      batch === 'udaan_10' ||
      batch === 'project_45' ||
      batch === 'abhay_26' ||
      customFolders.some((f) => f.kind === 'subject' && f.parentId === batch);
    const hasDirectMaterials = studyMaterials.some(
      (m) => m.subjectId.trim().toLowerCase() === batch.trim().toLowerCase()
    );

    const targetTone = resolveBatchTone(batch);
    const targetTitle = resolveBatchLabel(batch);

    openFolderWithLoading(
      () => {
        setSearchQuery('');
        setSelectedCategory('All (Class 10th)');
        setNtCourseTab('content');
        setCurrentView(batch);
        if (batch === 'mps') {
          onSelectSubject('mps_works');
        } else if (!hasChildSubBatches && !hasChildSubjects && hasDirectMaterials) {
          onSelectSubject(batch);
        } else {
          setSelectedSubjectId(null);
          setSelectedSubFolderId(null);
        }
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      },
      {
        label: `Loading ${targetTitle}...`,
        tone: targetTone
      }
    );
  };

  const handleOpenBatch = (batch: BatchViewId) => {
    if (batch === 'root' || batch === 'udaan_10') return;
    const matchedBatchMeta =
      rootStudyBatches.find((b) => b.id === batch) ||
      customFolders.find((f) => f.id === batch);
    if (
      !isAdmin &&
      !missionJeetUnlocked &&
      isMissionJeetTarget(batch, customFolders, matchedBatchMeta?.title)
    ) {
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      emitCrispBlurTransition('micro');
      setPendingMissionJeetTarget({
        kind: 'batch',
        id: batch,
        title: matchedBatchMeta?.title || 'Missionjeet Batch'
      });
      setIsMissionJeetPinModalOpen(true);
      return;
    }

    const matchesPwTarget =
      isPwBatchTarget(batch, customFolders, matchedBatchMeta?.title) ||
      effectiveBatchView === 'pw';
    if (matchesPwTarget && !isAdmin && pwKeyCodeRequired && !pwUnlocked) {
      const folderTitle =
        batch === 'pw'
          ? 'Physics Wallah'
          : batch === 'project_45'
          ? 'PROJECT 45 CLASS 10TH 2027'
          : matchedBatchMeta?.title || 'Physics Wallah Batch';
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      emitCrispBlurTransition('micro');
      setPendingPwUnlockTarget({
        kind: 'batch',
        id: batch,
        title: folderTitle === 'Physics Wallah' ? 'Physics Wallah Locked' : `Physics Wallah · ${folderTitle}`
      });
      setIsPwKeyModalOpen(true);
      return;
    }
    proceedOpenBatch(batch);
  };

  const handleResetToAllBatches = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    emitCrispBlurTransition('crisp');
    setSearchQuery('');
    setSelectedCategory('All (Class 10th)');
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    setCurrentView('root');
    restoreNavLevelScrollPosition('batch-root', 0);
  };

  const handleBackOneBatchLevel = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    emitCrispBlurTransition('crisp');
    setSearchQuery('');
    setSelectedCategory('All (Class 10th)');
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    if (effectiveBatchView === 'aarambh' || effectiveBatchView === 'abhay_26') {
      setCurrentView('next_toppers');
      restoreNavLevelScrollPosition('batch-next_toppers', 0);
      return;
    }
    if (effectiveBatchView === 'udaan_10' || effectiveBatchView === 'project_45') {
      setCurrentView('pw');
      restoreNavLevelScrollPosition('batch-pw', 0);
      return;
    }
    const customCurrent = customFolders.find((f) => f.id === effectiveBatchView);
    if (customCurrent?.parentId && customCurrent.parentId !== 'root') {
      setCurrentView(customCurrent.parentId);
      restoreNavLevelScrollPosition(`batch-${customCurrent.parentId}`, 0);
      return;
    }
    setCurrentView('root');
    restoreNavLevelScrollPosition('batch-root', 0);
  };

  const handleBackFromSubject = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    if (
      effectiveBatchView === 'mps' ||
      selectedSubjectId === effectiveBatchView
    ) {
      handleBackOneBatchLevel();
      return;
    }
    emitCrispBlurTransition('crisp');
    setSelectedSubjectId(null);
    setSelectedSubFolderId(null);
    restoreNavLevelScrollPosition(`batch-${effectiveBatchView}`, 0);
  };

  const handleSelectSubject = (subjectId: string) => {
    const subjMeta =
      subjects.find((s) => s.id === subjectId) ||
      customFolders.find((f) => f.id === subjectId);
    if (
      !isAdmin &&
      !missionJeetUnlocked &&
      isMissionJeetTarget(subjectId, customFolders, subjMeta?.title)
    ) {
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      emitCrispBlurTransition('micro');
      setPendingMissionJeetTarget({
        kind: 'subject',
        id: subjectId,
        title: subjMeta?.title || 'Missionjeet Batch'
      });
      setIsMissionJeetPinModalOpen(true);
      return;
    }
    if (
      !isAdmin &&
      pwKeyCodeRequired &&
      !pwUnlocked &&
      (isPwBatchTarget(subjectId, customFolders, subjMeta?.title) ||
        isPwBatchTarget(effectiveBatchView, customFolders))
    ) {
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      emitCrispBlurTransition('micro');
      setPendingPwUnlockTarget({
        kind: 'subject',
        id: subjectId,
        title: subjMeta?.title || 'Physics Wallah Subject'
      });
      setIsPwKeyModalOpen(true);
      return;
    }
    saveNavLevelScrollPosition(`batch-${effectiveBatchView}`);
    const tone = isPwStormView ? 'dark' : isNextToppersView ? 'emerald' : 'blue';
    openFolderWithLoading(
      () => {
        onSelectSubject(subjectId);
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      },
      {
        label: `Loading ${subjMeta?.title || 'Subject'}...`,
        tone
      }
    );
  };

  const filteredSubjects = useMemo(() => {
    return batchSubjectList.filter((s) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          s.title.toLowerCase().includes(q) || s.code.toLowerCase().includes(q);
        if (!match) return false;
      }

      if (
        effectiveBatchView === 'aarambh' ||
        effectiveBatchView === 'udaan_10' ||
        effectiveBatchView === 'project_45' ||
        effectiveBatchView === 'abhay_26'
      ) {
        const baseId = s.id.toLowerCase().replace(/^(udaan|p45|abhay)_/, '');
        if (selectedCategory === 'All (Class 10th)') return true;
        if (selectedCategory === 'Marathon') return baseId === 'marathon';
        if (selectedCategory === 'Science')
          return (
            baseId === 'science' ||
            baseId === 'physics' ||
            baseId === 'chemistry' ||
            baseId === 'biology'
          );
        if (selectedCategory === 'Mathematics') return baseId === 'math';
        if (selectedCategory === 'Languages')
          return (
            baseId === 'english' ||
            baseId === 'hindi' ||
            baseId === 'sanskrit'
          );
        if (selectedCategory === 'Social Science & IT')
          return baseId === 'sst' || baseId === 'it';
      }

      return true;
    });
  }, [batchSubjectList, searchQuery, effectiveBatchView, selectedCategory]);

  const gpuViewMotion = {};

  const parentBreadcrumbInfo = useMemo(() => {
    if (effectiveBatchView === 'aarambh' || effectiveBatchView === 'abhay_26') {
      return {
        parentId: 'next_toppers',
        parentTitle: 'Next Toppers'
      };
    }
    if (effectiveBatchView === 'udaan_10' || effectiveBatchView === 'project_45') {
      return {
        parentId: 'pw',
        parentTitle: 'Physics Wallah'
      };
    }
    const customCurrent = customFolders.find((f) => f.id === effectiveBatchView);
    if (customCurrent?.parentId && customCurrent.parentId !== 'root') {
      const parentMatch =
        rootStudyBatches.find((b) => b.id === customCurrent.parentId) ||
        customFolders.find((f) => f.id === customCurrent.parentId);
      if (parentMatch) {
        return {
          parentId: parentMatch.id,
          parentTitle: parentMatch.title
        };
      }
    }
    return null;
  }, [effectiveBatchView, customFolders, rootStudyBatches]);

  // Renders sub-batch cards (Project 45, Custom Sub-Batches) with Next Toppers clean 16:9 poster layout in blue
  const renderScreenshotStyledBatchCards = () => (
    <div className="sapro-hover-scope grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
      {subBatchFolders.map((sb, idx) => {
        const isEnrolled = enrolledNtBatches.includes(sb.id);
        return (
          <motion.div
            key={sb.id}
            {...getFolderPopMotion(idx)}
            onClick={() => handleOpenBatch(sb.id)}
            className="sapro-web-card nt-3d-card group rounded-[20px] overflow-hidden cursor-pointer flex flex-col"
          >
            {/* Pure Unobstructed 16:9 Batch Poster */}
            <div
              className={`relative aspect-[16/9] w-full overflow-hidden border-b ${
                isPwStormView
                  ? 'bg-[#071124] border-sky-400/20'
                  : 'bg-[#EFF6FF] border-[#D5E6FE]'
              }`}
            >
              <ProgressiveFolderImage
                src={sb.image}
                alt={sb.title}
                priority="high"
                wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                className="w-full h-full object-cover object-center transition-transform duration-100 ease-out group-hover:scale-[1.03]"
              />
            </div>

            {/* Clean Course Title & Actions */}
            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
              <div className="space-y-1">
                <h3
                  className={`text-base sm:text-[17px] font-bold tracking-tight transition-colors leading-snug ${
                    isPwStormView
                      ? 'text-white group-hover:text-sky-300'
                      : 'text-[#0F172A] group-hover:text-[#2563EB]'
                  }`}
                >
                  {sb.title}
                </h3>
                {sb.subtitleLine1 && (
                  <p
                    className={`text-xs font-medium truncate ${
                      isPwStormView ? 'text-slate-300' : 'text-[#64748B]'
                    }`}
                  >
                    {sb.subtitleLine1}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-[1.35fr_1fr] sm:flex sm:items-center gap-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenBatch(sb.id);
                  }}
                  className={`no-liquid sm:flex-1 rounded-xl h-10 px-4 text-xs sm:text-sm font-semibold text-white active:scale-[0.98] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-75 whitespace-nowrap ${
                    isPwStormView
                      ? 'bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 shadow-[0_8px_22px_-8px_rgba(56,189,248,0.6)]'
                      : 'bg-[#2563EB] hover:bg-[#1D4ED8] shadow-[0_8px_18px_-10px_rgba(37,99,235,0.55)]'
                  }`}
                >
                  {!isAdmin &&
                    pwKeyCodeRequired &&
                    !pwUnlocked &&
                    isPwBatchTarget(sb.id, customFolders, sb.title) && (
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                    )}
                  <span>Begin Learning</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleEnrollNtBatch(sb.id, sb.title);
                  }}
                  className={`no-liquid sm:shrink-0 rounded-xl h-10 px-4 text-xs sm:text-sm font-semibold border active:scale-[0.98] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors duration-75 whitespace-nowrap ${
                    isEnrolled
                      ? isPwStormView
                        ? 'bg-sky-500/20 border-sky-400/45 text-sky-200 hover:bg-sky-500/30'
                        : 'bg-[#EFF6FF] border-[#93C5FD] text-[#1D4ED8] hover:bg-[#DBEAFE]'
                      : isPwStormView
                      ? 'bg-[#0B152B] hover:bg-[#102040] border-sky-400/25 text-slate-200'
                      : 'bg-white hover:bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]'
                  }`}
                >
                  {isEnrolled ? (
                    <BookmarkCheck className="w-4 h-4 shrink-0" />
                  ) : (
                    <BookmarkPlus className="w-4 h-4 shrink-0" />
                  )}
                  <span>{isEnrolled ? 'Saved' : 'Save'}</span>
                </button>
              </div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6 pb-16 md:pb-8 max-w-7xl mx-auto select-none">
      <div>
          {effectiveBatchView === 'root' ? (
            <motion.div
              key="root-view"
              {...gpuViewMotion}
              className="sapro-crisp-blur-in space-y-6 sm:space-y-7"
            >
              {/* Simple Clean Brand Header */}
              <section className="pt-3 sm:pt-5 pb-1 flex flex-col items-center text-center space-y-3">
                <button
                  type="button"
                  onClick={handleStudyAlphaLogoTap}
                  aria-label="Study Alpha Pro"
                  className="no-liquid group relative w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-[22px] p-[2px] bg-white border border-sky-200/90 overflow-hidden cursor-pointer active:scale-95 transition-transform shadow-[0_12px_28px_-10px_rgba(37,99,235,0.22)]"
                >
                  <div className="relative w-full h-full rounded-[19px] overflow-hidden bg-slate-900">
                    <ProgressiveFolderImage
                      src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                      alt="Study Alpha Pro"
                      priority="high"
                      wrapperClassName="w-full h-full overflow-hidden rounded-[19px] bg-slate-900"
                      className="w-full h-full object-cover rounded-[19px] transition-transform duration-100 ease-out group-hover:scale-105"
                    />
                  </div>
                </button>

                {devOptionVisible && (
                  <button
                    type="button"
                    onClick={() => {
                      playSound('click', soundEnabled);
                      triggerHaptic('light', hapticsEnabled);
                      setIsDevProfileOpen(true);
                    }}
                    className="no-liquid inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-blue-700 text-xs font-bold shadow-sm hover:bg-sky-100 active:scale-95 cursor-pointer transition"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Edit Profile</span>
                  </button>
                )}

                <div className="space-y-1 max-w-xl px-2">
                  <h1 className="text-[24px] xs:text-[28px] sm:text-[34px] font-extrabold tracking-tight leading-tight text-slate-900">
                    Study Alpha <span className="text-blue-600">pro</span>
                  </h1>
                  <p className="text-xs sm:text-sm font-medium text-slate-500">
                    Study is the key to success · Video Lectures, Notes, DPPs &amp; Batches
                  </p>
                </div>
              </section>

              {/* Real-Time Instagram & Telegram Live Box */}
              <InstagramLiveFollowersCard />

              {/* Clean Study Batches Section Header + Grid */}
              <section id="study-batches-vault" className="scroll-mt-24 space-y-4 pt-1">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-sky-200/80">
                  <div className="flex items-baseline gap-2.5">
                    <h2 className="text-[18px] sm:text-[21px] font-extrabold tracking-tight text-slate-900">
                      Study Batches
                    </h2>
                  </div>

                  <div className="relative w-full sm:w-64 shrink-0">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={rootBatchSearch}
                      onChange={(e) => setRootBatchSearch(e.target.value)}
                      placeholder="Search batches..."
                      aria-label="Filter study batches"
                      className="w-full h-9 pl-10 pr-9 rounded-full bg-white border border-sky-200/90 focus:border-blue-500 focus:outline-none text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition-colors"
                    />
                    {rootBatchSearch && (
                      <button
                        type="button"
                        onClick={() => setRootBatchSearch('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="w-full">
                  {(() => {
                    const q = rootBatchSearch.trim().toLowerCase();
                    const visibleRootBatches = q
                      ? rootStudyBatches.filter((b) => b.title.toLowerCase().includes(q))
                      : rootStudyBatches;

                    if (visibleRootBatches.length === 0) {
                      const trimmedSearch = rootBatchSearch.trim();
                      if (/^(?:https?:\/\/\S+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?sitemap\S*)$/i.test(trimmedSearch)) {
                        return (
                          <div className="rounded-[22px] bg-white/92 dark:bg-slate-900/85 border border-sky-200/85 dark:border-white/[0.1] shadow-sm p-4 sm:p-6">
                            <SitemapVideoEnginePanel
                              initialUrl={trimmedSearch}
                              autoScanOnMount
                              enableImport={isAdmin}
                              soundEnabled={soundEnabled}
                              hapticsEnabled={hapticsEnabled}
                              showToast={showToast}
                            />
                          </div>
                        );
                      }
                      return (
                        <div className="rounded-[18px] bg-white/90 border border-sky-200/85 shadow-sm py-10 px-6 text-center space-y-3">
                          <p className="text-sm font-bold text-slate-900">
                            No matching batch found
                          </p>
                          <p className="text-xs sm:text-sm text-slate-500">
                            No study batch matched &ldquo;{rootBatchSearch}&rdquo;.
                          </p>
                          <button
                            type="button"
                            onClick={() => setRootBatchSearch('')}
                            className="no-liquid inline-flex items-center justify-center h-9 px-4 rounded-full bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 text-white text-xs font-semibold cursor-pointer transition-all"
                          >
                            Show all batches
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div className="sapro-hover-scope grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5 overflow-visible">
                        {visibleRootBatches.map((batch, idx) => {
                          const isLockedMissionJeet =
                            !isAdmin &&
                            !missionJeetUnlocked &&
                            isMissionJeetTarget(batch.id, customFolders, batch.title);
                          const isLockedPw =
                            !isAdmin &&
                            pwKeyCodeRequired &&
                            !pwUnlocked &&
                            isPwBatchTarget(batch.id, customFolders, batch.title);
                          const isLockedRootCard = isLockedMissionJeet || isLockedPw;
                          return (
                            <LiquidTouchBatchCard
                              key={batch.id}
                              batchId={batch.id}
                              motionProps={getRootFolderPopMotion(idx)}
                              onClick={() => handleOpenBatch(batch.id)}
                              className="group aspect-square w-full rounded-[18px] p-2 sm:p-2.5 bg-white/95 border border-sky-200/85 shadow-[0_10px_26px_-14px_rgba(37,99,235,0.16)] hover:border-blue-300 transition-colors duration-75"
                            >
                              <div className="relative flex-1 min-h-0 w-full rounded-[13px] overflow-hidden bg-[#EFF6FF] border border-slate-200/60">
                                {batch.isVideo ? (
                                  <MpsDpVideo
                                    alt={batch.title}
                                    className="w-full h-full object-cover object-center group-hover:scale-[1.04] transition-transform duration-100 ease-out"
                                  />
                                ) : (
                                  <ProgressiveFolderImage
                                    src={batch.image}
                                    alt={batch.title}
                                    priority="high"
                                    wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                                    className="w-full h-full object-cover object-center transition-transform duration-100 ease-out group-hover:scale-[1.04]"
                                  />
                                )}
                              </div>

                              <div className="pt-2 px-1 flex items-center justify-between gap-2 shrink-0">
                                <h3 className="text-[13px] sm:text-[14px] font-bold tracking-tight text-slate-900 group-hover:text-blue-600 truncate transition-colors duration-75 leading-tight">
                                  {batch.title}
                                </h3>
                                <span
                                  className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border flex items-center justify-center shrink-0 transition-colors duration-75 ${
                                    isLockedRootCard
                                      ? 'bg-amber-50 border-amber-200 text-amber-600'
                                      : 'bg-sky-50 border-sky-200 text-blue-600 group-hover:bg-gradient-to-r group-hover:from-sky-500 group-hover:to-blue-600 group-hover:text-white group-hover:border-blue-500'
                                  }`}
                                  title={
                                    isLockedPw
                                      ? 'PW passcode required to unlock'
                                      : isLockedMissionJeet
                                      ? 'Admin code required to unlock'
                                      : undefined
                                  }
                                >
                                  {isLockedRootCard ? (
                                    <Lock className="w-3.5 h-3.5" />
                                  ) : (
                                    <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                  )}
                                </span>
                              </div>
                            </LiquidTouchBatchCard>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </section>
            </motion.div>
          ) : selectedSubjectId ? (
            <motion.div
              key={`subject-view-${selectedSubjectId}`}
              {...gpuViewMotion}
            >
              <SubjectMaterialsPage
                activeBatchId={effectiveBatchView}
                activeBatchTitle={activeParentBatchMeta?.title || null}
                onBack={handleBackFromSubject}
                onResetToBatches={handleResetToAllBatches}
                onOpenAdmin={onOpenAdmin}
              />
            </motion.div>
          ) : isNextToppersView ? (
            <motion.div
              key={`nt-portal-view-${effectiveBatchView}`}
              {...gpuViewMotion}
              className="sapro-crisp-blur-in relative min-h-[78vh] max-w-6xl mx-auto px-0 sm:px-2 text-[#0F172A] dark:text-slate-100"
            >
              <div className="relative z-10 space-y-4 sm:space-y-5 pb-10">
              {effectiveBatchView === 'next_toppers' ? (() => {
                const enrolledNtCount = subBatchFolders.filter((sb) =>
                  enrolledNtBatches.includes(sb.id)
                ).length;
                const visibleNtBatches = subBatchFolders.filter((sb) => {
                  if (ntBatchTab === 'my' && !enrolledNtBatches.includes(sb.id)) {
                    return false;
                  }
                  if (searchQuery.trim()) {
                    return sb.title.toLowerCase().includes(searchQuery.trim().toLowerCase());
                  }
                  return true;
                });

                return (
                <>
                  {/* Sticky Next Toppers Portal Header Bar */}
                  <div className="sticky top-0 sm:top-3 z-40 nt-web-bar w-full rounded-none sm:rounded-2xl border-x-0 border-t-0 sm:border px-3.5 sm:px-5 pt-[max(0.6rem,env(safe-area-inset-top))] sm:pt-2.5 pb-2.5 flex flex-nowrap items-center justify-between gap-2 sm:gap-3">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={handleResetToAllBatches}
                        className="no-liquid flex items-center gap-2.5 min-w-0 cursor-pointer"
                      >
                        <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-[12px] sm:rounded-xl overflow-hidden border border-[#D4EFE0] dark:border-white/15 bg-slate-900 shrink-0 shadow-xs">
                          <img
                            src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                            alt="StudyAlpha Pro"
                            loading="eager"
                            onError={(e) => {
                              const target = e.currentTarget;
                              if (target.dataset.fallbackApplied === '1') return;
                              target.dataset.fallbackApplied = '1';
                              target.src = '/pwa-192x192.png';
                            }}
                            className="w-full h-full object-cover"
                          />
                        </span>
                        <span className="text-[16px] sm:text-base font-extrabold text-[#0F172A] dark:text-white truncate tracking-tight">
                          StudyAlpha <span className="text-[#16A34A] dark:text-emerald-400">Pro</span>
                        </span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          playSound('click', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                          setIsDevProfileOpen(true);
                        }}
                        aria-label="Edit your profile DP and nickname"
                        title={profileIdentity.customName || profileIdentity.name}
                        className="no-liquid inline-flex items-center gap-1.5 h-9 pl-1 pr-2.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-slate-900 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <span className="w-7 h-7 rounded-full overflow-hidden border border-emerald-300 bg-white flex items-center justify-center shrink-0">
                          {profileIdentity.avatarDataUrl ? (
                            <img
                              src={profileIdentity.avatarDataUrl}
                              alt={profileIdentity.customName || profileIdentity.name}
                              className="w-full h-full object-cover object-center"
                            />
                          ) : (
                            <User className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                        </span>
                        <span className="hidden xs:inline max-w-[84px] truncate text-xs font-bold text-slate-800">
                          {profileIdentity.customName || 'Profile'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleBackOneBatchLevel}
                        className="no-liquid nt-glow-btn-soft inline-flex items-center gap-1.5 rounded-full h-9 px-3.5 sm:px-4 text-[13px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                        <span>All Batches</span>
                      </button>
                    </div>
                  </div>

                  <div className="px-3 sm:px-0 space-y-4 sm:space-y-5">
                  {/* Crisp Official Course Header + Search + Tabs */}
                  <div className="nt-web-panel rounded-[22px] p-4 sm:p-6 space-y-3.5 sm:space-y-5">
                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-3.5 sm:gap-4">
                      <div className="space-y-1 min-w-0">
                        <h2 className="text-[22px] sm:text-3xl font-extrabold sm:font-bold tracking-tight text-[#0F172A] dark:text-white text-balance">
                          Next <span className="text-[#059669] dark:text-emerald-400">Toppers</span>
                        </h2>
                        <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400 max-w-xl leading-relaxed">
                          Organized lectures, crisp notes, DPPs, and timetables in one clean learning space.
                        </p>
                      </div>

                      <div className="relative w-full md:w-72 shrink-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#64748B] dark:text-slate-400 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search courses..."
                          className="nt-web-input w-full h-10 rounded-xl pl-10 pr-9 text-xs sm:text-sm font-medium text-[#0F172A] dark:text-white placeholder:text-[#94A3B8] dark:placeholder:text-slate-500 focus:outline-none transition-all"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            aria-label="Clear search"
                            className="no-liquid absolute right-3 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Clean Segmented Switcher */}
                    <div className="grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1 rounded-xl bg-[#F0FAF4] dark:bg-slate-900/90 border border-[#D4EFE0] dark:border-white/10 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => {
                          if (ntBatchTab !== 'all') emitCrispBlurTransition('micro');
                          setNtBatchTab('all');
                          playSound('click', soundEnabled);
                        }}
                        className={`no-liquid inline-flex items-center justify-center gap-2 rounded-lg h-9 px-3.5 sm:px-5 text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                          ntBatchTab === 'all'
                            ? 'nt-glow-btn'
                            : 'text-[#475569] hover:text-[#15803D] hover:bg-white dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="truncate">All Courses</span>
                        <span className="text-xs font-semibold tabular-nums opacity-85">
                          ({subBatchFolders.length})
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (ntBatchTab !== 'my') emitCrispBlurTransition('micro');
                          setNtBatchTab('my');
                          playSound('click', soundEnabled);
                        }}
                        className={`no-liquid inline-flex items-center justify-center gap-2 rounded-lg h-9 px-3.5 sm:px-5 text-xs sm:text-sm font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                          ntBatchTab === 'my'
                            ? 'nt-glow-btn'
                            : 'text-[#475569] hover:text-[#15803D] hover:bg-white dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="truncate">My Courses</span>
                        <span className="text-xs font-semibold tabular-nums opacity-85">
                          ({enrolledNtCount})
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Crisp Next Toppers Course Cards */}
                  {visibleNtBatches.length === 0 ? (
                    <div
                      key={`nt-empty-${ntBatchTab}`}
                      className="sapro-subtab-blur-in nt-web-panel rounded-[20px] p-10 sm:p-14 text-center space-y-3"
                    >
                      <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                        {ntBatchTab === 'my' && !searchQuery.trim()
                          ? 'No Enrolled Courses Yet'
                          : 'No Courses Found'}
                      </h3>
                      <p className="text-xs sm:text-sm text-[#64748B] dark:text-slate-400">
                        {ntBatchTab === 'my' && !searchQuery.trim()
                          ? 'Save your favorite courses to find them quickly here.'
                          : 'Try another search phrase to see available batches.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          emitCrispBlurTransition('micro');
                          if (ntBatchTab === 'my' && !searchQuery.trim()) {
                            setNtBatchTab('all');
                          } else {
                            setSearchQuery('');
                          }
                        }}
                        className="no-liquid nt-glow-btn inline-flex items-center justify-center rounded-xl h-10 px-5 text-xs sm:text-sm font-semibold cursor-pointer"
                      >
                        {ntBatchTab === 'my' && !searchQuery.trim()
                          ? 'Explore All Courses'
                          : 'Clear Search'}
                      </button>
                    </div>
                  ) : (
                    <div
                      key={`nt-grid-${ntBatchTab}`}
                      className="sapro-subtab-blur-in sapro-hover-scope grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5"
                    >
                      {visibleNtBatches.map((sb, idx) => {
                        const isEnrolled = enrolledNtBatches.includes(sb.id);
                        return (
                          <motion.div
                            key={sb.id}
                            {...getFolderPopMotion(idx)}
                            onClick={() => handleOpenBatch(sb.id)}
                            className="nt-web-card nt-3d-card group rounded-[22px] overflow-hidden cursor-pointer flex flex-col"
                          >
                            {/* Pure Unobstructed 16:9 Official Batch Poster */}
                            <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#F0FAF4] dark:bg-slate-900 border-b border-[#E2F2E8] dark:border-white/10">
                              <ProgressiveFolderImage
                                src={sb.image}
                                fallbackSrc={sb.id === 'aarambh' ? EXTRA_BATCH_DPS.aarambh : undefined}
                                alt={sb.title}
                                priority="high"
                                wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                                className="w-full h-full object-cover object-center transition-transform duration-100 ease-out group-hover:scale-[1.03]"
                              />
                            </div>

                            {/* Clean Course Title, Free Pill & Dual Glowing Actions */}
                            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5">
                              <div className="space-y-2.5">
                                <h3 className="text-base sm:text-[17px] font-bold tracking-tight text-[#0F172A] dark:text-white group-hover:text-[#16A34A] dark:group-hover:text-emerald-300 transition-colors duration-75 leading-snug">
                                  {sb.title}
                                </h3>
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-extrabold tracking-tight text-[#16A34A]">
                                    FREE
                                  </span>
                                  <span className="inline-flex items-center rounded-full bg-[#ECFDF5] border border-[#BBF7D0] px-2.5 py-0.5 text-[11px] font-bold text-[#15803D]">
                                    100% Free For Students
                                  </span>
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-2.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenBatch(sb.id);
                                  }}
                                  className="no-liquid nt-glow-btn rounded-xl h-10 px-4 text-xs sm:text-sm font-bold flex items-center justify-center cursor-pointer whitespace-nowrap"
                                >
                                  <span>Study</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleEnrollNtBatch(sb.id, sb.title);
                                  }}
                                  className={`no-liquid rounded-xl h-10 px-4 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                                    isEnrolled
                                      ? 'nt-glow-btn-soft'
                                      : 'nt-glow-btn'
                                  }`}
                                >
                                  {isEnrolled ? (
                                    <BookmarkCheck className="w-4 h-4 shrink-0" />
                                  ) : (
                                    <BookmarkPlus className="w-4 h-4 shrink-0" />
                                  )}
                                  <span>{isEnrolled ? 'Saved' : 'Save'}</span>
                                </button>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                  </div>
                </>
                );
              })() : (() => {
                const filteredNtSubjects = batchSubjectList.filter((s) =>
                  !searchQuery.trim()
                    ? true
                    : s.title.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
                      s.code.toLowerCase().includes(searchQuery.trim().toLowerCase())
                );
                let totalBatchLectures = 0;
                let totalBatchDocs = 0;
                for (const s of batchSubjectList) {
                  const st = getNextToppersFolderStats(s.id);
                  totalBatchLectures += st.lectures;
                  totalBatchDocs += st.docs;
                }

                const ntContentSlot = (
                  <>
                    {/* Optional Subject Search Bar (clean & compact) */}
                    {batchSubjectList.length > 4 && (
                      <div className="relative">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6B7280] dark:text-slate-400 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search subjects..."
                          className="nt-web-input w-full h-10 rounded-xl pl-10 pr-9 text-xs sm:text-sm font-medium text-[#111827] dark:text-white placeholder:text-[#9CA3AF] dark:placeholder:text-slate-500 focus:outline-none transition-all"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            aria-label="Clear search"
                            className="no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#111827] dark:text-slate-400 dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Single-Column Full-Width Subject Rows */}
                    {filteredNtSubjects.length === 0 ? (
                      <div className="nt-web-panel rounded-2xl p-8 text-center">
                        <p className="text-sm font-medium text-[#6B7280] dark:text-slate-400">
                          No subjects found
                        </p>
                      </div>
                    ) : (
                      <div className="sapro-hover-scope space-y-2.5 sm:space-y-3">
                        {filteredNtSubjects.map((s, idx) => {
                          const stats = getNextToppersFolderStats(s.id);
                          const customOverrideDp = folderDpOverrides[s.id];
                          const officialNtDp = NEXT_TOPPERS_SUBJECT_DPS[s.id.toLowerCase()];
                          const dpImage = customOverrideDp || officialNtDp || s.avatarUrl || '';

                          const statsSummary = `Folders: ${stats.folders}, PDFs: ${stats.docs}, Videos: ${stats.lectures}, Tests: ${stats.tests}`;

                          return (
                            <motion.div
                              key={s.id}
                              {...getFolderPopMotion(idx)}
                              data-cursor-target="card"
                              onClick={() => handleSelectSubject(s.id)}
                              className="nt-web-card group w-full min-w-0 rounded-[18px] sm:rounded-2xl p-3 sm:p-3.5 md:p-4 flex items-center gap-3 sm:gap-4 cursor-pointer"
                            >
                              <div className="relative w-[78px] aspect-[3/2] sm:w-[114px] overflow-hidden rounded-[12px] sm:rounded-xl border border-[#E2F2E8] dark:border-white/15 bg-[#F0FAF4] shrink-0 shadow-xs">
                                <ProgressiveFolderImage
                                  src={dpImage}
                                  alt={s.title}
                                  priority="high"
                                  wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                                  className="w-full h-full object-cover object-center transition-transform duration-100 ease-out group-hover:scale-[1.04]"
                                />
                              </div>

                              <div className="min-w-0 flex-1 space-y-1">
                                <h4 className="text-[14.5px] sm:text-[16px] font-bold text-[#0F172A] dark:text-white group-hover:text-[#16A34A] dark:group-hover:text-emerald-300 transition-colors duration-75 leading-snug break-words">
                                  {s.title}
                                </h4>
                                <p
                                  aria-label={statsSummary}
                                  className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] sm:text-[12.5px] font-medium text-[#64748B] dark:text-slate-400 leading-snug tabular-nums"
                                >
                                  <span>Folders: {stats.folders}</span>
                                  <span>PDFs: {stats.docs}</span>
                                  <span>Videos: {stats.lectures}</span>
                                  <span>Tests: {stats.tests}</span>
                                </p>
                              </div>

                              <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] sm:rounded-xl bg-white dark:bg-[#131F30] border border-[#DCEEE4] dark:border-slate-700 text-[#0F172A] group-hover:text-[#16A34A] dark:text-emerald-300 group-hover:bg-[#F0FAF4] dark:group-hover:bg-[#064E3B] group-hover:border-[#86EFAC] dark:group-hover:border-[#34D399]/60 flex items-center justify-center shrink-0 transition-[transform,background-color,border-color,color] duration-75 group-hover:translate-x-0.5">
                                <ChevronRight className="w-4 h-4 stroke-[2.2]" />
                              </span>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );

                const courseFullTitle =
                  effectiveBatchView === 'aarambh'
                    ? '10TH Aarambh Batch 2.0'
                    : '10TH Abhay Batch 2027 (Without Brahmastra)';

                return (
                <>
                  {/* Minimal Sticky Top Header */}
                  <div className="sticky top-0 sm:top-3 z-40 nt-web-bar w-full rounded-none sm:rounded-2xl border-x-0 border-t-0 sm:border px-3.5 sm:px-5 pt-[max(0.6rem,env(safe-area-inset-top))] sm:pt-2.5 pb-2.5 flex flex-nowrap items-center justify-between gap-2 sm:gap-3">
                    <button
                      type="button"
                      onClick={handleResetToAllBatches}
                      className="no-liquid flex items-center gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
                    >
                      <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-[12px] sm:rounded-xl overflow-hidden border border-[#D4EFE0] dark:border-white/15 bg-slate-900 shrink-0 shadow-xs">
                        <img
                          src="/a_polished_high_contrast_futuristic_neon_gaming.png"
                          alt="StudyAlpha Pro"
                          loading="eager"
                          onError={(e) => {
                            const target = e.currentTarget;
                            if (target.dataset.fallbackApplied === '1') return;
                            target.dataset.fallbackApplied = '1';
                            target.src = '/pwa-192x192.png';
                          }}
                          className="w-full h-full object-cover"
                        />
                      </span>
                      <span className="text-[16px] sm:text-base font-extrabold text-[#0F172A] dark:text-white truncate tracking-tight">
                        StudyAlpha <span className="text-[#16A34A] dark:text-emerald-400">Pro</span>
                      </span>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          playSound('click', soundEnabled);
                          triggerHaptic('light', hapticsEnabled);
                          setIsDevProfileOpen(true);
                        }}
                        aria-label="Edit your profile DP and nickname"
                        title={profileIdentity.customName || profileIdentity.name}
                        className="no-liquid inline-flex items-center gap-1.5 h-9 pl-1 pr-2.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-slate-900 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                      >
                        <span className="w-7 h-7 rounded-full overflow-hidden border border-emerald-300 bg-white flex items-center justify-center shrink-0">
                          {profileIdentity.avatarDataUrl ? (
                            <img
                              src={profileIdentity.avatarDataUrl}
                              alt={profileIdentity.customName || profileIdentity.name}
                              className="w-full h-full object-cover object-center"
                            />
                          ) : (
                            <User className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                        </span>
                        <span className="hidden xs:inline max-w-[84px] truncate text-xs font-bold text-slate-800">
                          {profileIdentity.customName || 'Profile'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleBackOneBatchLevel}
                        className="no-liquid nt-glow-btn-soft inline-flex items-center gap-1.5 rounded-full h-9 px-3.5 sm:px-4 text-[13px] font-bold cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                        <span>Back</span>
                      </button>
                    </div>
                  </div>

                  <div className="px-3 sm:px-0 space-y-4 sm:space-y-5">
                  {/* Crisp White Course Header Card matching Reference Video */}
                  <div className="nt-web-panel rounded-[22px] sm:rounded-2xl px-4 py-4 sm:px-6 sm:py-5 space-y-2.5 sm:space-y-2">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-[#D1FAE5] px-3 py-1 text-[12px] font-medium text-[#475569] dark:bg-emerald-950/60 dark:border-emerald-500/30 dark:text-slate-300">
                      <button
                        type="button"
                        onClick={handleBackOneBatchLevel}
                        className="no-liquid hover:text-[#15803D] dark:hover:text-emerald-400 transition-colors cursor-pointer"
                      >
                        View Course
                      </button>
                      <ChevronRight className="w-3.5 h-3.5 opacity-60 shrink-0" />
                      <span className="font-bold text-[#16A34A] dark:text-emerald-300">Details</span>
                    </div>
                    <h1 className="text-[21px] sm:text-[26px] font-extrabold text-[#0F172A] dark:text-white tracking-[-0.02em] sm:tracking-tight leading-[1.22] sm:leading-snug text-balance">
                      {courseFullTitle}
                    </h1>
                  </div>

                  {/* Boxed Sliding 4-Tab Bar (Overview · Time Table · Content · Live) */}
                  <NextToppersBatchCourseTabs
                    batchId={effectiveBatchView}
                    batchTitle={activeParentBatchMeta?.title || 'Batch'}
                    batchImage={activeParentBatchMeta?.image}
                    subjects={batchSubjectList}
                    totalLectures={totalBatchLectures}
                    totalDocs={totalBatchDocs}
                    activeTab={ntCourseTab}
                    onTabChange={(nextTab) => {
                      setNtCourseTab(nextTab);
                      playSound('click', soundEnabled);
                    }}
                    onSelectSubject={handleSelectSubject}
                    liveMaterials={[]}
                    contentSlot={ntContentSlot}
                  />
                  </div>
                </>
                );
              })()}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={`batch-view-${effectiveBatchView}`}
              {...gpuViewMotion}
              className={`sapro-crisp-blur-in relative min-h-[78vh] max-w-6xl mx-auto px-0 sm:px-2 ${
                isPwStormView ? 'text-slate-100' : 'text-[#0F172A] dark:text-slate-100'
              }`}
            >
              <div className="relative z-10 space-y-4 sm:space-y-5 pb-10">
                {/* Sticky Portal Header Bar */}
                <div className="sticky top-0 sm:top-3 z-40 sapro-web-bar w-full rounded-none sm:rounded-2xl border-x-0 border-t-0 sm:border px-3.5 sm:px-5 pt-[max(0.6rem,env(safe-area-inset-top))] sm:pt-2.5 pb-2.5 flex flex-nowrap items-center justify-between gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={handleResetToAllBatches}
                    className="no-liquid flex items-center gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
                  >
                    <span
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-[12px] sm:rounded-xl overflow-hidden border shrink-0 shadow-xs flex items-center justify-center ${
                        isPwStormView
                          ? 'border-sky-400/35 bg-[#0B152B]'
                          : 'border-[#CFE3FD] bg-[#EFF6FF]'
                      }`}
                    >
                      {activeParentBatchMeta?.isVideo ? (
                        <MpsDpVideo
                          alt={activeParentBatchMeta.title}
                          className="w-full h-full object-cover"
                        />
                      ) : activeParentBatchMeta?.image ? (
                        <ProgressiveFolderImage
                          src={activeParentBatchMeta.image}
                          alt={activeParentBatchMeta.title || 'Batch'}
                          priority="high"
                          wrapperClassName="w-full h-full overflow-hidden"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <DefaultFolderIcon iconClassName="w-6 h-5" />
                      )}
                    </span>
                    <span
                      className={`text-[17px] sm:text-base font-extrabold truncate tracking-tight ${
                        isPwStormView ? 'text-white' : 'text-[#0F172A] dark:text-white'
                      }`}
                    >
                      {activeParentBatchMeta?.title || 'Batch'}
                    </span>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        playSound('click', soundEnabled);
                        triggerHaptic('light', hapticsEnabled);
                        setIsDevProfileOpen(true);
                      }}
                      aria-label="Edit your profile DP and nickname"
                      title={profileIdentity.customName || profileIdentity.name}
                      className={`no-liquid inline-flex items-center gap-1.5 h-9 pl-1 pr-2.5 rounded-full border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isPwStormView
                          ? 'bg-[#0B152B] hover:bg-[#112244] border-sky-400/35 text-slate-100'
                          : 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-slate-900'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full overflow-hidden border flex items-center justify-center shrink-0 ${
                          isPwStormView
                            ? 'border-sky-400/50 bg-[#071124]'
                            : 'border-sky-300 bg-white'
                        }`}
                      >
                        {profileIdentity.avatarDataUrl ? (
                          <img
                            src={profileIdentity.avatarDataUrl}
                            alt={profileIdentity.customName || profileIdentity.name}
                            className="w-full h-full object-cover object-center"
                          />
                        ) : (
                          <User className={`w-3.5 h-3.5 ${isPwStormView ? 'text-sky-300' : 'text-sky-600'}`} />
                        )}
                      </span>
                      <span className="hidden xs:inline max-w-[84px] truncate text-xs font-bold">
                        {profileIdentity.customName || 'Profile'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleBackOneBatchLevel}
                      className={`no-liquid inline-flex items-center gap-1.5 rounded-full border h-9 px-3.5 sm:px-4 text-[13px] font-semibold sm:font-bold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        isPwStormView
                          ? 'bg-[#0B152B] hover:bg-[#112244] border-sky-400/35 hover:border-sky-400 text-sky-200 shadow-[0_4px_16px_-4px_rgba(56,189,248,0.35)]'
                          : 'bg-white hover:bg-[#EFF6FF] border-[#BFDBFE] hover:border-[#2563EB] text-[#2563EB] sm:text-[#0F172A] shadow-[0_2px_8px_-3px_rgba(37,99,235,0.22)] sm:shadow-sm'
                      }`}
                    >
                      <ArrowLeft
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isPwStormView ? 'text-sky-300' : 'text-[#2563EB]'
                        }`}
                      />
                      <span>{parentBreadcrumbInfo ? 'Back' : 'All Batches'}</span>
                    </button>
                  </div>
                </div>

                <div className="px-3 sm:px-0 space-y-4 sm:space-y-5">
                {/* Compact Search & Category Filter Bar (only shown when subjects or categories are present) */}
                {(() => {
                  const showBatchSearch =
                    (subBatchFolders.length === 0 || effectiveBatchView === 'science_and_fun') &&
                    batchSubjectList.length > 0;
                  const showBatchCategories =
                    effectiveBatchView === 'udaan_10' || effectiveBatchView === 'project_45';
                  if (!showBatchSearch && !showBatchCategories) return null;

                  return (
                    <div className="sapro-web-panel rounded-[20px] sm:rounded-[22px] p-3.5 sm:p-4 space-y-3">
                      {showBatchSearch && (
                        <div className="relative w-full md:w-80">
                          <Search
                            className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${
                              isPwStormView ? 'text-sky-300/70' : 'text-[#64748B]'
                            }`}
                          />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search subjects..."
                            className={`sapro-web-input w-full h-10 rounded-xl pl-10 pr-9 text-xs sm:text-sm font-medium focus:outline-none transition-all ${
                              isPwStormView
                                ? 'text-white placeholder:text-slate-400'
                                : 'text-[#0F172A] placeholder:text-[#94A3B8]'
                            }`}
                          />
                          {searchQuery && (
                            <button
                              type="button"
                              onClick={() => setSearchQuery('')}
                              aria-label="Clear search"
                              className={`no-liquid absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer ${
                                isPwStormView
                                  ? 'text-slate-400 hover:text-white'
                                  : 'text-[#64748B] hover:text-[#0F172A]'
                              }`}
                            >
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}

                      {showBatchCategories && (
                        <div
                          className={`flex items-center gap-1.5 p-1 rounded-xl border overflow-x-auto scrollbar-none ${
                            isPwStormView
                              ? 'bg-[#071124]/90 border-sky-400/25'
                              : 'bg-[#F4F6F9] border-[#E2E8F0]'
                          }`}
                        >
                          {CATEGORY_TABS.map((cat) => {
                            const isActive = selectedCategory === cat;
                            return (
                              <button
                                key={cat}
                                type="button"
                                onClick={() => {
                                  if (selectedCategory !== cat) {
                                    emitCrispBlurTransition('micro');
                                  }
                                  setSelectedCategory(cat);
                                  playSound('click', soundEnabled);
                                  triggerHaptic('light', hapticsEnabled);
                                }}
                                className={`no-liquid inline-flex items-center justify-center rounded-lg h-9 px-3.5 sm:px-4 text-xs sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                                  isActive
                                    ? isPwStormView
                                      ? 'bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-[0_6px_18px_-6px_rgba(56,189,248,0.65)]'
                                      : 'bg-[#2563EB] text-white shadow-[0_6px_16px_-6px_rgba(37,99,235,0.55)]'
                                    : isPwStormView
                                    ? 'text-slate-300 hover:text-white hover:bg-[#102040]'
                                    : 'text-[#64748B] hover:text-[#0F172A] hover:bg-white'
                                }`}
                              >
                                {cat}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Clean 16:9 Sub-Batch Poster Cards (Project 45, Custom Sub-Batches) */}
                {subBatchFolders.length > 0 && renderScreenshotStyledBatchCards()}

                {/* Subject Directory — Single-Column Full-Width Rows */}
                {(subBatchFolders.length === 0 || effectiveBatchView === 'science_and_fun') && (
                  <>
                    {batchSubjectList.length === 0 ? (
                      <div className="sapro-web-panel rounded-2xl p-8 sm:p-10 text-center space-y-2.5">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center mx-auto border ${
                            isPwStormView
                              ? 'bg-[#0B152B] border-sky-400/35 text-sky-300'
                              : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#2563EB]'
                          }`}
                        >
                          <Folder className="w-5 h-5" />
                        </div>
                        <h3
                          className={`text-base font-bold ${
                            isPwStormView ? 'text-white' : 'text-[#0F172A] dark:text-white'
                          }`}
                        >
                          No Content Added Yet
                        </h3>
                      </div>
                    ) : filteredSubjects.length === 0 ? (
                      <div className="sapro-web-panel rounded-2xl p-8 text-center">
                        <p
                          className={`text-sm font-medium ${
                            isPwStormView ? 'text-slate-300' : 'text-[#64748B]'
                          }`}
                        >
                          No subjects matched your search
                        </p>
                      </div>
                    ) : (
                      <div
                        key={`clean-subj-list-${selectedCategory}`}
                        className="sapro-subtab-blur-in sapro-hover-scope space-y-2.5 sm:space-y-3"
                      >
                        {filteredSubjects.map((s, idx) => {
                          const stats = getNextToppersFolderStats(s.id);
                          const customOverrideDp = folderDpOverrides[s.id];
                          const rawCandidateDp = customOverrideDp || s.avatarUrl || '';
                          const dpImage =
                            rawCandidateDp === EXTRA_BATCH_DPS.aarambh &&
                            !s.id.toLowerCase().includes('aarambh')
                              ? ''
                              : rawCandidateDp;
                          const isVideoUrl = Boolean(
                            dpImage && (dpImage.endsWith('.mp4') || dpImage.endsWith('.webm'))
                          );

                          const statsSummary = `Folders: ${stats.folders}, PDFs: ${stats.docs}, Videos: ${stats.lectures}, Tests: ${stats.tests}`;

                          return (
                            <motion.div
                              key={s.id}
                              {...getFolderPopMotion(idx)}
                              data-cursor-target="card"
                              onClick={() => handleSelectSubject(s.id)}
                              className="sapro-web-card group w-full min-w-0 rounded-[18px] sm:rounded-2xl p-3 sm:p-3.5 md:p-4 flex items-center gap-3 sm:gap-4 cursor-pointer"
                            >
                              <div
                                className={`relative w-[78px] aspect-[3/2] sm:w-[114px] overflow-hidden rounded-[12px] sm:rounded-xl border shrink-0 shadow-xs ${
                                  isPwStormView
                                    ? 'border-sky-400/25 bg-[#071124]'
                                    : 'border-[#CFE3FD] bg-[#EFF6FF]'
                                }`}
                              >
                                {isVideoUrl ? (
                                  <MpsDpVideo
                                    alt={s.title}
                                    className="w-full h-full object-cover object-center transition-transform duration-100 ease-out group-hover:scale-[1.04]"
                                  />
                                ) : (
                                  <ProgressiveFolderImage
                                    src={dpImage}
                                    alt={s.title}
                                    priority="high"
                                    wrapperClassName="absolute inset-0 w-full h-full overflow-hidden"
                                    className="w-full h-full object-cover object-center transition-transform duration-100 ease-out group-hover:scale-[1.04]"
                                  />
                                )}
                              </div>

                              <div className="min-w-0 flex-1 space-y-1">
                                <h4
                                  className={`text-[14.5px] sm:text-[16px] font-bold transition-colors duration-75 leading-snug break-words ${
                                    isPwStormView
                                      ? 'text-white group-hover:text-sky-300'
                                      : 'text-[#0F172A] dark:text-white group-hover:text-[#2563EB]'
                                  }`}
                                >
                                  {s.title}
                                </h4>
                                <p
                                  aria-label={statsSummary}
                                  className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] sm:text-[12.5px] font-medium leading-snug tabular-nums ${
                                    isPwStormView ? 'text-slate-300' : 'text-[#64748B]'
                                  }`}
                                >
                                  <span>Folders: {stats.folders}</span>
                                  <span>PDFs: {stats.docs}</span>
                                  <span>Videos: {stats.lectures}</span>
                                  <span>Tests: {stats.tests}</span>
                                </p>
                              </div>

                              <span
                                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] sm:rounded-xl border flex items-center justify-center shrink-0 transition-[transform,background-color,border-color] duration-75 group-hover:translate-x-0.5 ${
                                  isPwStormView
                                    ? 'bg-[#0B152B] border-sky-400/30 text-sky-300 group-hover:bg-[#102347] group-hover:border-sky-400/70'
                                    : 'bg-white border-[#CFE3FD] text-[#2563EB] group-hover:bg-[#EFF6FF] group-hover:border-[#93C5FD] shadow-[0_1px_4px_rgba(37,99,235,0.10)]'
                                }`}
                              >
                                <ChevronRight className="w-4 h-4 stroke-[2.2]" />
                              </span>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
                </div>
              </div>
            </motion.div>
          )}
      </div>

      {!isAdmin && (
        <>
          <AdminPinModal
            isOpen={isPwKeyModalOpen}
            onClose={() => {
              setIsPwKeyModalOpen(false);
              setPendingPwUnlockTarget(null);
            }}
            onSuccess={() => {
              const target = pendingPwUnlockTarget;
              unlockPwBatchSession();
              setPwUnlocked(true);
              setIsPwKeyModalOpen(false);
              setPendingPwUnlockTarget(null);
              showToast('Physics Wallah unlocked!', 'success');
              if (target?.kind === 'subject' && target.id) {
                saveNavLevelScrollPosition(`batch-${effectiveBatchView}`);
                openFolderWithLoading(
                  () => {
                    onSelectSubject(target.id);
                    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                  },
                  {
                    label: `Loading ${target.title || 'Subject'}...`,
                    tone: 'dark'
                  }
                );
              } else if (target?.id) {
                proceedOpenBatch(target.id);
              }
            }}
            title={pendingPwUnlockTarget?.title || 'Physics Wallah Locked'}
            subtitle="Enter Physics Wallah passcode to unlock batch"
            inputLabel="PW Passcode"
            placeholder="Enter PW passcode..."
            verifyOnly={true}
            onVerifyPasscode={verifyPwPasscode}
            soundEnabled={soundEnabled}
            hapticsEnabled={hapticsEnabled}
            showToast={showToast}
          />

          <AdminPinModal
            isOpen={isMissionJeetPinModalOpen}
            onClose={() => {
              setIsMissionJeetPinModalOpen(false);
              setPendingMissionJeetTarget(null);
            }}
            onSuccess={() => {
              const target = pendingMissionJeetTarget;
              unlockMissionJeetSession();
              setMissionJeetUnlocked(true);
              setIsMissionJeetPinModalOpen(false);
              setPendingMissionJeetTarget(null);
              showToast(`${target?.title || 'Missionjeet Batch'} unlocked!`, 'success');
              if (target?.kind === 'subject') {
                saveNavLevelScrollPosition(`batch-${effectiveBatchView}`);
                openFolderWithLoading(
                  () => {
                    onSelectSubject(target.id);
                    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                  },
                  {
                    label: `Loading ${target.title || 'Subject'}...`,
                    tone: isPwStormView ? 'dark' : isNextToppersView ? 'emerald' : 'blue'
                  }
                );
              } else if (target?.id) {
                proceedOpenBatch(target.id);
              }
            }}
            title={pendingMissionJeetTarget?.title || 'Missionjeet Batch Locked'}
            subtitle="Enter Admin Portal keycode to unlock Missionjeet batch"
            verifyOnly={true}
            soundEnabled={soundEnabled}
            hapticsEnabled={hapticsEnabled}
            showToast={showToast}
          />
        </>
      )}

      <DeviceProfileModal
        isOpen={isDevProfileOpen}
        onClose={() => setIsDevProfileOpen(false)}
      />
    </div>
  );
};
