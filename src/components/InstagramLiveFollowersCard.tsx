import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { fetchApiWithFallback } from '../utils/liveVoiceClient';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import { useStudy } from '../context/StudyContext';

const INSTAGRAM_PROFILE_URL =
  'https://www.instagram.com/study_alpha_pro?gwpx=NzIwamphcTF5ejAz';
const INSTAGRAM_HANDLE = '@study_alpha_pro';
const TELEGRAM_INVITE_URL = 'https://t.me/+7ZRui0Iw2aRiZDZl';

const INSTAGRAM_POLL_INTERVAL_MS = 300_000; // 5m
const TELEGRAM_POLL_INTERVAL_MS = 120_000; // 2m
const FOCUS_REFRESH_COOLDOWN_MS = 45_000;

interface InstagramLiveResponse {
  ok: boolean;
  username?: string;
  displayName?: string;
  profileUrl?: string;
  followersCount?: number;
  followersText?: string;
  postsCount?: number | null;
}

interface TelegramLiveResponse {
  ok: boolean;
  title?: string;
  inviteUrl?: string;
  subscribersCount?: number;
  subscribersText?: string;
  unitLabel?: 'Subscriber' | 'Subscribers' | 'Member' | 'Members';
  onlineCount?: number | null;
  nextRefreshMs?: number;
}

function formatCountdownMMSS(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const InstagramGlyph: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
    <circle cx="12" cy="12" r="4.25" />
    <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);

const TelegramGlyph: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M21.426 3.553a1.25 1.25 0 0 0-1.335-.185L2.95 10.228a1.25 1.25 0 0 0 .06 2.34l4.38 1.46 1.69 5.07c.23.69 1.1.89 1.61.37l2.43-2.46 4.46 3.29c.76.56 1.85.14 2.04-.78l2.58-14.47a1.25 1.25 0 0 0-.774-1.495ZM9.25 13.4l8.36-5.34-6.48 6.84-.35 2.68-1.26-3.79-.27-.39Z" />
  </svg>
);

// Module-scoped cache & backoff so route remounts never wipe cooldowns or burst requests
let sharedIgData: InstagramLiveResponse | null = null;
let sharedTgData: TelegramLiveResponse | null = null;
let sharedIgBackoffUntil = 0;
let sharedTgBackoffUntil = 0;
let sharedIgLastFetchAt = 0;
let sharedTgLastFetchAt = 0;
let sharedTgNextSyncAt = 0;
let sharedLastFocusFetchAt = 0;

export const InstagramLiveFollowersCard: React.FC = () => {
  const { soundEnabled, hapticsEnabled } = useStudy();
  const mountedRef = useRef<boolean>(true);

  // Instagram state
  const [igFollowersText, setIgFollowersText] = useState<string | null>(() =>
    sharedIgData && typeof sharedIgData.followersCount === 'number'
      ? sharedIgData.followersText || sharedIgData.followersCount.toLocaleString('en-US')
      : null
  );
  const [igFollowersCount, setIgFollowersCount] = useState<number | null>(() =>
    typeof sharedIgData?.followersCount === 'number' ? sharedIgData.followersCount : null
  );
  const [igPostsCount, setIgPostsCount] = useState<number | null>(() =>
    typeof sharedIgData?.postsCount === 'number' ? sharedIgData.postsCount : null
  );
  const [igProfileUrl, setIgProfileUrl] = useState<string>(
    () => sharedIgData?.profileUrl || INSTAGRAM_PROFILE_URL
  );
  const [igLoading, setIgLoading] = useState<boolean>(() => !sharedIgData);

  // Telegram state
  const [tgTitle, setTgTitle] = useState<string>(() => sharedTgData?.title || 'STUDY ALPHA PRO');
  const [tgSubscribersText, setTgSubscribersText] = useState<string | null>(() =>
    sharedTgData && typeof sharedTgData.subscribersCount === 'number'
      ? sharedTgData.subscribersText || sharedTgData.subscribersCount.toLocaleString('en-US')
      : null
  );
  const [tgUnitLabel, setTgUnitLabel] = useState<string>(() => sharedTgData?.unitLabel || 'Subscribers');
  const [tgOnlineCount, setTgOnlineCount] = useState<number | null>(() =>
    typeof sharedTgData?.onlineCount === 'number' ? sharedTgData.onlineCount : null
  );
  const [tgInviteUrl, setTgInviteUrl] = useState<string>(
    () => sharedTgData?.inviteUrl || TELEGRAM_INVITE_URL
  );
  const [tgLoading, setTgLoading] = useState<boolean>(() => !sharedTgData);
  const [tgCountdownSec, setTgCountdownSec] = useState<number>(() =>
    sharedTgNextSyncAt > Date.now()
      ? Math.ceil((sharedTgNextSyncAt - Date.now()) / 1000)
      : Math.round(TELEGRAM_POLL_INTERVAL_MS / 1000)
  );

  const fetchInstagramCount = useCallback(async (respectFreshCache = true) => {
    const now = Date.now();
    if (!mountedRef.current || now < sharedIgBackoffUntil) {
      if (mountedRef.current) setIgLoading(false);
      return;
    }
    if (respectFreshCache && sharedIgLastFetchAt > 0 && now - sharedIgLastFetchAt < INSTAGRAM_POLL_INTERVAL_MS) {
      if (mountedRef.current) setIgLoading(false);
      return;
    }
    sharedIgLastFetchAt = now;
    try {
      const resp = await fetchApiWithFallback(
        '/api/instagram/live-followers',
        { method: 'GET', cache: 'no-store' },
        { perOriginTimeoutMs: 7500 }
      );
      if (resp.status === 429 || resp.status === 503) {
        sharedIgBackoffUntil = Date.now() + 90_000;
        return;
      }
      const data = (await resp.json().catch(() => null)) as InstagramLiveResponse | null;
      if (!mountedRef.current) return;

      if (resp.ok && data?.ok && typeof data.followersCount === 'number') {
        sharedIgBackoffUntil = 0;
        sharedIgData = data;
        setIgFollowersCount(data.followersCount);
        setIgFollowersText(data.followersText || data.followersCount.toLocaleString('en-US'));
        setIgPostsCount(typeof data.postsCount === 'number' ? data.postsCount : null);
        if (data.profileUrl) setIgProfileUrl(data.profileUrl);
      }
    } catch {
      sharedIgBackoffUntil = Date.now() + 60_000;
    } finally {
      if (mountedRef.current) setIgLoading(false);
    }
  }, []);

  const fetchTelegramCount = useCallback(async (respectFreshCache = true) => {
    const now = Date.now();
    if (!mountedRef.current || now < sharedTgBackoffUntil) {
      if (mountedRef.current) setTgLoading(false);
      return;
    }
    if (respectFreshCache && sharedTgLastFetchAt > 0 && now - sharedTgLastFetchAt < TELEGRAM_POLL_INTERVAL_MS) {
      if (mountedRef.current) setTgLoading(false);
      return;
    }
    sharedTgLastFetchAt = now;
    try {
      const resp = await fetchApiWithFallback(
        '/api/telegram/live-members',
        { method: 'GET', cache: 'no-store' },
        { perOriginTimeoutMs: 7500 }
      );
      if (resp.status === 429 || resp.status === 503) {
        sharedTgBackoffUntil = Date.now() + 30_000;
        sharedTgNextSyncAt = Date.now() + 30_000;
        if (mountedRef.current) setTgCountdownSec(30);
        return;
      }
      const data = (await resp.json().catch(() => null)) as TelegramLiveResponse | null;
      if (!mountedRef.current) return;

      if (resp.ok && data?.ok && typeof data.subscribersCount === 'number') {
        sharedTgBackoffUntil = 0;
        sharedTgData = data;
        const nextMs =
          typeof data.nextRefreshMs === 'number' && data.nextRefreshMs >= 5_000
            ? data.nextRefreshMs
            : TELEGRAM_POLL_INTERVAL_MS;
        sharedTgNextSyncAt = Date.now() + nextMs;
        setTgCountdownSec(Math.ceil(nextMs / 1000));
        setTgSubscribersText(
          data.subscribersText || data.subscribersCount.toLocaleString('en-US')
        );
        if (data.unitLabel) setTgUnitLabel(data.unitLabel);
        if (data.title) setTgTitle(data.title);
        setTgOnlineCount(typeof data.onlineCount === 'number' ? data.onlineCount : null);
        if (data.inviteUrl) setTgInviteUrl(data.inviteUrl);
      }
    } catch {
      sharedTgBackoffUntil = Date.now() + 30_000;
      sharedTgNextSyncAt = Date.now() + 30_000;
      if (mountedRef.current) setTgCountdownSec(30);
    } finally {
      if (mountedRef.current) setTgLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void fetchInstagramCount(true);
    void fetchTelegramCount(true);

    const igInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchInstagramCount(false);
      }
    }, INSTAGRAM_POLL_INTERVAL_MS);

    const tgCountdownTick = window.setInterval(() => {
      if (!mountedRef.current) return;
      if (sharedTgNextSyncAt <= 0) {
        sharedTgNextSyncAt = Date.now() + TELEGRAM_POLL_INTERVAL_MS;
      }
      const remSec = Math.max(0, Math.ceil((sharedTgNextSyncAt - Date.now()) / 1000));
      setTgCountdownSec(remSec);
      if (remSec <= 0 && document.visibilityState === 'visible') {
        sharedTgNextSyncAt = Date.now() + TELEGRAM_POLL_INTERVAL_MS;
        void fetchTelegramCount(false);
      }
    }, 1000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - sharedLastFocusFetchAt < FOCUS_REFRESH_COOLDOWN_MS) return;
      sharedLastFocusFetchAt = Date.now();
      void fetchInstagramCount(true);
      void fetchTelegramCount(true);
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      mountedRef.current = false;
      window.clearInterval(igInterval);
      window.clearInterval(tgCountdownTick);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [fetchInstagramCount, fetchTelegramCount]);

  return (
    <section
      aria-label="Study Alpha Pro Instagram and Telegram community counts"
      className="w-full max-w-4xl mx-auto px-0.5"
    >
      <div className="sapro-hover-scope grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 overflow-visible">
        {/* Instagram Curved Rectangular Card */}
        <div className="sapro-hover-card relative w-full rounded-[22px] sm:rounded-[24px] px-3.5 py-3 sm:px-4 sm:py-3.5 bg-white/95 border border-slate-200/85 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <a
                href={igProfileUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Study Alpha Pro on Instagram"
                className="no-liquid w-11 h-11 sm:w-12 sm:h-12 rounded-[15px] sm:rounded-[16px] bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-6px_rgba(221,42,123,0.45)] hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <InstagramGlyph className="w-5 h-5 sm:w-6 sm:h-6" />
              </a>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 min-w-0">
                  <span className="shrink-0 text-slate-800 uppercase tracking-wider">Instagram</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href={igProfileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-slate-900 truncate transition-colors"
                  >
                    {INSTAGRAM_HANDLE}
                  </a>
                </div>

                <div className="mt-0.5 flex items-baseline gap-1.5 min-w-0">
                  {igLoading ? (
                    <span className="text-xs sm:text-sm font-medium text-slate-400">
                      Loading followers…
                    </span>
                  ) : igFollowersText !== null ? (
                    <>
                      <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tabular-nums leading-none">
                        {igFollowersText}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-slate-600 whitespace-nowrap">
                        {igFollowersCount === 1 ? 'Follower' : 'Followers'}
                      </span>
                      {igPostsCount !== null && (
                        <span className="hidden min-[400px]:inline text-xs font-medium text-slate-400 tabular-nums whitespace-nowrap">
                          · {igPostsCount} {igPostsCount === 1 ? 'Post' : 'Posts'}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-xs sm:text-sm font-medium text-slate-500">
                      {INSTAGRAM_HANDLE}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <a
              href={igProfileUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                playSound('click', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
              }}
              className="no-liquid inline-flex items-center justify-center gap-1.5 h-10 px-3.5 sm:px-4 rounded-[13px] bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <span>Follow</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>

        {/* Telegram Channel Curved Rectangular Card with Live Countdown */}
        <div className="sapro-hover-card relative w-full rounded-[22px] sm:rounded-[24px] px-3.5 py-3 sm:px-4 sm:py-3.5 bg-white/95 border border-slate-200/85 shadow-[0_10px_28px_-14px_rgba(15,23,42,0.14)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <a
                href={tgInviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Join Study Alpha Pro on Telegram"
                className="no-liquid w-11 h-11 sm:w-12 sm:h-12 rounded-[15px] sm:rounded-[16px] bg-gradient-to-tr from-[#0284C7] via-[#0EA5E9] to-[#38BDF8] text-white flex items-center justify-center shrink-0 shadow-[0_8px_18px_-6px_rgba(14,165,233,0.42)] hover:opacity-95 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <TelegramGlyph className="w-5 h-5 sm:w-6 sm:h-6 -ml-0.5" />
              </a>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 min-w-0">
                  <span className="shrink-0 text-slate-800 uppercase tracking-wider">Telegram</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href={tgInviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-slate-900 truncate transition-colors"
                  >
                    {tgTitle}
                  </a>
                  <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 tabular-nums shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Live {formatCountdownMMSS(tgCountdownSec)}</span>
                  </span>
                </div>

                <div className="mt-0.5 flex items-baseline gap-1.5 min-w-0">
                  {tgLoading ? (
                    <span className="text-xs sm:text-sm font-medium text-slate-400">
                      Loading subscribers…
                    </span>
                  ) : tgSubscribersText !== null ? (
                    <>
                      <span className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 tabular-nums leading-none">
                        {tgSubscribersText}
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-slate-600 whitespace-nowrap">
                        {tgUnitLabel}
                      </span>
                      {tgOnlineCount !== null && tgOnlineCount > 0 && (
                        <span className="hidden min-[400px]:inline text-xs font-medium text-slate-400 tabular-nums whitespace-nowrap">
                          · {tgOnlineCount.toLocaleString('en-US')} online
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-xs sm:text-sm font-medium text-slate-500">
                      Official Channel
                    </span>
                  )}
                </div>
              </div>
            </div>

            <a
              href={tgInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                playSound('click', soundEnabled);
                triggerHaptic('light', hapticsEnabled);
              }}
              className="no-liquid inline-flex items-center justify-center gap-1.5 h-10 px-3.5 sm:px-4 rounded-[13px] bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700 text-white text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 shadow-[0_6px_16px_-6px_rgba(37,99,235,0.45)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <span>Join</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
};
