import { useCallback, useEffect, useState } from 'react';
import {
  BASE_NEXT_TOPPERS_SUBSCRIBERS,
  LectureComment,
  LectureReactionType,
  LectureStats,
  addLectureComment,
  createEmptyLectureStats,
  deleteLectureComment,
  getEngagementDeviceId,
  getSeededBaseLikes,
  getSeededBaseViews,
  recordRealLectureView,
  subscribeToChannelStats,
  subscribeToDeviceReaction,
  subscribeToDeviceSubscription,
  subscribeToLectureComments,
  subscribeToLectureStats,
  toggleChannelSubscription,
  toggleLectureReaction
} from '../services/lectureEngagementService';
import { getPublicDeviceProfileIdentity } from '../services/deviceProfileService';
import { detectDeviceMetadata } from '../utils/deviceKeyVerification';
import { playSound, triggerHaptic } from '../utils/soundAndHaptics';
import {
  getNotificationPermissionStatus,
  isLectureAlertsSubscribed,
  requestBrowserNotificationPermissionSync,
  setLectureAlertsSubscribed,
  triggerNativeNotification
} from '../utils/liveClassroomService';

export const DEFAULT_CHANNEL_ID = 'next_toppers';
export const DEFAULT_CHANNEL_NAME = 'Next Toppers';

interface UseLectureEngagementOptions {
  enabled: boolean;
  materialId: string;
  channelId?: string;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  onShowToast?: (msg: string, type?: 'info' | 'success' | 'error' | 'theme') => void;
}

export function useLectureEngagement({
  enabled,
  materialId,
  channelId = DEFAULT_CHANNEL_ID,
  soundEnabled,
  hapticsEnabled,
  onShowToast
}: UseLectureEngagementOptions) {
  const [stats, setStats] = useState<LectureStats>(() => createEmptyLectureStats(materialId));
  const [myReaction, setMyReaction] = useState<LectureReactionType>(null);
  const [comments, setComments] = useState<LectureComment[]>([]);
  const [subscriberCount, setSubscriberCount] = useState<number>(0);
  const [isSubscribed, setIsSubscribed] = useState<boolean>(() => isLectureAlertsSubscribed());
  const [isReacting, setIsReacting] = useState<boolean>(false);
  const [isSubscribing, setIsSubscribing] = useState<boolean>(false);
  const [isPosting, setIsPosting] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [publicIdentity, setPublicIdentity] = useState(() => getPublicDeviceProfileIdentity());
  const myDeviceId = getEngagementDeviceId();

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const syncIdentity = () => {
      if (active) setPublicIdentity(getPublicDeviceProfileIdentity());
    };
    syncIdentity();
    detectDeviceMetadata()
      .then(() => syncIdentity())
      .catch(() => {});
    window.addEventListener('sapro-device-profile-updated', syncIdentity);
    return () => {
      active = false;
      window.removeEventListener('sapro-device-profile-updated', syncIdentity);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !materialId) return;
    setStats(createEmptyLectureStats(materialId));
    setMyReaction(null);
    setComments([]);

    const unsubStats = subscribeToLectureStats(materialId, setStats);
    const unsubReaction = subscribeToDeviceReaction(materialId, setMyReaction);
    const unsubComments = subscribeToLectureComments(materialId, setComments);

    void recordRealLectureView(materialId);

    return () => {
      unsubStats();
      unsubReaction();
      unsubComments();
    };
  }, [enabled, materialId]);

  useEffect(() => {
    if (!enabled || !channelId) return;
    const unsubSubCount = subscribeToChannelStats(channelId, setSubscriberCount);
    const unsubMySub = subscribeToDeviceSubscription(channelId, (subbed) => {
      setIsSubscribed(subbed);
      setLectureAlertsSubscribed(subbed);
    });
    return () => {
      unsubSubCount();
      unsubMySub();
    };
  }, [enabled, channelId]);

  const handleReact = useCallback(
    async (target: 'like' | 'dislike') => {
      if (!enabled || isReacting) return;
      setIsReacting(true);
      playSound('click', soundEnabled);
      triggerHaptic('light', hapticsEnabled);
      try {
        const next = await toggleLectureReaction(materialId, target);
        setMyReaction(next);
      } catch {
        onShowToast?.('Could not update reaction right now.', 'error');
      } finally {
        setIsReacting(false);
      }
    },
    [enabled, hapticsEnabled, isReacting, materialId, onShowToast, soundEnabled]
  );

  const handleToggleSubscribe = useCallback(async () => {
    if (!enabled || isSubscribing) return;
    setIsSubscribing(true);
    playSound('click', soundEnabled);
    triggerHaptic('medium', hapticsEnabled);

    const willAttemptSubscribe = !isSubscribed;
    // Call browser Notification.requestPermission() immediately inside the user click gesture
    // before any awaited network/Firestore calls so Chrome reliably displays the prompt.
    const permissionPromise = willAttemptSubscribe
      ? requestBrowserNotificationPermissionSync()
      : null;

    let nextSubscribed = willAttemptSubscribe;
    let permission: NotificationPermission = getNotificationPermissionStatus();

    try {
      const [cloudRes, resolvedPerm] = await Promise.all([
        toggleChannelSubscription(channelId).catch(() => willAttemptSubscribe),
        permissionPromise ?? Promise.resolve(getNotificationPermissionStatus())
      ]);
      nextSubscribed = cloudRes;
      permission = resolvedPerm;
    } catch {
      nextSubscribed = willAttemptSubscribe;
    }

    try {
      setIsSubscribed(nextSubscribed);
      setLectureAlertsSubscribed(nextSubscribed);

      if (nextSubscribed) {
        if (permission === 'granted') {
          void triggerNativeNotification({
            id: `sub_ok_${Date.now()}`,
            title: `Subscribed to ${DEFAULT_CHANNEL_NAME}`,
            body: 'Notifications are ON. You will be alerted whenever a new lecture is added live.',
            subjectName: DEFAULT_CHANNEL_NAME,
            customImageUrl: '/pwa-192x192.png',
            classroomUrl: '/',
            timestamp: Date.now()
          });
          onShowToast?.(
            `Subscribed to ${DEFAULT_CHANNEL_NAME} · Live lecture alerts enabled!`,
            'success'
          );
        } else if (permission === 'denied') {
          onShowToast?.(
            `Subscribed! Allow notifications in Chrome site settings to get new lecture alerts.`,
            'info'
          );
        } else {
          onShowToast?.(`Subscribed to ${DEFAULT_CHANNEL_NAME}`, 'success');
        }
      } else {
        onShowToast?.(`Unsubscribed from ${DEFAULT_CHANNEL_NAME}`, 'success');
      }
    } finally {
      setIsSubscribing(false);
    }
  }, [channelId, enabled, hapticsEnabled, isSubscribed, isSubscribing, onShowToast, soundEnabled]);

  const handlePostComment = useCallback(
    async (rawText: string, videoTimestampSec?: number | null): Promise<boolean> => {
      const trimmed = (rawText || '').trim();
      if (!enabled || !trimmed || isPosting) return false;
      setIsPosting(true);
      playSound('click', soundEnabled);
      try {
        await addLectureComment(materialId, trimmed, videoTimestampSec);
        triggerHaptic('success', hapticsEnabled);
        return true;
      } catch (err: unknown) {
        onShowToast?.(err instanceof Error ? err.message : 'Could not post comment.', 'error');
        return false;
      } finally {
        setIsPosting(false);
      }
    },
    [enabled, hapticsEnabled, isPosting, materialId, onShowToast, soundEnabled]
  );

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      if (!enabled || deletingId) return;
      setDeletingId(commentId);
      playSound('click', soundEnabled);
      try {
        await deleteLectureComment(materialId, commentId);
      } catch {
        onShowToast?.('Could not delete comment.', 'error');
      } finally {
        setDeletingId(null);
      }
    },
    [deletingId, enabled, materialId, onShowToast, soundEnabled]
  );

  const seededBaseLikes = materialId ? getSeededBaseLikes(materialId) : 0;
  const seededBaseViews = materialId ? getSeededBaseViews(materialId) : 0;
  const displayStats: LectureStats = {
    ...stats,
    viewCount: stats.viewCount + seededBaseViews,
    likeCount: stats.likeCount + seededBaseLikes
  };
  const displaySubscriberCount = BASE_NEXT_TOPPERS_SUBSCRIBERS + subscriberCount;

  return {
    stats: displayStats,
    myReaction,
    comments,
    subscriberCount: displaySubscriberCount,
    isSubscribed,
    isReacting,
    isSubscribing,
    isPosting,
    deletingId,
    myDeviceId,
    publicIdentity,
    handleReact,
    handleToggleSubscribe,
    handlePostComment,
    handleDeleteComment
  };
}
