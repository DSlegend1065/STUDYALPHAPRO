import React, { useState, useMemo, useEffect, useLayoutEffect } from 'react';
import { motion } from 'framer-motion';
import { useStudy } from '../context/StudyContext';
import { NEXT_TOPPERS_SUBJECT_DPS, EXTRA_BATCH_DPS } from '../data/initialData';
import {
  doesMaterialBelongToSubject,
  doesMaterialMatchCourseSection,
  doesMaterialMatchCourseTrack,
  resolveConsolidatedScienceSubjectId,
  resolveMaterialPrimarySubFolderId,
  getLanguageCourseTracksForSubject,
  getCourseSectionsForTrack,
  LanguageCourseTrackId,
  LanguageCourseSectionId
} from '../utils/scienceConsolidation';
import { StudyMaterial } from '../types';
import { LecturePreviewRow } from '../components/LecturePreviewRow';
import { isDirectVideoFileUrl, extractYouTubeId, isProtonDriveUrl, isWebLinkResource, resolveMediaUrl } from '../utils/driveUtils';
import { deduplicateMaterialsList } from '../utils/materialDedupe';
import { isCloudFileUrl, prefetchCloudFile } from '../utils/cloudFileStorage';
import {
  prefetchPdfStream,
  triggerDirectMaterialDownload
} from '../utils/directDownloadService';
import { prefetchDriveVideoResolve } from '../services/googleWorkspaceService';
import { schedulePredictiveVideoPreload } from '../services/predictiveVideoPreloader';
import { prewarmVideoDurations } from '../utils/videoDurationService';
import {
  ArrowLeft,
  Search,
  FileText,
  Play,
  Trash2,
  ChevronRight,
  Download,
  ExternalLink,
  ListChecks,
  X,
  UploadCloud,
  Lock
} from 'lucide-react';
import { AdminPinModal } from '../components/AdminPinModal';
import { ExclusiveVideoUploadModal } from '../components/ExclusiveVideoUploadModal';
import { LectureThumbnailModal } from '../components/LectureThumbnailModal';
import {
  isOnlineMcqUnlocked,
  unlockOnlineMcqSession,
  isPwBatchUnlocked,
  unlockPwBatchSession
} from '../utils/protectedAccess';
import { verifyPwPasscode } from '../services/pwKeyCodeConfigService';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { DefaultFolderIcon, ProgressiveFolderImage } from '../components/ProgressiveFolderImage';
import { MpsDpVideo } from '../components/MpsDpVideo';
import { MPS_GLASS_SOURCES } from '../assets/mpsGlassAssets';
import { useMotionBlur, emitCrispBlurTransition } from '../context/MotionBlurContext';
import {
  PageLoadingScreen,
  PageLoaderTone
} from '../components/PageTransitionLoader';

const AARAMBH_BATCH_SUBJECT_IDS = new Set([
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
]);

const FAST_EASE = [0.16, 1, 0.3, 1] as const;

const getCardPopMotion = (idx: number, isLowEnd: boolean) => {
  const cappedIdx = Math.min(idx, 4);
  return {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    transition: {
      duration: isLowEnd ? 0.08 : 0.11,
      ease: FAST_EASE,
      delay: cappedIdx * 0.008
    }
  };
};

interface SubjectMaterialsPageProps {
  onBack: () => void;
  onResetToBatches?: () => void;
  activeBatchId?: string | null;
  activeBatchTitle?: string | null;
  onOpenMistakeModal?: () => void;
  onOpenAdmin?: () => void;
}

export const SubjectMaterialsPage: React.FC<SubjectMaterialsPageProps> = ({
  onBack,
  onResetToBatches,
  activeBatchId,
  activeBatchTitle
}) => {
  const {
    subjects,
    subFolders,
    studyMaterials,
    customFolders,
    folderDpOverrides,
    selectedSubjectId,
    selectedSubFolderId,
    setSelectedSubFolderId,
    setActivePreviewMaterial,
    updateStudyMaterial,
    deleteStudyMaterial,
    isAdmin,
    pwKeyCodeRequired,
    soundEnabled,
    hapticsEnabled,
    showToast,
    openFolderWithLoading,
    isCatalogSyncing
  } = useStudy();
  const { isLowEndDevice } = useMotionBlur();

  const [selectedCourseTrackId, setSelectedCourseTrackId] = useState<LanguageCourseTrackId | null>(null);
  const [selectedCourseSectionId, setSelectedCourseSectionId] = useState<LanguageCourseSectionId | null>(null);
  const [localSearch, setLocalSearch] = useState('');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState<number>(24);
  const [pwUnlocked, setPwUnlocked] = useState<boolean>(() => isPwBatchUnlocked());
  const [isPwUnlockModalOpen, setIsPwUnlockModalOpen] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [onlineMcqUnlocked, setOnlineMcqUnlocked] = useState<boolean>(() => isOnlineMcqUnlocked());
  const [isOnlineMcqPinModalOpen, setIsOnlineMcqPinModalOpen] = useState<boolean>(false);
  const [pendingOnlineMcqOpen, setPendingOnlineMcqOpen] = useState<boolean>(false);
  const [editingThumbMaterial, setEditingThumbMaterial] = useState<StudyMaterial | null>(null);

  useEffect(() => {
    setSelectedCourseTrackId(null);
    setSelectedCourseSectionId(null);
  }, [selectedSubjectId]);

  useEffect(() => {
    setVisibleCount(24);
  }, [selectedCourseTrackId, selectedCourseSectionId, selectedSubFolderId, selectedSubjectId, selectedChapter, localSearch]);

  const normalizeSubjectId = (rawId: string | undefined | null): string => {
    const clean = (rawId || '')
      .trim()
      .toLowerCase()
      .replace(/^(aarambh|ar27|snf)[_-]/, '');
    const consolidated = resolveConsolidatedScienceSubjectId(clean, customFolders).toLowerCase();
    if (consolidated === 'maths' || consolidated === 'mathematics') return 'math';
    if (consolidated === 'social' || consolidated === 'social_science' || consolidated === 'social_studies') return 'sst';
    if (consolidated === 'mps') return 'mps_works';
    return consolidated;
  };

  const subject = useMemo(() => {
    const exactMatch = subjects.find((s) => s.id === selectedSubjectId);
    if (exactMatch) return exactMatch;

    const targetNorm = normalizeSubjectId(selectedSubjectId);
    if (targetNorm === 'science') {
      return {
        id: 'science',
        title: 'Science',
        code: 'SCI-101',
        description: 'Physics, Chemistry & Biology Complete Lectures, Notes, DPPs & Tests.',
        gradient: 'from-emerald-600 via-teal-600 to-cyan-600',
        accentHex: '#10b981',
        badgeBg: 'bg-emerald-500/15 border-emerald-500/30',
        badgeText: 'text-emerald-400',
        iconName: 'Atom',
        dpGradient: 'from-emerald-600 via-teal-700 to-cyan-800',
        symbol: 'SCI',
        avatarUrl: '/IMG_20261013_231032.jpg',
        allowedSubFolders: ['lecture', 'notes', 'dpp', 'qna', 'online_mcq', 'acp']
      };
    }
    return (
      subjects.find((s) => normalizeSubjectId(s.id) === targetNorm) ||
      subjects[0]
    );
  }, [subjects, selectedSubjectId]);

  const safeSubjectId = subject?.id || '';

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [safeSubjectId, selectedCourseTrackId, selectedCourseSectionId, selectedSubFolderId]);

  const isMpsSubject = safeSubjectId === 'mps_works' || safeSubjectId === 'mps';
  const isPwBatchSubject = useMemo(() => {
    const bLower = (activeBatchId || '').trim().toLowerCase();
    if (bLower === 'pw' || bLower === 'project_45' || bLower === 'udaan_10') return true;
    const sLower = safeSubjectId.trim().toLowerCase();
    if (
      sLower === 'pw' ||
      sLower === 'project_45' ||
      sLower === 'udaan_10' ||
      sLower.startsWith('p45_') ||
      sLower.startsWith('udaan_')
    ) {
      return true;
    }
    const visited = new Set<string>();
    let cursor = sLower;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const cf = customFolders.find((f) => f.id.toLowerCase() === cursor);
      if (!cf) break;
      const pLower = (cf.parentId || '').trim().toLowerCase();
      if (pLower === 'pw' || pLower === 'project_45' || pLower === 'udaan_10') return true;
      cursor = pLower;
    }
    return false;
  }, [activeBatchId, safeSubjectId, customFolders]);

  const isNextToppersTheme = useMemo(() => {
    const batchLower = (activeBatchId || '').trim().toLowerCase();
    const subLower = safeSubjectId.toLowerCase();
    const isNtId = (id: string) =>
      id === 'next_toppers' || id === 'aarambh' || id === 'abhay_26';

    if (isNtId(batchLower)) return true;
    if (
      AARAMBH_BATCH_SUBJECT_IDS.has(subLower) ||
      subLower.startsWith('abhay_') ||
      subLower.startsWith('aarambh_') ||
      subLower.startsWith('next_toppers')
    ) {
      return true;
    }

    const visited = new Set<string>();
    let cursor = batchLower || subLower;
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      if (isNtId(cursor)) return true;
      const cf = customFolders.find((f) => f.id.toLowerCase() === cursor);
      if (!cf) break;
      const pLower = (cf.parentId || '').trim().toLowerCase();
      if (isNtId(pLower)) return true;
      cursor = pLower;
    }
    return false;
  }, [activeBatchId, safeSubjectId, customFolders]);

  const isBlueTheme = !isNextToppersTheme;
  const subjectLoaderTone: PageLoaderTone = isPwBatchSubject
    ? 'dark'
    : isNextToppersTheme
    ? 'emerald'
    : 'blue';

  const isPwLocked = !isAdmin && isPwBatchSubject && pwKeyCodeRequired && !pwUnlocked;

  useEffect(() => {
    if (!pwKeyCodeRequired && isPwUnlockModalOpen) {
      setIsPwUnlockModalOpen(false);
    }
  }, [pwKeyCodeRequired, isPwUnlockModalOpen]);

  // Prevent cached navigation or deep state from opening Online MCQ without Admin Portal code
  useEffect(() => {
    if (selectedSubFolderId === 'online_mcq' && !isAdmin && !onlineMcqUnlocked) {
      setSelectedSubFolderId(null);
    }
  }, [selectedSubFolderId, isAdmin, onlineMcqUnlocked, setSelectedSubFolderId]);

  const subjectMaterials = useMemo(() => {
    if (!safeSubjectId) return [];
    return studyMaterials.filter((m) =>
      doesMaterialBelongToSubject(m.subjectId, safeSubjectId, customFolders)
    );
  }, [studyMaterials, safeSubjectId, customFolders]);

  const courseTrackOptions = useMemo(
    () => getLanguageCourseTracksForSubject(safeSubjectId),
    [safeSubjectId]
  );
  const hasCourseTrackLevel = courseTrackOptions.length > 0;
  const activeCourseTrack = useMemo(
    () => courseTrackOptions.find((t) => t.id === selectedCourseTrackId) || null,
    [courseTrackOptions, selectedCourseTrackId]
  );

  const courseSectionOptions = useMemo(
    () => (selectedCourseTrackId ? getCourseSectionsForTrack(selectedCourseTrackId) : []),
    [selectedCourseTrackId]
  );
  const hasCourseSectionLevel = courseSectionOptions.length > 0;
  const activeCourseSection = useMemo(
    () => courseSectionOptions.find((s) => s.id === selectedCourseSectionId) || null,
    [courseSectionOptions, selectedCourseSectionId]
  );

  const trackScopedMaterials = useMemo(() => {
    if (!hasCourseTrackLevel) return subjectMaterials;
    if (!selectedCourseTrackId) return subjectMaterials;
    const byTrack = subjectMaterials.filter((m) =>
      doesMaterialMatchCourseTrack(m, selectedCourseTrackId, customFolders)
    );
    if (!hasCourseSectionLevel || !selectedCourseSectionId) {
      return deduplicateMaterialsList(byTrack);
    }
    return deduplicateMaterialsList(
      byTrack.filter((m) =>
        doesMaterialMatchCourseSection(m, selectedCourseSectionId, customFolders)
      )
    );
  }, [
    hasCourseTrackLevel,
    selectedCourseTrackId,
    hasCourseSectionLevel,
    selectedCourseSectionId,
    subjectMaterials,
    customFolders
  ]);

  const getCourseTrackStats = (trackId: LanguageCourseTrackId) => {
    const matched = deduplicateMaterialsList(
      subjectMaterials.filter((m) =>
        doesMaterialMatchCourseTrack(m, trackId, customFolders)
      )
    );
    let lectures = 0;
    let docs = 0;
    for (const m of matched) {
      if (resolveMaterialPrimarySubFolderId(m) === 'lecture') lectures += 1;
      else docs += 1;
    }
    return { lectures, docs, total: lectures + docs };
  };

  const getCourseSectionStats = (sectionId: LanguageCourseSectionId) => {
    const matched = deduplicateMaterialsList(
      subjectMaterials.filter((m) =>
        doesMaterialMatchCourseSection(m, sectionId, customFolders)
      )
    );
    let videos = 0;
    let pdfs = 0;
    let tests = 0;
    const populatedSubFolders = new Set<string>();
    for (const m of matched) {
      const sfId = resolveMaterialPrimarySubFolderId(m);
      populatedSubFolders.add(sfId);
      if (sfId === 'lecture' || m.type === 'video') {
        videos += 1;
      } else if (sfId === 'online_mcq' || sfId === 'qna' || m.type === 'link') {
        tests += 1;
      } else {
        pdfs += 1;
      }
    }
    return {
      folders: populatedSubFolders.size,
      pdfs,
      videos,
      tests,
      total: pdfs + videos + tests
    };
  };

  const currentSubFolders = useMemo(() => {
    const populatedBuckets = new Set(
      trackScopedMaterials.map((m) => resolveMaterialPrimarySubFolderId(m))
    );
    return subFolders.filter((sf) => {
      if (sf.id === 'test') return false;
      if (sf.id === 'online_mcq' || sf.id === 'qna') return true;
      if (populatedBuckets.has(sf.id)) return true;
      if (!subject) return true;
      const baseSid = normalizeSubjectId(safeSubjectId).replace(/^(udaan|p45|abhay)_/, '');
      if (subject.allowedSubFolders && subject.allowedSubFolders.length > 0) {
        return subject.allowedSubFolders.includes(sf.id);
      }
      if (['math', 'maths'].includes(baseSid) && sf.id === 'acp') return false;
      if (['physics', 'chemistry', 'biology', 'science'].includes(baseSid) && sf.id === 'module') return false;
      if (['english', 'hindi', 'hindi_b', 'sanskrit', 'sst', 'social'].includes(baseSid) && ['acp', 'module'].includes(sf.id)) return false;
      return true;
    });
  }, [subFolders, subject, safeSubjectId, trackScopedMaterials]);

  const activeMaterials = useMemo(() => {
    if (!selectedSubFolderId) return [];

    const filtered = trackScopedMaterials
      .filter((m) => {
        if (resolveMaterialPrimarySubFolderId(m) !== selectedSubFolderId) {
          return false;
        }

        if (selectedChapter !== 'all' && m.chapter?.trim() !== selectedChapter) {
          return false;
        }

        if (localSearch.trim()) {
          const q = localSearch.toLowerCase();
          const match =
            m.title.toLowerCase().includes(q) ||
            (m.chapter || '').toLowerCase().includes(q) ||
            (m.description || '').toLowerCase().includes(q);
          if (!match) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
        const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
        if (orderA !== orderB) return orderA - orderB;
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      });

    return deduplicateMaterialsList(filtered);
  }, [trackScopedMaterials, selectedSubFolderId, selectedChapter, localSearch]);

  const visibleMaterials = useMemo(() => {
    return activeMaterials.slice(0, visibleCount);
  }, [activeMaterials, visibleCount]);

  // Pre-warm video durations as soon as a subject opens so durations appear immediately inside lecture preview boxes.
  useEffect(() => {
    if (subjectMaterials.length === 0) return;
    if (selectedSubFolderId && selectedSubFolderId !== 'lecture') return;

    const timer = window.setTimeout(() => {
      const videoCandidates = subjectMaterials
        .filter((m) => {
          const sub = (m.subFolderId || '').trim().toLowerCase();
          if (sub === 'photos' || m.type === 'photo') return false;
          return (
            sub === 'lecture' ||
            m.type === 'video' ||
            normalizeSubjectId(m.subjectId) === 'marathon'
          );
        })
        .sort((a, b) => {
          const orderA = typeof a.orderIndex === 'number' ? a.orderIndex : Infinity;
          const orderB = typeof b.orderIndex === 'number' ? b.orderIndex : Infinity;
          if (orderA !== orderB) return orderA - orderB;
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        })
        .map((m) => (m.driveUrl || m.pdfUrl || '').trim())
        .filter(Boolean);

      if (videoCandidates.length > 0) {
        prewarmVideoDurations(videoCandidates, 6);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [subjectMaterials, selectedSubFolderId]);

  // Course-progress predictive pre-loading: pre-buffers the next 30 seconds of the highest-probability videos
  useEffect(() => {
    if (studyMaterials.length === 0) return;
    const isLectureView = !selectedSubFolderId || selectedSubFolderId === 'lecture';
    if (!isLectureView) return;

    const timer = window.setTimeout(() => {
      schedulePredictiveVideoPreload(
        {
          allMaterials: studyMaterials,
          selectedSubjectId: safeSubjectId || selectedSubjectId,
          selectedSubFolderId: selectedSubFolderId || 'lecture',
          selectedCategoryFolderId: selectedCourseSectionId || selectedCourseTrackId,
          selectedChapter,
          maxCandidates: 2
        },
        220
      );
    }, 280);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    selectedCourseTrackId,
    selectedCourseSectionId,
    selectedSubFolderId,
    selectedSubjectId,
    safeSubjectId,
    selectedChapter,
    studyMaterials
  ]);

  const warmVideoMaterialUrl = (rawUrl: string) => {
    if (!rawUrl) return;
    if (isCloudFileUrl(rawUrl)) {
      prefetchCloudFile(rawUrl);
    } else {
      prefetchDriveVideoResolve(rawUrl);
    }
  };

  const handleSelectCourseTrack = (trackId: LanguageCourseTrackId) => {
    if (trackId === selectedCourseTrackId) return;
    const trackLabel =
      courseTrackOptions.find((t) => t.id === trackId)?.title || 'Course Track';
    openFolderWithLoading(
      () => {
        setSelectedCourseTrackId(trackId);
        setSelectedCourseSectionId(null);
        setSelectedSubFolderId(null);
        setSelectedChapter('all');
        setLocalSearch('');
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      },
      {
        label: `Loading ${trackLabel}...`,
        tone: subjectLoaderTone
      }
    );
  };

  const handleSelectCourseSection = (sectionId: LanguageCourseSectionId) => {
    if (sectionId === selectedCourseSectionId) return;
    const sectionLabel =
      courseSectionOptions.find((s) => s.id === sectionId)?.title || 'Section';
    openFolderWithLoading(
      () => {
        setSelectedCourseSectionId(sectionId);
        setSelectedSubFolderId(null);
        setSelectedChapter('all');
        setLocalSearch('');
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      },
      {
        label: `Loading ${sectionLabel}...`,
        tone: subjectLoaderTone
      }
    );
  };

  const handleSelectSubFolder = (sfId: string) => {
    if (sfId === 'online_mcq' && !isAdmin && !onlineMcqUnlocked) {
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      emitCrispBlurTransition('micro');
      setPendingOnlineMcqOpen(true);
      setIsOnlineMcqPinModalOpen(true);
      return;
    }
    if (sfId === selectedSubFolderId) return;
    const sfTitle = subFolders.find((sf) => sf.id === sfId)?.title || 'Folder';
    openFolderWithLoading(
      () => {
        setSelectedSubFolderId(sfId);
        setSelectedChapter('all');
        setLocalSearch('');
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      },
      {
        label: `Loading ${sfTitle}...`,
        tone: subjectLoaderTone
      }
    );
  };

  const handleBackNavigation = () => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
    if (selectedSubFolderId) {
      emitCrispBlurTransition('crisp');
      setSelectedSubFolderId(null);
      return;
    }
    if (hasCourseSectionLevel && selectedCourseSectionId) {
      emitCrispBlurTransition('crisp');
      setSelectedCourseSectionId(null);
      setSelectedChapter('all');
      setLocalSearch('');
      return;
    }
    if (hasCourseTrackLevel && selectedCourseTrackId) {
      emitCrispBlurTransition('crisp');
      setSelectedCourseTrackId(null);
      setSelectedCourseSectionId(null);
      setSelectedChapter('all');
      setLocalSearch('');
      return;
    }
    onBack();
  };

  const prepareMaterialForPreview = (mat: StudyMaterial): StudyMaterial => {
    const cleanSub = (mat.subFolderId || '').trim().toLowerCase();
    return {
      ...mat,
      subFolderId: cleanSub || mat.subFolderId
    };
  };

  const isYouTubeMaterial = (mat: StudyMaterial): boolean => {
    const rawUrl = mat.driveUrl || mat.pdfUrl || '';
    if (!rawUrl) return false;
    return Boolean(extractYouTubeId(rawUrl));
  };

  const handleOpenMaterial = (mat: StudyMaterial) => {
    const normalizedMat = prepareMaterialForPreview(mat);
    const openUrl = (normalizedMat.driveUrl || normalizedMat.pdfUrl || '').trim();
    const openSub = (normalizedMat.subFolderId || '').trim().toLowerCase();
    const isVideoLectureItem = normalizedMat.type === 'video' || openSub === 'lecture';
    if (
      openUrl &&
      !isYouTubeMaterial(normalizedMat) &&
      !isProtonDriveUrl(openUrl) &&
      isVideoLectureItem
    ) {
      warmVideoMaterialUrl(openUrl);
    }
    if (isPwLocked) {
      emitCrispBlurTransition('micro');
      setIsPwUnlockModalOpen(true);
      return;
    }

    emitCrispBlurTransition('hard');
    setActivePreviewMaterial(normalizedMat);
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);
  };

  const handleDownloadMaterial = (e: React.MouseEvent, mat: StudyMaterial) => {
    e.stopPropagation();

    playSound('success', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    const dlUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
    if (dlUrl && isProtonDriveUrl(dlUrl)) {
      showToast(`Preparing direct download for "${mat.title}"...`, 'info');
    }

    void triggerDirectMaterialDownload(mat).then((result) => {
      if (result.ok) {
        showToast(result.message || `Downloading "${result.filename}"...`, 'success');
      } else if (result.passwordRequired) {
        showToast(result.message || 'Password required to download this file.', 'info');
        handleOpenMaterial(mat);
      } else {
        showToast(result.message || `Could not download "${mat.title}".`, 'error');
      }
    });
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (confirmDeleteId === id) {
      setConfirmDeleteId(null);
      if (!isAdmin) {
        showToast('Admin access required to delete materials.', 'error');
        return;
      }
      await deleteStudyMaterial(id);
    } else {
      setConfirmDeleteId(id);
      showToast('Tap delete again to confirm permanent removal', 'info');
      setTimeout(() => setConfirmDeleteId((curr) => (curr === id ? null : curr)), 3200);
    }
  };

  const isLectureFolder = selectedSubFolderId === 'lecture';
  const isPhotosFolder = selectedSubFolderId === 'photos';

  if (!subject) {
    return null;
  }

  if (isPwLocked) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md rounded-[24px] bg-[#0B152B]/95 border border-sky-400/30 p-6 sm:p-8 text-center space-y-5 shadow-[0_24px_60px_-20px_rgba(2,132,199,0.45)]">
          <div className="w-14 h-14 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-sky-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
              Physics Wallah Locked
            </h2>
            <p className="text-xs sm:text-sm text-slate-300">
              Enter the Physics Wallah passcode to unlock {subject.title}.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onBack}
              className="no-liquid px-4 py-2.5 rounded-xl text-xs font-bold border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 cursor-pointer"
            >
              Go Back
            </button>
            <button
              type="button"
              onClick={() => setIsPwUnlockModalOpen(true)}
              className="no-liquid px-5 py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-sky-500 to-blue-600 hover:brightness-105 text-white shadow-lg shadow-sky-500/25 cursor-pointer"
            >
              Enter Passcode
            </button>
          </div>
        </div>
        <AdminPinModal
          isOpen={isPwUnlockModalOpen}
          onClose={() => setIsPwUnlockModalOpen(false)}
          onSuccess={() => {
            unlockPwBatchSession();
            setPwUnlocked(true);
            setIsPwUnlockModalOpen(false);
            showToast('Physics Wallah unlocked!', 'success');
          }}
          title="Physics Wallah Locked"
          subtitle={`Enter Physics Wallah passcode to unlock ${subject.title}`}
          inputLabel="PW Passcode"
          placeholder="Enter PW passcode..."
          verifyOnly={true}
          onVerifyPasscode={verifyPwPasscode}
          soundEnabled={soundEnabled}
          hapticsEnabled={hapticsEnabled}
          showToast={showToast}
        />
      </div>
    );
  }

  const getSubFolderStats = (sfId: string) => {
    let videos = 0;
    let pdfs = 0;
    let tests = 0;
    for (const m of trackScopedMaterials) {
      if (resolveMaterialPrimarySubFolderId(m) !== sfId) continue;
      if (sfId === 'lecture' || m.type === 'video') {
        videos += 1;
      } else if (sfId === 'online_mcq' || sfId === 'qna' || m.type === 'link') {
        tests += 1;
      } else {
        pdfs += 1;
      }
    }
    return { videos, pdfs, tests, total: videos + pdfs + tests };
  };

  const activeTopDpUrl = useMemo(() => {
    if (isNextToppersTheme) {
      return '/a_polished_high_contrast_futuristic_neon_gaming.png';
    }
    if (isMpsSubject) {
      return (
        folderDpOverrides['mps'] ||
        folderDpOverrides['mps_works'] ||
        subject.avatarUrl ||
        EXTRA_BATCH_DPS.mps_works
      );
    }
    if (isPwBatchSubject) {
      return folderDpOverrides['pw'] || EXTRA_BATCH_DPS.pw;
    }
    if (activeBatchId && folderDpOverrides[activeBatchId]) {
      return folderDpOverrides[activeBatchId];
    }
    if (activeBatchId === 'science_and_fun') {
      return EXTRA_BATCH_DPS.science_and_fun;
    }
    return (
      folderDpOverrides[safeSubjectId] ||
      subject.avatarUrl ||
      ''
    );
  }, [
    isNextToppersTheme,
    isMpsSubject,
    isPwBatchSubject,
    activeBatchId,
    folderDpOverrides,
    safeSubjectId,
    subject.avatarUrl
  ]);

  const isTopDpVideo = Boolean(
    activeTopDpUrl && (activeTopDpUrl.endsWith('.mp4') || activeTopDpUrl.endsWith('.webm'))
  );

  const topBrandPrimary = isNextToppersTheme
    ? 'StudyAlpha'
    : isMpsSubject
    ? 'Study with'
    : isPwBatchSubject
    ? 'Physics'
    : activeBatchTitle || subject.title;

  const topBrandAccent = isNextToppersTheme
    ? 'Pro'
    : isMpsSubject
    ? 'Alpha'
    : isPwBatchSubject
    ? 'Wallah'
    : '';

  const barSurfaceClass = isBlueTheme ? 'sapro-web-bar' : 'nt-web-bar';
  const panelSurfaceClass = isBlueTheme ? 'sapro-web-panel' : 'nt-web-panel';
  const cardSurfaceClass = isBlueTheme ? 'sapro-web-card' : 'nt-web-card';
  const inputSurfaceClass = isBlueTheme ? 'sapro-web-input' : 'nt-web-input';

  return (
    <div
      key={selectedSubjectId}
      className={`relative min-h-[78vh] max-w-6xl mx-auto px-0 sm:px-2 select-none ${
        isPwBatchSubject ? 'text-slate-100' : 'text-[#0F172A] dark:text-[#F2F4F8]'
      }`}
    >
      <div className="relative z-10 space-y-4 sm:space-y-5 pb-10">
        {/* Minimal Sticky Top Header */}
        <div
          className={`sticky top-0 sm:top-3 z-40 ${barSurfaceClass} w-full rounded-none sm:rounded-2xl border-x-0 border-t-0 sm:border px-3.5 sm:px-5 pt-[max(0.6rem,env(safe-area-inset-top))] sm:pt-2.5 pb-2.5 flex flex-nowrap items-center justify-between gap-2 sm:gap-3`}
        >
          <button
            type="button"
            onClick={onResetToBatches || onBack}
            className="no-liquid flex items-center gap-2.5 sm:gap-3 min-w-0 cursor-pointer"
          >
            <span
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-[12px] sm:rounded-xl overflow-hidden shrink-0 shadow-xs border flex items-center justify-center ${
                isPwBatchSubject
                  ? 'border-sky-400/35 bg-[#0B152B]'
                  : isBlueTheme
                  ? 'border-[#CFE3FD] bg-[#EFF6FF]'
                  : 'border-slate-200/80 dark:border-white/15 bg-slate-100/80'
              }`}
            >
              {isTopDpVideo ? (
                <MpsDpVideo alt={topBrandPrimary} className="w-full h-full object-cover" />
              ) : activeTopDpUrl ? (
                <ProgressiveFolderImage
                  src={activeTopDpUrl}
                  alt={topBrandPrimary}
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
                isPwBatchSubject ? 'text-white' : 'text-[#0F172A] dark:text-white'
              }`}
            >
              {topBrandPrimary}{' '}
              {topBrandAccent && (
                <span
                  className={
                    isPwBatchSubject
                      ? 'text-sky-400'
                      : isBlueTheme
                      ? 'text-[#2563EB]'
                      : 'text-[#059669] dark:text-emerald-400'
                  }
                >
                  {topBrandAccent}
                </span>
              )}
            </span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  playSound('pop', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setIsUploadModalOpen(true);
                }}
                className={`no-liquid inline-flex items-center justify-center gap-1 sm:gap-1.5 rounded-full h-9 px-3 sm:px-4 text-[12px] sm:text-[13px] font-bold text-white cursor-pointer whitespace-nowrap ${
                  isBlueTheme
                    ? 'bg-gradient-to-r from-[#3B82F6] to-[#2563EB] hover:from-[#2563EB] hover:to-[#1D4ED8] shadow-[0_4px_12px_-4px_rgba(37,99,235,0.55)] transition-all'
                    : 'nt-glow-btn'
                }`}
              >
                <UploadCloud className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">Add</span>
                <span className="hidden sm:inline">Add Material</span>
              </button>
            )}

            <button
              type="button"
              onClick={onResetToBatches || onBack}
              className={`no-liquid inline-flex items-center gap-1.5 rounded-full h-9 px-3.5 sm:px-4 text-[13px] font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                isPwBatchSubject
                  ? 'bg-[#0B152B] hover:bg-[#112244] border border-sky-400/35 hover:border-sky-400 text-sky-200 shadow-[0_4px_16px_-4px_rgba(56,189,248,0.35)] transition-colors'
                  : isBlueTheme
                  ? 'bg-white hover:bg-[#EFF6FF] border border-[#BFDBFE] hover:border-[#2563EB] text-[#2563EB] sm:text-[#0F172A] shadow-[0_2px_8px_-3px_rgba(37,99,235,0.22)] sm:shadow-sm transition-colors'
                  : 'nt-glow-btn-soft'
              }`}
            >
              <ArrowLeft
                className={`w-3.5 h-3.5 shrink-0 ${
                  isPwBatchSubject
                    ? 'text-sky-300'
                    : isBlueTheme
                    ? 'text-[#2563EB]'
                    : 'text-[#15803D]'
                }`}
              />
              <span>All Batches</span>
            </button>
          </div>
        </div>

        <div className="px-3 sm:px-0 space-y-4 sm:space-y-5">
        {/* Crisp Boxed Back Pill & Content Breadcrumb Toolbar */}
        <div className={`${panelSurfaceClass} rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center gap-3 flex-wrap`}>
          <button
            type="button"
            onClick={handleBackNavigation}
            className={`no-liquid inline-flex items-center justify-center gap-1.5 rounded-full text-white h-9 px-4.5 text-xs sm:text-sm font-bold cursor-pointer shrink-0 whitespace-nowrap ${
              isBlueTheme
                ? 'bg-gradient-to-r from-[#3B82F6] to-[#2563EB] hover:from-[#2563EB] hover:to-[#1D4ED8] shadow-[0_4px_14px_-4px_rgba(37,99,235,0.6)] active:scale-[0.98] transition-all'
                : 'nt-glow-btn'
            }`}
          >
            <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Back</span>
          </button>

          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 text-xs sm:text-[13.5px] min-w-0 overflow-x-auto scrollbar-none whitespace-nowrap"
          >
            <button
              type="button"
              onClick={onBack}
              className={`no-liquid font-semibold cursor-pointer transition-colors shrink-0 ${
                isPwBatchSubject
                  ? 'text-slate-300 hover:text-sky-300'
                  : isBlueTheme
                  ? 'text-[#64748B] dark:text-slate-400 hover:text-[#2563EB]'
                  : 'text-[#64748B] dark:text-slate-400 hover:text-[#059669] dark:hover:text-emerald-400'
              }`}
            >
              {isMpsSubject ? 'Batches' : 'Content'}
            </button>

            <ChevronRight
              className={`w-3.5 h-3.5 shrink-0 ${
                isPwBatchSubject ? 'text-slate-500' : 'text-[#94A3B8] dark:text-slate-500'
              }`}
            />

            <button
              type="button"
              onClick={() => {
                setSelectedCourseTrackId(null);
                setSelectedCourseSectionId(null);
                setSelectedSubFolderId(null);
              }}
              className={`no-liquid truncate shrink-0 cursor-pointer transition-colors ${
                selectedSubFolderId || activeCourseTrack || activeCourseSection
                  ? `font-semibold ${
                      isPwBatchSubject
                        ? 'text-slate-300 hover:text-sky-300'
                        : isBlueTheme
                        ? 'text-[#64748B] dark:text-slate-400 hover:text-[#2563EB]'
                        : 'text-[#64748B] dark:text-slate-400 hover:text-[#059669] dark:hover:text-emerald-400'
                    }`
                  : `font-extrabold ${isPwBatchSubject ? 'text-white' : 'text-[#0F172A] dark:text-white'}`
              }`}
            >
              {subject.title}
            </button>

            {activeCourseTrack && (
              <>
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isPwBatchSubject ? 'text-slate-500' : 'text-[#94A3B8] dark:text-slate-500'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCourseSectionId(null);
                    setSelectedSubFolderId(null);
                  }}
                  className={`no-liquid truncate shrink-0 cursor-pointer transition-colors ${
                    selectedSubFolderId || activeCourseSection
                      ? `font-semibold ${
                          isPwBatchSubject
                            ? 'text-slate-300 hover:text-sky-300'
                            : isBlueTheme
                            ? 'text-[#64748B] dark:text-slate-400 hover:text-[#2563EB]'
                            : 'text-[#64748B] dark:text-slate-400 hover:text-[#059669] dark:hover:text-emerald-400'
                        }`
                      : `font-extrabold ${isPwBatchSubject ? 'text-white' : 'text-[#0F172A] dark:text-white'}`
                  }`}
                >
                  {activeCourseTrack.title}
                </button>
              </>
            )}

            {activeCourseSection && (
              <>
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isPwBatchSubject ? 'text-slate-500' : 'text-[#94A3B8] dark:text-slate-500'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setSelectedSubFolderId(null)}
                  className={`no-liquid truncate shrink-0 cursor-pointer transition-colors ${
                    selectedSubFolderId
                      ? `font-semibold ${
                          isPwBatchSubject
                            ? 'text-slate-300 hover:text-sky-300'
                            : isBlueTheme
                            ? 'text-[#64748B] dark:text-slate-400 hover:text-[#2563EB]'
                            : 'text-[#64748B] dark:text-slate-400 hover:text-[#059669] dark:hover:text-emerald-400'
                        }`
                      : `font-extrabold ${isPwBatchSubject ? 'text-white' : 'text-[#0F172A] dark:text-white'}`
                  }`}
                >
                  {activeCourseSection.title}
                </button>
              </>
            )}

            {selectedSubFolderId && (
              <>
                <ChevronRight
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isPwBatchSubject ? 'text-slate-500' : 'text-[#94A3B8] dark:text-slate-500'
                  }`}
                />
                <span
                  className={`font-extrabold shrink-0 ${
                    isPwBatchSubject
                      ? 'text-sky-300'
                      : isBlueTheme
                      ? 'text-[#1D4ED8]'
                      : 'text-[#065F46] dark:text-emerald-300'
                  }`}
                >
                  {selectedSubFolderId === 'photos'
                    ? 'Photos'
                    : subFolders.find((s) => s.id === selectedSubFolderId)?.title || selectedSubFolderId}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Course Tracks, Subfolders, or Materials */}
        {hasCourseTrackLevel && !selectedCourseTrackId ? (
          <motion.div
            key={`tracks-${safeSubjectId}`}
            initial={{ opacity: 0, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.08, ease: FAST_EASE }}
            className="sapro-hover-scope space-y-3"
          >
            {courseTrackOptions.map((track, idx) => {
              const stats = getCourseTrackStats(track.id);
              const countParts = [
                stats.lectures > 0 ? `Videos: ${stats.lectures}` : null,
                stats.docs > 0 ? `PDFs: ${stats.docs}` : null
              ].filter(Boolean);

              return (
                <motion.div
                  key={track.id}
                  {...getCardPopMotion(idx, isLowEndDevice)}
                  data-cursor-target="card"
                  onClick={() => handleSelectCourseTrack(track.id)}
                  className={`${cardSurfaceClass} group w-full rounded-[18px] sm:rounded-2xl px-3 py-2.5 sm:p-4 flex items-center gap-3 sm:gap-4 cursor-pointer`}
                >
                  <div
                    className={`w-11 h-11 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center shrink-0 ${
                      isPwBatchSubject
                        ? 'bg-[#0B152B] border border-sky-400/20'
                        : isBlueTheme
                        ? 'bg-[#EFF6FF]'
                        : 'bg-[#EAF8F0] dark:bg-emerald-500/15'
                    }`}
                  >
                    <svg viewBox="0 0 36 32" className="w-7 h-6 sm:w-9 sm:h-8 block" aria-hidden="true">
                      <path d="M2 6C2 3.79 3.79 2 6 2H13.2C14.26 2 15.28 2.42 16.03 3.17L18.2 5.34C18.67 5.81 19.31 6.08 19.98 6.08H30C32.21 6.08 34 7.87 34 10.08V12H2V6Z" fill="#E8BE42" />
                      <rect x="2" y="8" width="32" height="22" rx="3.5" fill="#F5D55C" />
                    </svg>
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <h4
                      className={`text-[14.5px] sm:text-[16.5px] font-bold transition-colors leading-snug line-clamp-2 sm:truncate tracking-[-0.01em] ${
                        isPwBatchSubject
                          ? 'text-white group-hover:text-sky-300'
                          : isBlueTheme
                          ? 'text-[#111827] dark:text-white group-hover:text-[#2563EB]'
                          : 'text-[#111827] dark:text-white group-hover:text-[#059669] dark:group-hover:text-emerald-300'
                      }`}
                    >
                      {track.title}
                    </h4>
                    <p
                      className={`text-[12px] sm:text-[12.5px] font-normal sm:font-medium tabular-nums leading-snug break-words ${
                        isPwBatchSubject ? 'text-slate-300' : 'text-[#6B7280] dark:text-slate-400'
                      }`}
                    >
                      {countParts.length > 0 ? countParts.join(', ') : track.subtitle}
                    </p>
                  </div>

                  <span
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] sm:rounded-xl border flex items-center justify-center shrink-0 transition-[transform,background-color,border-color] duration-75 group-hover:translate-x-0.5 ${
                      isPwBatchSubject
                        ? 'bg-[#0B152B] border-sky-400/30 text-sky-300 group-hover:bg-[#102347] group-hover:border-sky-400/70 shadow-[0_1px_6px_rgba(2,6,23,0.45)]'
                        : isBlueTheme
                        ? 'bg-white border-[#CFE3FD] text-[#2563EB] group-hover:bg-[#EFF6FF] group-hover:border-[#93C5FD] shadow-[0_1px_4px_rgba(37,99,235,0.10)]'
                        : 'bg-white dark:bg-[#131F30] border-[#DCEEE4] dark:border-slate-700 text-[#0F172A] group-hover:text-[#16A34A] dark:text-emerald-300 group-hover:bg-[#F0FAF4] dark:group-hover:bg-[#064E3B] group-hover:border-[#86EFAC] dark:group-hover:border-[#34D399]/60'
                    }`}
                  >
                    <ChevronRight className="w-4 h-4 stroke-[2.2]" />
                  </span>
                </motion.div>
              );
            })}
          </motion.div>
        ) : hasCourseSectionLevel && !selectedCourseSectionId ? (
          <motion.div
            key={`sections-${safeSubjectId}-${selectedCourseTrackId}`}
            initial={{ opacity: 0, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.08, ease: FAST_EASE }}
            className="sapro-hover-scope space-y-3"
          >
            {courseSectionOptions.map((section, idx) => {
              const stats = getCourseSectionStats(section.id);
              const statsText =
                stats.total > 0
                  ? `Folders: ${stats.folders}, PDFs: ${stats.pdfs}, Videos: ${stats.videos}, Tests: ${stats.tests}`
                  : section.subtitle;

              return (
                <motion.div
                  key={section.id}
                  {...getCardPopMotion(idx, isLowEndDevice)}
                  data-cursor-target="card"
                  onClick={() => handleSelectCourseSection(section.id)}
                  className={`${cardSurfaceClass} group w-full rounded-[18px] sm:rounded-2xl px-3 py-2.5 sm:p-4 flex items-center gap-3 sm:gap-4 cursor-pointer`}
                >
                  <div
                    className={`w-11 h-11 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center shrink-0 ${
                      isPwBatchSubject
                        ? 'bg-[#0B152B] border border-sky-400/20'
                        : isBlueTheme
                        ? 'bg-[#EFF6FF]'
                        : 'bg-[#F0FAF4] border border-[#E2F2E8] dark:bg-emerald-500/15'
                    }`}
                  >
                    <svg viewBox="0 0 36 32" className="w-7 h-6 sm:w-9 sm:h-8 block" aria-hidden="true">
                      <path d="M2 6C2 3.79 3.79 2 6 2H13.2C14.26 2 15.28 2.42 16.03 3.17L18.2 5.34C18.67 5.81 19.31 6.08 19.98 6.08H30C32.21 6.08 34 7.87 34 10.08V12H2V6Z" fill="#E8BE42" />
                      <rect x="2" y="8" width="32" height="22" rx="3.5" fill="#F5D55C" />
                    </svg>
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <h4
                      className={`text-[14.5px] sm:text-[16.5px] font-bold transition-colors leading-snug line-clamp-2 sm:truncate tracking-[-0.01em] ${
                        isPwBatchSubject
                          ? 'text-white group-hover:text-sky-300'
                          : isBlueTheme
                          ? 'text-[#111827] dark:text-white group-hover:text-[#2563EB]'
                          : 'text-[#111827] dark:text-white group-hover:text-[#059669] dark:group-hover:text-emerald-300'
                      }`}
                    >
                      {section.title}
                    </h4>
                    <p
                      className={`text-[12px] sm:text-[12.5px] font-normal sm:font-medium tabular-nums leading-snug break-words ${
                        isPwBatchSubject ? 'text-slate-300' : 'text-[#6B7280] dark:text-slate-400'
                      }`}
                    >
                      {statsText}
                    </p>
                  </div>

                  <span
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] sm:rounded-xl border flex items-center justify-center shrink-0 transition-[transform,background-color,border-color] duration-75 group-hover:translate-x-0.5 ${
                      isPwBatchSubject
                        ? 'bg-[#0B152B] border-sky-400/30 text-sky-300 group-hover:bg-[#102347] group-hover:border-sky-400/70 shadow-[0_1px_6px_rgba(2,6,23,0.45)]'
                        : isBlueTheme
                        ? 'bg-white border-[#CFE3FD] text-[#2563EB] group-hover:bg-[#EFF6FF] group-hover:border-[#93C5FD] shadow-[0_1px_4px_rgba(37,99,235,0.10)]'
                        : 'bg-white dark:bg-[#131F30] border-[#DCEEE4] dark:border-slate-700 text-[#0F172A] group-hover:text-[#16A34A] dark:text-emerald-300 group-hover:bg-[#F0FAF4] dark:group-hover:bg-[#064E3B] group-hover:border-[#86EFAC] dark:group-hover:border-[#34D399]/60'
                    }`}
                  >
                    <ChevronRight className="w-4 h-4 stroke-[2.2]" />
                  </span>
                </motion.div>
              );
            })}
          </motion.div>
        ) : !selectedSubFolderId ? (
          <motion.div
            key={`subfolders-${safeSubjectId}-${selectedCourseTrackId || 'direct'}-${selectedCourseSectionId || 'all'}`}
            initial={{ opacity: 0, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.08, ease: FAST_EASE }}
            className="sapro-hover-scope space-y-3"
          >
            {/* Single-Column Stacked Folder Rows with Warm Amber Folder Icons */}
            {currentSubFolders.map((sf, idx) => {
              const st = getSubFolderStats(sf.id);
              const isLockedOnlineMcq =
                sf.id === 'online_mcq' && !isAdmin && !onlineMcqUnlocked;
              const statsText = isLockedOnlineMcq
                ? 'Locked · Enter Admin Code'
                : `PDFs: ${st.pdfs}, Videos: ${st.videos}, Tests: ${st.tests}`;

              return (
                <motion.div
                  key={sf.id}
                  {...getCardPopMotion(idx, isLowEndDevice)}
                  data-cursor-target="card"
                  onClick={() => handleSelectSubFolder(sf.id)}
                  className={`${cardSurfaceClass} group w-full rounded-[18px] sm:rounded-2xl px-3 py-2.5 sm:p-4 flex items-center gap-3 sm:gap-4 cursor-pointer`}
                >
                  <div
                    className={`w-11 h-11 sm:w-14 sm:h-14 rounded-xl flex items-center justify-center shrink-0 ${
                      isPwBatchSubject
                        ? 'bg-[#0B152B] border border-sky-400/20'
                        : isBlueTheme
                        ? 'bg-[#EFF6FF]'
                        : 'bg-[#F0FAF4] border border-[#E2F2E8] dark:bg-emerald-500/15'
                    }`}
                  >
                    <svg viewBox="0 0 36 32" className="w-7 h-6 sm:w-9 sm:h-8 block" aria-hidden="true">
                      <path d="M2 6C2 3.79 3.79 2 6 2H13.2C14.26 2 15.28 2.42 16.03 3.17L18.2 5.34C18.67 5.81 19.31 6.08 19.98 6.08H30C32.21 6.08 34 7.87 34 10.08V12H2V6Z" fill="#E8BE42" />
                      <rect x="2" y="8" width="32" height="22" rx="3.5" fill="#F5D55C" />
                    </svg>
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <h4
                      className={`text-[14.5px] sm:text-[16.5px] font-bold transition-colors leading-snug line-clamp-2 sm:truncate tracking-[-0.01em] ${
                        isPwBatchSubject
                          ? 'text-white group-hover:text-sky-300'
                          : isBlueTheme
                          ? 'text-[#111827] dark:text-white group-hover:text-[#2563EB]'
                          : 'text-[#111827] dark:text-white group-hover:text-[#059669] dark:group-hover:text-emerald-300'
                      }`}
                    >
                      {sf.title}
                    </h4>
                    <p
                      className={`text-[12px] sm:text-[12.5px] font-normal sm:font-medium tabular-nums line-clamp-2 sm:truncate ${
                        isPwBatchSubject ? 'text-slate-300' : 'text-[#6B7280] dark:text-slate-400'
                      }`}
                    >
                      {statsText}
                    </p>
                  </div>

                  <span
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] sm:rounded-xl border flex items-center justify-center shrink-0 transition-[transform,background-color,border-color] duration-75 ${
                      isLockedOnlineMcq
                        ? isPwBatchSubject
                          ? 'bg-amber-500/20 border-amber-400/40 text-amber-300'
                          : 'bg-amber-50 border-amber-300 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300'
                        : isPwBatchSubject
                        ? 'bg-[#0B152B] border-sky-400/30 text-sky-300 group-hover:bg-[#102347] group-hover:border-sky-400/70 group-hover:translate-x-0.5 shadow-[0_1px_6px_rgba(2,6,23,0.45)]'
                        : isBlueTheme
                        ? 'bg-white border-[#CFE3FD] text-[#2563EB] group-hover:bg-[#EFF6FF] group-hover:border-[#93C5FD] group-hover:translate-x-0.5 shadow-[0_1px_4px_rgba(37,99,235,0.10)]'
                        : 'bg-white dark:bg-[#131F30] border-[#DCEEE4] dark:border-slate-700 text-[#0F172A] group-hover:text-[#16A34A] dark:text-emerald-300 group-hover:bg-[#F0FAF4] dark:group-hover:bg-[#064E3B] group-hover:border-[#86EFAC] dark:group-hover:border-[#34D399]/60 group-hover:translate-x-0.5'
                    }`}
                  >
                    {isLockedOnlineMcq ? (
                      <Lock className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-4 h-4 stroke-[2.2]" />
                    )}
                  </span>
                </motion.div>
              );
            })}
          </motion.div>
        ) : (
          <motion.div
            key={`materials-${safeSubjectId}-${selectedSubFolderId}`}
            initial={{ opacity: 0, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.08, ease: FAST_EASE }}
            className="space-y-3.5"
          >
            {/* Optional Search Bar when there are multiple items */}
            {activeMaterials.length > 5 || localSearch ? (
              <div className="relative w-full sm:max-w-md">
                <Search
                  className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none ${
                    isPwBatchSubject ? 'text-sky-300/70' : 'text-[#6B7280] dark:text-slate-400'
                  }`}
                />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder="Search materials..."
                  className={`${inputSurfaceClass} w-full h-10 rounded-xl pl-10 pr-9 text-xs sm:text-sm font-medium focus:outline-none transition-all ${
                    isPwBatchSubject
                      ? 'text-white placeholder:text-slate-400'
                      : 'text-[#111827] dark:text-slate-100 placeholder:text-[#9CA3AF] dark:placeholder:text-slate-500'
                  }`}
                />
                {localSearch && (
                  <button
                    type="button"
                    onClick={() => setLocalSearch('')}
                    aria-label="Clear search"
                    className={`no-liquid absolute right-3.5 top-1/2 -translate-y-1/2 cursor-pointer ${
                      isPwBatchSubject
                        ? 'text-slate-400 hover:text-white'
                        : 'text-[#6B7280] dark:text-slate-400 hover:text-[#111827] dark:hover:text-white'
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            ) : null}

            {/* Materials Rendering */}
            {isCatalogSyncing && activeMaterials.length === 0 ? (
              <PageLoadingScreen
                variant="inline"
                label={`Loading ${
                  subFolders.find((s) => s.id === selectedSubFolderId)?.title ||
                  subject?.title ||
                  'Materials'
                }...`}
                subtitle="Fetching lectures & study notes"
                tone={subjectLoaderTone}
              />
            ) : activeMaterials.length === 0 ? (
              <div className={`${panelSurfaceClass} rounded-2xl py-12 px-6 text-center`}>
                <p
                  className={`text-sm font-medium ${
                    isPwBatchSubject ? 'text-slate-300' : 'text-[#6B7280] dark:text-slate-400'
                  }`}
                >
                  {localSearch ? 'No matching items found' : 'No content available'}
                </p>
              </div>
            ) : isLectureFolder ? (
              <div className="sapro-hover-scope space-y-3">
                {visibleMaterials.map((mat, idx) => {
                  const lectureRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const warmLecture = () => {
                    if (lectureRawUrl && !isYouTubeMaterial(mat)) {
                      warmVideoMaterialUrl(lectureRawUrl);
                    }
                  };
                  return (
                    <LecturePreviewRow
                      key={mat.id}
                      material={mat}
                      subjectId={subject.id}
                      subjectTitle={subject.title}
                      batchId={activeBatchId}
                      batchTitle={activeBatchTitle}
                      index={idx}
                      variant={isNextToppersTheme ? 'nexttoppers' : 'sapro-blue'}
                      isDarkStorm={isPwBatchSubject}
                      isAdmin={isAdmin}
                      confirmDeleteId={confirmDeleteId}
                      isLowEndDevice={isLowEndDevice}
                      onOpen={handleOpenMaterial}
                      onDelete={handleDelete}
                      onEditThumbnail={isAdmin ? (m) => setEditingThumbMaterial(m) : undefined}
                      onWarm={warmLecture}
                    />
                  );
                })}
              </div>
            ) : isPhotosFolder ? (
              <div className="sapro-hover-scope grid grid-cols-1 xs:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
                {visibleMaterials.map((mat, idx) => (
                  <motion.div
                    key={mat.id}
                    {...getCardPopMotion(idx, isLowEndDevice)}
                    data-cursor-target="card"
                    onClick={() => handleOpenMaterial(mat)}
                    className={`${cardSurfaceClass} group rounded-2xl overflow-hidden cursor-pointer flex flex-col`}
                  >
                    <div
                      className={`aspect-[4/3] w-full overflow-hidden border-b ${
                        isPwBatchSubject
                          ? 'bg-[#071124] border-sky-400/20'
                          : 'bg-[#F1F5F9] dark:bg-slate-800 border-[#E2E8F0] dark:border-slate-700/80'
                      }`}
                    >
                      <ProgressiveFolderImage
                        src={mat.thumbnailUrl || mat.driveUrl || mat.pdfUrl || MPS_GLASS_SOURCES.notes.fallback}
                        fallbackSrc="/liquid-glass-photos-dp.jpg"
                        alt={mat.title}
                        priority={idx < 4 ? 'high' : 'auto'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-3 flex items-center justify-between gap-2">
                      <h3
                        className={`text-xs sm:text-sm font-semibold transition-colors line-clamp-2 min-w-0 flex-1 ${
                          isPwBatchSubject
                            ? 'text-slate-100 group-hover:text-sky-300'
                            : isBlueTheme
                            ? 'text-[#0F172A] dark:text-slate-100 group-hover:text-[#2563EB]'
                            : 'text-[#0F172A] dark:text-slate-100 group-hover:text-[#059669]'
                        }`}
                      >
                        {mat.title}
                      </h3>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={(e) => handleDelete(e, mat.id)}
                          className={`no-liquid flex items-center justify-center h-8 w-8 rounded-lg border cursor-pointer shrink-0 transition-colors ${
                            confirmDeleteId === mat.id
                              ? 'bg-rose-600 text-white border-rose-500'
                              : isPwBatchSubject
                              ? 'bg-rose-500/15 border-rose-400/35 text-rose-300 hover:bg-rose-500/25'
                              : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/25'
                          }`}
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </motion.div>
                ))}
              </div>
            ) : (
              /* Clean Unified File List Format (Notes / Q&A / Sample Papers / DPP / Online MCQ) */
              <div className="sapro-hover-scope space-y-2.5">
                {visibleMaterials.map((mat, idx) => {
                  const matRawUrl = (mat.driveUrl || mat.pdfUrl || '').trim();
                  const resolvedMatMedia = matRawUrl ? resolveMediaUrl(matRawUrl) : null;
                  const isProtonDoc =
                    Boolean(matRawUrl && isProtonDriveUrl(matRawUrl)) &&
                    mat.subFolderId !== 'online_mcq';
                  const isVideoOrMp4Doc =
                    mat.type === 'video' ||
                    isYouTubeMaterial(mat) ||
                    isDirectVideoFileUrl(matRawUrl) ||
                    /\.(mp4|webm|mov|mkv|ts)(\?|#|$)/i.test(matRawUrl);
                  const isWebLinkDoc =
                    !isVideoOrMp4Doc &&
                    !isProtonDoc &&
                    mat.type !== 'photo' &&
                    (mat.type === 'link' ||
                      (mat.subFolderId === 'online_mcq' && mat.type !== 'pdf') ||
                      isWebLinkResource(matRawUrl));
                  const isPdfDoc = !isVideoOrMp4Doc && mat.type !== 'photo' && !isWebLinkDoc;
                  const normalizedSizeText = (mat.size || '').trim();
                  const isWrittenFormatText =
                    !normalizedSizeText ||
                    /^(?:web\s*link|shortened\s*link|online\s*mcq\s*link|mcq\s*link|external\s*link|embedded\s*media|google\s*drive|proton\s*drive|cloud\s*media|cloud\s*stream|pdf|video|hd\s*video|youtube\s*video|audio\s*lecture)$/i.test(
                      normalizedSizeText
                    );
                  const fileFormatLabel = isWrittenFormatText ? '' : normalizedSizeText;
                  const externalOpenHref =
                    resolvedMatMedia?.openInNativeUrl && /^https?:\/\//i.test(resolvedMatMedia.openInNativeUrl)
                      ? resolvedMatMedia.openInNativeUrl
                      : /^https?:\/\//i.test(matRawUrl)
                      ? matRawUrl
                      : '';

                  return (
                    <motion.div
                      key={mat.id}
                      {...getCardPopMotion(idx, isLowEndDevice)}
                      data-cursor-target="card"
                      onClick={() => handleOpenMaterial(mat)}
                      onMouseEnter={() => {
                        if (isProtonDoc) return;
                        if (isPdfDoc) prefetchPdfStream(matRawUrl);
                        else if (isVideoOrMp4Doc && matRawUrl) prefetchDriveVideoResolve(matRawUrl);
                      }}
                      onTouchStart={() => {
                        if (isProtonDoc) return;
                        if (isPdfDoc) prefetchPdfStream(matRawUrl);
                        else if (isVideoOrMp4Doc && matRawUrl) prefetchDriveVideoResolve(matRawUrl);
                      }}
                      className={`${cardSurfaceClass} group rounded-2xl px-3.5 py-3 cursor-pointer flex items-center gap-3 sm:gap-4`}
                    >
                      <div
                        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                          isWebLinkDoc
                            ? isPwBatchSubject
                              ? 'bg-teal-500/15 border-teal-400/35 text-teal-300'
                              : 'bg-teal-50 dark:bg-teal-500/15 border-teal-200 dark:border-teal-500/35 text-teal-600 dark:text-teal-400'
                            : isPwBatchSubject
                            ? 'bg-[#0B152B] border-sky-400/30 text-sky-300'
                            : isBlueTheme
                            ? 'bg-[#EFF6FF] border-[#BFDBFE] text-[#2563EB]'
                            : isPdfDoc
                            ? 'bg-slate-100/90 dark:bg-emerald-500/15 border-slate-200/85 dark:border-emerald-500/35 text-[#059669] dark:text-emerald-400'
                            : 'bg-slate-100/90 dark:bg-blue-500/15 border-slate-200/85 dark:border-blue-500/35 text-[#2563EB] dark:text-blue-400'
                        }`}
                      >
                        {isWebLinkDoc ? (
                          <ListChecks className="w-5 h-5" />
                        ) : isPdfDoc ? (
                          <FileText className="w-5 h-5" />
                        ) : (
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <h4
                          className={`text-sm font-semibold transition-colors line-clamp-2 leading-snug ${
                            isPwBatchSubject
                              ? 'text-slate-100 group-hover:text-sky-300'
                              : isBlueTheme
                              ? 'text-[#111827] dark:text-slate-100 group-hover:text-[#2563EB]'
                              : 'text-[#111827] dark:text-slate-100 group-hover:text-[#059669] dark:group-hover:text-emerald-300'
                          }`}
                        >
                          {mat.title}
                        </h4>
                        {fileFormatLabel && (
                          <p
                            className={`text-xs font-medium ${
                              isPwBatchSubject ? 'text-slate-400' : 'text-[#6B7280] dark:text-slate-400'
                            }`}
                          >
                            {fileFormatLabel}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenMaterial(mat);
                          }}
                          className={`no-liquid inline-flex items-center justify-center h-9 px-4 rounded-full text-xs font-bold text-white cursor-pointer whitespace-nowrap ${
                            isBlueTheme
                              ? 'bg-gradient-to-r from-[#3B82F6] to-[#2563EB] hover:from-[#2563EB] hover:to-[#1D4ED8] shadow-[0_4px_12px_-4px_rgba(37,99,235,0.5)] transition-colors duration-75'
                              : 'nt-glow-btn'
                          }`}
                        >
                          {isWebLinkDoc ? 'Open Quiz' : isPdfDoc ? 'View PDF' : 'Open'}
                        </button>

                        {isWebLinkDoc && externalOpenHref ? (
                          <a
                            href={externalOpenHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className={`no-liquid inline-flex items-center justify-center h-9 w-9 rounded-full border cursor-pointer transition-colors shrink-0 ${
                              isPwBatchSubject
                                ? 'text-sky-200 bg-[#0B152B] hover:bg-[#102347] border-sky-400/30 hover:border-sky-400/70'
                                : isBlueTheme
                                ? 'text-[#4B5563] dark:text-slate-300 bg-white dark:bg-[#131A29] hover:bg-[#EFF6FF] border-[#CFE3FD] hover:border-[#60A5FA]'
                                : 'text-[#4B5563] dark:text-slate-300 bg-white/80 dark:bg-[#131A29] hover:bg-white dark:hover:bg-emerald-500/15 border-slate-200/85 dark:border-slate-700/80 hover:border-emerald-300 dark:hover:border-emerald-500/45'
                            }`}
                            title="Open in Browser"
                            aria-label={`Open ${mat.title} in new tab`}
                          >
                            <ExternalLink className="w-4 h-4" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => handleDownloadMaterial(e, mat)}
                            className={`no-liquid inline-flex items-center justify-center h-9 w-9 rounded-full border cursor-pointer transition-colors shrink-0 ${
                              isPwBatchSubject
                                ? 'text-sky-200 bg-[#0B152B] hover:bg-[#102347] border-sky-400/30 hover:border-sky-400/70'
                                : isBlueTheme
                                ? 'text-[#4B5563] dark:text-slate-300 bg-white dark:bg-[#131A29] hover:bg-[#EFF6FF] border-[#CFE3FD] hover:border-[#60A5FA]'
                                : 'text-[#4B5563] dark:text-slate-300 bg-white/80 dark:bg-[#131A29] hover:bg-white dark:hover:bg-emerald-500/15 border-slate-200/85 dark:border-slate-700/80 hover:border-emerald-300 dark:hover:border-emerald-500/45'
                            }`}
                            title="Download"
                            aria-label={`Download ${mat.title}`}
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => handleDelete(e, mat.id)}
                            className={`no-liquid flex items-center justify-center h-9 w-9 rounded-xl border cursor-pointer shrink-0 transition-colors ${
                              confirmDeleteId === mat.id
                                ? 'bg-rose-600 text-white border-rose-500'
                                : isPwBatchSubject
                                ? 'bg-rose-500/15 border-rose-400/35 text-rose-300 hover:bg-rose-500/25'
                                : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-500/25'
                            }`}
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}

            {activeMaterials.length > visibleCount && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 24)}
                  className={`no-liquid inline-flex items-center justify-center gap-2 rounded-xl border h-10 px-6 text-xs font-semibold cursor-pointer transition-colors shadow-sm ${
                    isPwBatchSubject
                      ? 'bg-[#0B152B] hover:bg-[#102347] border-sky-400/30 hover:border-sky-400/70 text-sky-100'
                      : isBlueTheme
                      ? 'bg-white dark:bg-[#131A29] text-[#0F172A] dark:text-slate-100 hover:bg-[#EFF6FF] border-[#CFE3FD] hover:border-[#60A5FA]'
                      : 'bg-white/80 dark:bg-[#131A29] text-[#0F172A] dark:text-slate-100 hover:bg-white border-slate-200/85 dark:border-slate-700/80 hover:border-emerald-300 dark:hover:border-[#059669]/45'
                  }`}
                >
                  <span>Show More ({activeMaterials.length - visibleCount} remaining)</span>
                </button>
              </div>
            )}
          </motion.div>
        )}
        </div>
      </div>

      {isAdmin && (
        <>
          <ExclusiveVideoUploadModal
            isOpen={isUploadModalOpen}
            onClose={() => setIsUploadModalOpen(false)}
            targetSubjectId={safeSubjectId}
            targetSubjectTitle={
              activeCourseTrack && activeCourseSection
                ? `${subject.title} · ${activeCourseTrack.title} · ${activeCourseSection.title}`
                : activeCourseTrack
                ? `${subject.title} · ${activeCourseTrack.title}`
                : subject.title
            }
            targetCourseTrackId={selectedCourseTrackId}
            targetCourseSectionId={selectedCourseSectionId}
            courseTrackOptions={courseTrackOptions}
            currentSubFolderId={selectedSubFolderId || 'lecture'}
            availableSubFolders={currentSubFolders.map((sf) => ({ id: sf.id, title: sf.title }))}
          />
          <LectureThumbnailModal
            material={editingThumbMaterial}
            isOpen={Boolean(editingThumbMaterial)}
            onClose={() => setEditingThumbMaterial(null)}
            onSave={(id, thumbnailUrl) => updateStudyMaterial(id, { thumbnailUrl })}
          />
        </>
      )}

      {!isAdmin && (
        <>
          <AdminPinModal
            isOpen={isPwUnlockModalOpen}
            onClose={() => setIsPwUnlockModalOpen(false)}
            onSuccess={() => {
              unlockPwBatchSession();
              setPwUnlocked(true);
              setIsPwUnlockModalOpen(false);
              showToast('Physics Wallah unlocked!', 'success');
            }}
            title="Physics Wallah Locked"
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
            isOpen={isOnlineMcqPinModalOpen}
            onClose={() => {
              setIsOnlineMcqPinModalOpen(false);
              setPendingOnlineMcqOpen(false);
            }}
            onSuccess={() => {
              unlockOnlineMcqSession();
              setOnlineMcqUnlocked(true);
              setIsOnlineMcqPinModalOpen(false);
              showToast('Online MCQ unlocked!', 'success');
              if (pendingOnlineMcqOpen) {
                setPendingOnlineMcqOpen(false);
                openFolderWithLoading(
                  () => {
                    setSelectedSubFolderId('online_mcq');
                    setSelectedChapter('all');
                    setLocalSearch('');
                  },
                  {
                    label: 'Loading Online MCQ...',
                    tone: subjectLoaderTone
                  }
                );
              }
            }}
            title="Online MCQ Locked"
            subtitle="Enter Admin Portal keycode to unlock Online MCQ"
            verifyOnly={true}
            soundEnabled={soundEnabled}
            hapticsEnabled={hapticsEnabled}
            showToast={showToast}
          />
        </>
      )}
    </div>
  );
};
