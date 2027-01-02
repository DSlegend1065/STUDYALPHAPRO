import React, { useMemo, useState } from 'react';
import {
  MessageSquare,
  Lock,
  Settings,
  Database,
  Shield,
  UploadCloud,
  Power,
  PowerOff,
  Loader2,
  FolderKanban,
  MonitorSmartphone,
  Clock,
  Globe
} from 'lucide-react';
import { AdminUploadLecturesPanel, buildAdminBatchGroups } from '../components/AdminUploadLecturesPanel';
import { AdminYukiChatsPanel } from '../components/AdminYukiChatsPanel';
import { AdminPasswordPanel } from '../components/AdminPasswordPanel';
import { AdminStreamingSettingsPanel } from '../components/AdminStreamingSettingsPanel';
import { AdminAiNotepadUploader, AiNotepadTargetOption, AiNotepadSubFolderOption } from '../components/AdminAiNotepadUploader';
import { AdminCustomFoldersPanel } from '../components/AdminCustomFoldersPanel';
import { AdminLiveSessionsPanel } from '../components/AdminLiveSessionsPanel';
import { AdminWebsiteShutdownPanel } from '../components/AdminWebsiteShutdownPanel';
import { SitemapVideoEnginePanel } from '../components/SitemapVideoEnginePanel';
import { useStudy } from '../context/StudyContext';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';

interface AdminPortalPageProps {
  soundEnabled?: boolean;
  hapticsEnabled?: boolean;
  showToast?: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
  onClose?: () => void;
  onSwitchToLiveMode?: () => void;
}

export const AdminPortalPage: React.FC<AdminPortalPageProps> = ({
  soundEnabled: propSoundEnabled,
  hapticsEnabled: propHapticsEnabled,
  showToast: propShowToast,
  onClose,
  onSwitchToLiveMode
}) => {
  const {
    subjects,
    subFolders,
    customFolders,
    createStudyMaterial,
    lightsOutEnabled,
    setLightsOutEnabled,
    soundEnabled: ctxSoundEnabled,
    hapticsEnabled: ctxHapticsEnabled,
    showToast: ctxShowToast
  } = useStudy();

  const soundEnabled = propSoundEnabled ?? ctxSoundEnabled;
  const hapticsEnabled = propHapticsEnabled ?? ctxHapticsEnabled;
  const showToast = propShowToast ?? ctxShowToast;

  const [activeTab, setActiveTab] = useState<'upload' | 'sitemap' | 'live' | 'notepad' | 'folders' | 'shutdown' | 'streaming' | 'password' | 'chats'>('upload');
  const [isTogglingLightsOut, setIsTogglingLightsOut] = useState(false);

  const handleToggleWebsiteShutdown = async () => {
    if (isTogglingLightsOut) return;
    setIsTogglingLightsOut(true);
    playSound('click', soundEnabled);
    const nextState = !lightsOutEnabled;
    try {
      const res = await setLightsOutEnabled(nextState);
      if (res.ok) {
        playSound('success', soundEnabled);
        triggerHaptic(nextState ? 'medium' : 'success', hapticsEnabled);
        showToast(
          nextState
            ? 'Website TURNED OFF — Visitors see maintenance mode. Only Admins can enter using Admin Code.'
            : 'Website is now LIVE again for all students.',
          'success'
        );
      } else {
        triggerHaptic('error', hapticsEnabled);
        showToast(res.error || 'Could not update website shutdown state.', 'error');
      }
    } finally {
      setIsTogglingLightsOut(false);
    }
  };

  const tabs = [
    { id: 'upload', label: 'Upload Lectures', icon: UploadCloud },
    { id: 'sitemap', label: 'Sitemap Video Engine', icon: Globe },
    { id: 'live', label: 'Live Devices', icon: MonitorSmartphone },
    { id: 'notepad', label: 'AI Uploader', icon: Database },
    { id: 'folders', label: 'Custom Folders', icon: FolderKanban },
    { id: 'shutdown', label: 'Website Shutdown', icon: PowerOff },
    { id: 'streaming', label: 'Cloud Server & Streaming', icon: Settings },
    { id: 'password', label: 'Admin Security', icon: Lock },
    { id: 'chats', label: 'AI Yuki Chats', icon: MessageSquare }
  ];

  const notepadTargets: AiNotepadTargetOption[] = useMemo(() => {
    const groups = buildAdminBatchGroups(subjects, customFolders);
    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const list: AiNotepadTargetOption[] = [];
    for (const g of groups) {
      for (const item of g.items) {
        const subObj = subjectMap.get(item.id);
        list.push({
          id: item.id,
          batchKey: g.key,
          batchLabel: item.batchLabel,
          cleanTitle: item.cleanTitle,
          allowedSubFolders: subObj?.allowedSubFolders
        });
      }
    }
    return list;
  }, [subjects, customFolders]);

  const notepadSubFolders: AiNotepadSubFolderOption[] = subFolders.map((sf) => ({
    id: sf.id,
    title: sf.title
  }));

  return (
    <div className="relative min-h-[75dvh] overflow-x-clip bg-[#e8f1fb] dark:bg-transparent text-[#0f172a] dark:text-slate-100 rounded-[24px] sm:rounded-[28px] dark:rounded-none p-3 sm:p-6 md:p-8 animate-fadeIn">
      {/* Pure CSS radial washes contained inside Admin Portal — hidden in dark mode */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden z-0 rounded-[24px] sm:rounded-[28px] dark:hidden"
        aria-hidden="true"
        style={{
          background:
            'radial-gradient(460px circle at 10% 8%, rgba(125, 211, 252, 0.36) 0%, transparent 72%), radial-gradient(520px circle at 92% 28%, rgba(165, 180, 252, 0.3) 0%, transparent 72%), radial-gradient(480px circle at 38% 92%, rgba(103, 232, 249, 0.25) 0%, transparent 72%)'
        }}
      />

      <div className="relative z-10 max-w-7xl mx-auto space-y-4 sm:space-y-6">
        <div className="solid-liquid-glass-surface p-4 sm:p-6 rounded-[20px] sm:rounded-[24px] flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold tracking-tight text-[#0f172a] dark:text-slate-50 flex items-center gap-2.5 sm:gap-3">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-sky-500/12 dark:bg-sky-500/18 border border-sky-500/30 dark:border-sky-400/35 text-sky-600 dark:text-sky-400 flex items-center justify-center shadow-sm shrink-0">
                <Shield className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <span className="leading-tight">Master Admin Control Center</span>
            </h1>
            <p className="text-xs sm:text-sm text-[#475569] dark:text-slate-300 font-medium mt-1.5">
              Manage lecture uploads, duplicate protection, website shutdown control, and security settings.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto">
            <button
              type="button"
              disabled={isTogglingLightsOut}
              onClick={handleToggleWebsiteShutdown}
              className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors shadow-sm cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                lightsOutEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-rose-600 hover:bg-rose-500 text-white'
              }`}
            >
              {isTogglingLightsOut ? (
                <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
              ) : lightsOutEnabled ? (
                <Power className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <PowerOff className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              )}
              <span>{lightsOutEnabled ? 'Website OFF · Turn ON' : 'Turn Off Website'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                playSound('click', soundEnabled);
                setActiveTab('shutdown');
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-xl font-bold text-xs sm:text-sm bg-purple-500/12 hover:bg-purple-500/20 text-purple-700 dark:text-purple-300 border border-purple-500/30 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Set Timer</span>
            </button>

            {onSwitchToLiveMode && (
              <button
                onClick={() => {
                  playSound('click', soundEnabled);
                  onSwitchToLiveMode();
                }}
                className="px-3.5 sm:px-5 py-2 sm:py-2.5 bg-sky-500/10 hover:bg-sky-500/20 dark:bg-sky-500/16 dark:hover:bg-sky-500/26 text-sky-700 dark:text-sky-300 border border-sky-500/30 dark:border-sky-400/35 font-semibold text-xs sm:text-sm rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                Switch to Live Mode
              </button>
            )}
            {onClose && (
              <button
                onClick={() => {
                  playSound('click', soundEnabled);
                  onClose();
                }}
                className="px-3.5 sm:px-5 py-2 sm:py-2.5 bg-white/75 hover:bg-white dark:bg-white/[0.08] dark:hover:bg-white/[0.15] text-slate-700 dark:text-slate-200 font-semibold text-xs sm:text-sm rounded-xl border border-white/85 dark:border-white/15 shadow-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Close Portal
              </button>
            )}
          </div>
        </div>

        {lightsOutEnabled && (
          <div className="rounded-2xl bg-rose-600 dark:bg-rose-600/90 dark:border dark:border-rose-400/35 text-white px-4 py-3 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-semibold">
              <PowerOff className="w-4 h-4 shrink-0" />
              <span>
                Website is currently TURNED OFF for all visitors. Only verified Admins can bypass using the Admin Code.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playSound('click', soundEnabled);
                  setActiveTab('shutdown');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs whitespace-nowrap cursor-pointer transition-colors"
              >
                Timer &amp; Settings
              </button>
              <button
                type="button"
                disabled={isTogglingLightsOut}
                onClick={handleToggleWebsiteShutdown}
                className="px-4 py-1.5 rounded-xl bg-white dark:bg-slate-950 text-rose-700 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-slate-900 font-extrabold text-xs whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {isTogglingLightsOut ? 'Updating...' : 'Turn Website Back ON'}
              </button>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1.5 -mx-1 px-1 scrollbar-none">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  playSound('click', soundEnabled);
                  triggerHaptic('light', hapticsEnabled);
                  setActiveTab(tab.id as typeof activeTab);
                }}
                className={`flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl font-semibold text-xs sm:text-sm whitespace-nowrap transition-colors duration-150 cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-gradient-to-r from-sky-500 to-sky-600 text-white shadow-sm'
                    : 'solid-liquid-glass-bar text-[#475569] hover:text-[#0f172a] dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${isActive ? 'text-white' : 'text-sky-600 dark:text-sky-400'}`} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content Panel */}
        <div className="rounded-[20px] sm:rounded-[24px] p-3 sm:p-6 overflow-x-clip bg-white/88 dark:bg-slate-900/85 border border-white/80 dark:border-white/12 shadow-[0_14px_34px_-12px_rgba(15,23,42,0.12)]">
          {activeTab === 'upload' && (
            <AdminUploadLecturesPanel
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
              showToast={showToast}
            />
          )}
          {activeTab === 'sitemap' && (
            <SitemapVideoEnginePanel
              enableImport
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
              showToast={showToast}
            />
          )}
          {activeTab === 'live' && <AdminLiveSessionsPanel />}
          {activeTab === 'notepad' && (
            <AdminAiNotepadUploader
              targets={notepadTargets}
              subFolders={notepadSubFolders}
              defaultSubjectId={subjects[0]?.id || 'science'}
              defaultSubFolderId="lecture"
              onUploadSingleMaterial={async (mat) => {
                await createStudyMaterial(mat);
              }}
              showToast={showToast}
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
            />
          )}
          {activeTab === 'folders' && (
            <AdminCustomFoldersPanel
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
              showToast={showToast}
            />
          )}
          {activeTab === 'shutdown' && (
            <AdminWebsiteShutdownPanel
              soundEnabled={soundEnabled}
              hapticsEnabled={hapticsEnabled}
              showToast={showToast}
            />
          )}
          {activeTab === 'streaming' && <AdminStreamingSettingsPanel />}
          {activeTab === 'password' && <AdminPasswordPanel />}
          {activeTab === 'chats' && (
            <AdminYukiChatsPanel soundEnabled={soundEnabled} hapticsEnabled={hapticsEnabled} showToast={showToast} />
          )}
        </div>
      </div>
    </div>
  );
};