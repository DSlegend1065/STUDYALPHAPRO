import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Film,
  Globe,
  Layers,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  Wand2
} from 'lucide-react';
import { useStudy } from '../context/StudyContext';
import { buildAdminBatchGroups } from './AdminUploadLecturesPanel';
import { StudyMaterial } from '../types';
import { formatVideoDuration } from '../utils/videoDurationService';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  getCourseSectionsForTrack,
  getLanguageCourseTracksForSubject,
  resolveConsolidatedScienceSubjectId
} from '../utils/scienceConsolidation';

export interface SitemapVideoEntry {
  id: string;
  pageUrl: string;
  sitemapUrl: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  lastmod?: string;
  publicationDate?: string;
  streamUrl?: string;
  streamKind: 'hls' | 'dash' | 'video' | 'embed' | 'page';
  playerLoc?: string;
  sourceHost: string;
  isDirectPlayable: boolean;
  needsResolve: boolean;
}

interface SitemapScanResponse {
  ok: boolean;
  error?: string;
  sourceUrl?: string;
  sitemapsScanned?: string[];
  totalFound?: number;
  directStreamsCount?: number;
  items?: SitemapVideoEntry[];
}

interface SitemapVideoEnginePanelProps {
  initialUrl?: string;
  autoScanOnMount?: boolean;
  enableImport?: boolean;
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  showToast?: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
  onAfterPlayLaunch?: () => void;
}

function isSafePublicUrl(url?: string): boolean {
  return Boolean(url && /^https?:\/\//i.test(url.trim()));
}

const STREAM_BADGE_STYLES: Record<SitemapVideoEntry['streamKind'], { label: string; cls: string }> = {
  hls: {
    label: 'HLS .m3u8 · Clean',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
  },
  video: {
    label: 'Direct MP4 · Clean',
    cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30'
  },
  dash: {
    label: 'DASH .mpd · Clean',
    cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30'
  },
  embed: {
    label: 'Player Embed · Extract',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
  },
  page: {
    label: 'Web Page · Extract',
    cls: 'bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-400/30'
  }
};

export const SitemapVideoEnginePanel: React.FC<SitemapVideoEnginePanelProps> = ({
  initialUrl = '',
  autoScanOnMount = false,
  enableImport = true,
  soundEnabled: propSound,
  hapticsEnabled: propHaptics,
  showToast: propShowToast,
  onAfterPlayLaunch
}) => {
  const {
    subjects,
    subFolders,
    customFolders,
    bulkCreateStudyMaterials,
    setActivePreviewMaterial,
    soundEnabled: ctxSound,
    hapticsEnabled: ctxHaptics,
    showToast: ctxToast
  } = useStudy();

  const soundEnabled = propSound ?? ctxSound;
  const hapticsEnabled = propHaptics ?? ctxHaptics;
  const showToast = propShowToast ?? ctxToast;

  const [targetUrl, setTargetUrl] = useState(initialUrl);
  const [probePages, setProbePages] = useState(true);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [sitemapsScanned, setSitemapsScanned] = useState<string[]>([]);
  const [entries, setEntries] = useState<SitemapVideoEntry[]>([]);
  const [resolvingIds, setResolvingIds] = useState<Record<string, boolean>>({});
  const [filterMode, setFilterMode] = useState<'all' | 'direct' | 'extractable'>('all');
  const [filterQuery, setFilterQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [isImporting, setIsImporting] = useState(false);

  // Import target selectors
  const batchGroups = useMemo(
    () => buildAdminBatchGroups(subjects, customFolders),
    [subjects, customFolders]
  );
  const [selectedBatchKey, setSelectedBatchKey] = useState<string>(
    () => batchGroups[0]?.key || 'aarambh'
  );
  const activeBatchGroup = useMemo(
    () => batchGroups.find((g) => g.key === selectedBatchKey) || batchGroups[0],
    [batchGroups, selectedBatchKey]
  );
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    () => activeBatchGroup?.items[0]?.id || subjects[0]?.id || 'science'
  );
  const resolvedSubjectId = useMemo(() => {
    const list = activeBatchGroup?.items || [];
    if (list.some((i) => i.id === selectedSubjectId)) return selectedSubjectId;
    return list[0]?.id || subjects[0]?.id || 'science';
  }, [activeBatchGroup, selectedSubjectId, subjects]);

  const availableSubFolders = useMemo(() => {
    const subObj = subjects.find((s) => s.id === resolvedSubjectId);
    const allowed = subObj?.allowedSubFolders;
    const filtered = allowed?.length
      ? subFolders.filter((sf) => allowed.includes(sf.id))
      : subFolders;
    return filtered.length ? filtered : subFolders;
  }, [subjects, subFolders, resolvedSubjectId]);

  const [selectedSubFolderId, setSelectedSubFolderId] = useState<string>('lecture');
  const effectiveSubFolderId = useMemo(() => {
    if (availableSubFolders.some((sf) => sf.id === selectedSubFolderId)) {
      return selectedSubFolderId;
    }
    const lec = availableSubFolders.find((sf) => sf.id === 'lecture' || sf.id === 'video');
    return lec?.id || availableSubFolders[0]?.id || 'lecture';
  }, [availableSubFolders, selectedSubFolderId]);

  const courseTracks = useMemo(
    () => getLanguageCourseTracksForSubject(resolvedSubjectId),
    [resolvedSubjectId]
  );
  const [selectedTrackId, setSelectedTrackId] = useState<string>('');
  const effectiveTrackId = useMemo(() => {
    if (!courseTracks.length) return '';
    return courseTracks.some((t) => t.id === selectedTrackId)
      ? selectedTrackId
      : courseTracks[0].id;
  }, [courseTracks, selectedTrackId]);

  const courseSections = useMemo(
    () => (effectiveTrackId ? getCourseSectionsForTrack(effectiveTrackId) : []),
    [effectiveTrackId]
  );
  const [selectedSectionId, setSelectedSectionId] = useState<string>('');
  const effectiveSectionId = useMemo(() => {
    if (!courseSections.length) return '';
    return courseSections.some((s) => s.id === selectedSectionId)
      ? selectedSectionId
      : courseSections[0].id;
  }, [courseSections, selectedSectionId]);

  const runScan = async (urlToScan?: string) => {
    const cleanUrl = (urlToScan ?? targetUrl).trim();
    if (!cleanUrl) {
      showToast('Enter any website domain or sitemap.xml URL first.', 'error');
      return;
    }
    playSound('click', soundEnabled);
    setIsScanning(true);
    setScanError(null);
    setSelectedIds({});

    try {
      const resp = await fetch('/api/sitemap/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: cleanUrl,
          probePages,
          probeLimit: probePages ? 10 : 0,
          maxChildSitemaps: 12,
          maxEntries: 250
        })
      });
      const data = (await resp.json()) as SitemapScanResponse;
      if (!resp.ok || !data.ok) {
        const msg = data.error || 'Could not scan that sitemap or website.';
        setScanError(msg);
        showToast(msg, 'error');
        return;
      }
      const items = Array.isArray(data.items) ? data.items : [];
      setSitemapsScanned(Array.isArray(data.sitemapsScanned) ? data.sitemapsScanned : []);
      setEntries(items);
      if (items.length === 0) {
        setScanError('No video URLs or sitemap entries were found on this URL.');
        showToast('No video URLs found in that sitemap.', 'info');
      } else {
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        showToast(
          `Found ${items.length} entries (${data.directStreamsCount || 0} clean streams ready)!`,
          'success'
        );
      }
    } catch {
      setScanError('Network error while scanning website sitemap.');
      showToast('Network error while scanning sitemap.', 'error');
    } finally {
      setIsScanning(false);
    }
  };

  useEffect(() => {
    if (!initialUrl) return;
    setTargetUrl(initialUrl);
    if (!autoScanOnMount) return;
    const trimmed = initialUrl.trim();
    if (!/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(trimmed)) return;
    const timer = window.setTimeout(() => {
      void runScan(trimmed);
    }, 650);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUrl, autoScanOnMount]);

  const resolveSingleEntry = async (entry: SitemapVideoEntry): Promise<SitemapVideoEntry> => {
    setResolvingIds((prev) => ({ ...prev, [entry.id]: true }));
    try {
      const resp = await fetch('/api/sitemap/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: entry.pageUrl,
          playerLoc: entry.playerLoc
        })
      });
      if (!resp.ok) return entry;
      const data = (await resp.json()) as {
        ok?: boolean;
        title?: string;
        description?: string;
        thumbnailUrl?: string;
        durationSec?: number;
        streamUrl?: string;
        streamKind?: SitemapVideoEntry['streamKind'];
        embedUrl?: string;
      };
      const updated: SitemapVideoEntry = {
        ...entry,
        title: data.title || entry.title,
        description: data.description || entry.description,
        thumbnailUrl: data.thumbnailUrl || entry.thumbnailUrl,
        durationSec: data.durationSec || entry.durationSec,
        streamUrl: data.streamUrl || entry.streamUrl,
        streamKind: data.streamKind || entry.streamKind,
        playerLoc: data.embedUrl || entry.playerLoc,
        isDirectPlayable: Boolean(
          data.streamUrl &&
            (data.streamKind === 'hls' ||
              data.streamKind === 'dash' ||
              data.streamKind === 'video')
        ),
        needsResolve: !(
          data.streamUrl &&
          (data.streamKind === 'hls' ||
            data.streamKind === 'dash' ||
            data.streamKind === 'video')
        )
      };
      setEntries((prev) => prev.map((it) => (it.id === entry.id ? updated : it)));
      return updated;
    } catch {
      return entry;
    } finally {
      setResolvingIds((prev) => {
        const next = { ...prev };
        delete next[entry.id];
        return next;
      });
    }
  };

  const handlePlayInMyPlayer = async (entry: SitemapVideoEntry) => {
    playSound('click', soundEnabled);
    triggerHaptic('light', hapticsEnabled);

    let resolvedEntry = entry;
    if (!resolvedEntry.streamUrl || resolvedEntry.needsResolve) {
      resolvedEntry = await resolveSingleEntry(entry);
    }

    const playTargetUrl = resolvedEntry.streamUrl || resolvedEntry.playerLoc || resolvedEntry.pageUrl;
    if (!isSafePublicUrl(playTargetUrl)) {
      showToast('No playable public video URL could be extracted for this item.', 'error');
      return;
    }

    const syntheticMaterial: StudyMaterial = {
      id: `sitemap_play_${Date.now().toString(36)}`,
      title: resolvedEntry.title,
      subjectId: resolvedSubjectId || 'science',
      subFolderId: 'lecture',
      type: 'video',
      driveUrl: playTargetUrl,
      ...(isSafePublicUrl(resolvedEntry.thumbnailUrl)
        ? { thumbnailUrl: resolvedEntry.thumbnailUrl }
        : {}),
      ...(resolvedEntry.description ? { description: resolvedEntry.description } : {}),
      ...(resolvedEntry.durationSec
        ? { size: formatVideoDuration(resolvedEntry.durationSec) }
        : {}),
      chapter: `Extracted from ${resolvedEntry.sourceHost}`
    };

    if (!resolvedEntry.isDirectPlayable) {
      showToast(
        'Direct stream not exposed by this page — opening best available fallback.',
        'info'
      );
    } else {
      showToast('Playing clean video stream in your custom player!', 'success');
    }

    setActivePreviewMaterial(syntheticMaterial);
    onAfterPlayLaunch?.();
  };

  const filteredEntries = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (filterMode === 'direct' && !entry.isDirectPlayable) return false;
      if (filterMode === 'extractable' && entry.isDirectPlayable) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.pageUrl.toLowerCase().includes(q) ||
        (entry.streamUrl || '').toLowerCase().includes(q) ||
        entry.sourceHost.toLowerCase().includes(q)
      );
    });
  }, [entries, filterMode, filterQuery]);

  const directCount = useMemo(
    () => entries.filter((e) => e.isDirectPlayable).length,
    [entries]
  );

  const selectedList = useMemo(
    () => entries.filter((e) => selectedIds[e.id]),
    [entries, selectedIds]
  );

  const handleImportEntries = async (itemsToImport: SitemapVideoEntry[]) => {
    if (!enableImport || itemsToImport.length === 0 || isImporting) return;
    setIsImporting(true);
    playSound('click', soundEnabled);

    try {
      // Auto-resolve any selected page entries before saving so saved lectures store clean direct streams!
      const prepared: SitemapVideoEntry[] = [];
      for (const item of itemsToImport) {
        if (item.needsResolve && !item.streamUrl) {
          prepared.push(await resolveSingleEntry(item));
        } else {
          prepared.push(item);
        }
      }

      const finalSubjectId = resolveConsolidatedScienceSubjectId(resolvedSubjectId);
      const sectionMeta = courseSections.find((s) => s.id === effectiveSectionId);
      const chapterTag = sectionMeta ? sectionMeta.title : undefined;

      const materialsToSave: Array<Omit<StudyMaterial, 'id' | 'createdAt'>> = prepared
        .map((item) => {
          const url = item.streamUrl || item.playerLoc || item.pageUrl;
          if (!isSafePublicUrl(url)) return null;
          return {
            title: item.title,
            subjectId: finalSubjectId,
            subFolderId: effectiveSubFolderId,
            type: 'video' as const,
            driveUrl: url,
            ...(isSafePublicUrl(item.thumbnailUrl) ? { thumbnailUrl: item.thumbnailUrl } : {}),
            ...(item.description ? { description: item.description } : {}),
            ...(item.durationSec ? { size: formatVideoDuration(item.durationSec) } : {}),
            ...(chapterTag ? { chapter: chapterTag } : {})
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (!materialsToSave.length) {
        showToast('No valid video URLs to import.', 'error');
        return;
      }

      const res = await bulkCreateStudyMaterials(materialsToSave);
      if (res.success) {
        playSound('success', soundEnabled);
        triggerHaptic('success', hapticsEnabled);
        showToast(
          `Imported ${res.count} clean video lecture${res.count === 1 ? '' : 's'}!`,
          'success'
        );
        setSelectedIds({});
      } else {
        showToast('Import completed with warnings or duplicates skipped.', 'info');
      }
    } finally {
      setIsImporting(false);
    }
  };

  const toggleSelectAllVisible = () => {
    const allSelected =
      filteredEntries.length > 0 && filteredEntries.every((e) => selectedIds[e.id]);
    if (allSelected) {
      setSelectedIds({});
    } else {
      const next: Record<string, boolean> = {};
      for (const e of filteredEntries) next[e.id] = true;
      setSelectedIds(next);
    }
  };

  return (
    <div className="space-y-5 select-text">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80 dark:border-white/[0.08]">
        <div>
          <h2 className="text-xl font-bold text-[#0f172a] dark:text-slate-50 flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/20 to-emerald-500/20 border border-sky-500/35 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <span>Sitemap &amp; Web Video Extractor Engine</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-slate-300 mt-1">
            Paste any website URL or <code className="font-mono text-sky-600 dark:text-sky-400">sitemap.xml</code> to discover videos, strip third-party website wrappers, and play clean streams in your custom player.
          </p>
        </div>
      </div>

      {/* Scanner Input Card */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runScan();
        }}
        className="rounded-2xl bg-white/80 dark:bg-slate-900/65 border border-slate-200/90 dark:border-white/[0.1] p-4 sm:p-5 space-y-3.5 shadow-sm"
      >
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-sky-500 pointer-events-none" />
            <input
              type="text"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://example.com/sitemap.xml or https://example.com"
              className="w-full h-11 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-white/[0.15] pl-10 pr-4 text-xs sm:text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
            />
          </div>
          <button
            type="submit"
            disabled={isScanning}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white text-xs sm:text-sm font-bold shadow-md shadow-sky-500/25 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {isScanning ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Scanning Sitemaps...</span>
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                <span>Scan &amp; Extract Videos</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={probePages}
              onChange={(e) => setProbePages(e.target.checked)}
              className="w-4 h-4 rounded accent-sky-600 cursor-pointer"
            />
            <span>Auto deep-extract direct .m3u8 / .mp4 streams from video pages</span>
          </label>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Supports XML Sitemaps, Sitemap Indexes, Video Sitemaps, RSS Video Feeds &amp; HTML5 / JSON-LD pages
          </span>
        </div>
      </form>

      {scanError && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {scanError}
        </div>
      )}

      {/* Results Toolbar & Destination Picker */}
      {entries.length > 0 && (
        <div className="space-y-4">
          {/* Discovered Sitemaps Summary */}
          <div className="rounded-2xl bg-sky-50/75 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-500/25 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                <span>{entries.length} Entries Discovered</span>
                <span className="text-emerald-600 dark:text-emerald-400">
                  · {directCount} Clean Direct Streams Ready
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  · {sitemapsScanned.length} Sitemap{sitemapsScanned.length === 1 ? '' : 's'} Read
                </span>
              </div>
              {sitemapsScanned.length > 0 && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                  Sources: {sitemapsScanned.slice(0, 3).join(' · ')}
                  {sitemapsScanned.length > 3 ? ` (+${sitemapsScanned.length - 3} more)` : ''}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {(['all', 'direct', 'extractable'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setFilterMode(mode)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    filterMode === mode
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'bg-white/85 dark:bg-white/[0.08] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/[0.12]'
                  }`}
                >
                  {mode === 'all'
                    ? `All (${entries.length})`
                    : mode === 'direct'
                    ? `Clean Streams (${directCount})`
                    : `Pages (${entries.length - directCount})`}
                </button>
              ))}
            </div>
          </div>

          {/* Import Target Bar (Admin Portal) */}
          {enableImport && (
            <div className="rounded-2xl bg-white/80 dark:bg-slate-900/65 border border-slate-200/90 dark:border-white/[0.1] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
                  <Layers className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                  <span>Destination Batch &amp; Folder for Import</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleSelectAllVisible}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>
                      {filteredEntries.length > 0 &&
                      filteredEntries.every((e) => selectedIds[e.id])
                        ? 'Unselect All'
                        : 'Select All'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={selectedList.length === 0 || isImporting}
                    onClick={() => void handleImportEntries(selectedList)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
                  >
                    {isImporting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Import Selected ({selectedList.length})</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <select
                  value={activeBatchGroup?.key || selectedBatchKey}
                  onChange={(e) => setSelectedBatchKey(e.target.value)}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                >
                  {batchGroups.map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.label}
                    </option>
                  ))}
                </select>

                <select
                  value={resolvedSubjectId}
                  onChange={(e) => setSelectedSubjectId(e.target.value)}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                >
                  {(activeBatchGroup?.items || []).map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.cleanTitle}
                    </option>
                  ))}
                </select>

                <select
                  value={effectiveSubFolderId}
                  onChange={(e) => setSelectedSubFolderId(e.target.value)}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-3 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                >
                  {availableSubFolders.map((sf) => (
                    <option key={sf.id} value={sf.id}>
                      {sf.title}
                    </option>
                  ))}
                </select>

                {courseTracks.length > 0 && (
                  <div className="flex gap-2">
                    <select
                      value={effectiveTrackId}
                      onChange={(e) => setSelectedTrackId(e.target.value)}
                      className="flex-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                    >
                      {courseTracks.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.title}
                        </option>
                      ))}
                    </select>
                    {courseSections.length > 0 && (
                      <select
                        value={effectiveSectionId}
                        onChange={(e) => setSelectedSectionId(e.target.value)}
                        className="flex-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/[0.14] px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-slate-100"
                      >
                        {courseSections.map((sec) => (
                          <option key={sec.id} value={sec.id}>
                            {sec.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Filter Search Input */}
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter discovered videos by title or URL..."
              className="w-full h-9 rounded-xl bg-white/85 dark:bg-slate-900/70 border border-slate-200 dark:border-white/[0.14] pl-9 pr-3 text-xs font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/35"
            />
          </div>

          {/* Video Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredEntries.map((entry) => {
              const badge = STREAM_BADGE_STYLES[entry.streamKind];
              const isBusy = Boolean(resolvingIds[entry.id]);
              const isChecked = Boolean(selectedIds[entry.id]);
              return (
                <div
                  key={entry.id}
                  className="rounded-2xl bg-white/90 dark:bg-slate-900/80 border border-slate-200/90 dark:border-white/[0.1] overflow-hidden flex flex-col justify-between shadow-sm hover:shadow-md transition-shadow"
                >
                  <div>
                    <div className="relative aspect-[16/9] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      {isSafePublicUrl(entry.thumbnailUrl) ? (
                        <img
                          src={entry.thumbnailUrl}
                          alt={entry.title}
                          loading="lazy"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (img.dataset.proxyTried !== '1' && entry.thumbnailUrl) {
                              img.dataset.proxyTried = '1';
                              img.src = `/api/media/proxy?url=${encodeURIComponent(entry.thumbnailUrl)}&ref=${encodeURIComponent(entry.pageUrl)}`;
                              return;
                            }
                            img.style.display = 'none';
                          }}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900 text-sky-400">
                          <Film className="w-9 h-9 opacity-75" />
                        </div>
                      )}

                      <div className="absolute top-2 left-2 right-2 flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold backdrop-blur-md ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        {enableImport && (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedIds((prev) => ({
                                ...prev,
                                [entry.id]: !prev[entry.id]
                              }))
                            }
                            aria-label="Select video for import"
                            className="w-7 h-7 rounded-lg bg-slate-950/65 text-white flex items-center justify-center cursor-pointer hover:bg-slate-900"
                          >
                            {isChecked ? (
                              <CheckSquare className="w-4 h-4 text-emerald-400" />
                            ) : (
                              <Square className="w-4 h-4" />
                            )}
                          </button>
                        )}
                      </div>

                      {entry.durationSec && (
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-slate-950/80 text-white text-[10px] font-bold">
                          {formatVideoDuration(entry.durationSec)}
                        </span>
                      )}
                    </div>

                    <div className="p-3.5 space-y-1.5">
                      <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug">
                        {entry.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono">
                        {entry.streamUrl || entry.pageUrl}
                      </p>
                    </div>
                  </div>

                  <div className="px-3.5 pb-3.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handlePlayInMyPlayer(entry)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-60"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5 fill-current" />
                      )}
                      <span>{isBusy ? 'Extracting...' : 'Play in My Player'}</span>
                    </button>

                    {entry.needsResolve && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void resolveSingleEntry(entry)}
                        title="Extract raw clean stream URL"
                        className="h-9 px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold cursor-pointer disabled:opacity-60"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {enableImport && (
                      <button
                        type="button"
                        disabled={isBusy || isImporting}
                        onClick={() => void handleImportEntries([entry])}
                        title="Import to selected batch folder"
                        className="h-9 px-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
