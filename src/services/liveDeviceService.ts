import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch
} from 'firebase/firestore';
import { db } from '../firebase/config';
import {
  buildStableHardwareCluster,
  drainPendingLegacyDeviceIds,
  getOrCreateRecognizedDeviceId
} from './authAndDeviceService';
import { detectDeviceMetadata } from '../utils/deviceKeyVerification';
import { getPublicDeviceProfileIdentity } from './deviceProfileService';

export type DeviceProxyStatus = 'verified' | 'flagged' | 'blocked';

export interface LiveDeviceRecord {
  deviceId: string;
  deviceName: string;
  os: string;
  browser: string;
  uiMode: 'varom' | 'old' | 'sudharshan' | 'pending';
  isActive: boolean;
  firstSeenAt: number;
  lastSeenAt: number;
  currentPage?: string;
  customName?: string;
  avatarDataUrl?: string;
  age?: number;
  hardwareCluster?: string;
  proxyStatus?: DeviceProxyStatus;
  proxyReason?: string;
}

const FIRST_SEEN_KEY = 'sapro_live_device_first_seen_v1';
const HEARTBEAT_DEDUPE_MS = 240_000;

let lastDeviceHeartbeatSig = '';
let lastDeviceHeartbeatAt = 0;

function sanitizeDocId(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 120);
  return cleaned || 'device_unknown';
}

function getOrSaveFirstSeenAt(now: number): number {
  try {
    const raw = localStorage.getItem(FIRST_SEEN_KEY);
    const parsed = raw ? Number(raw) : NaN;
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= now) {
      return Math.floor(parsed);
    }
    localStorage.setItem(FIRST_SEEN_KEY, String(Math.floor(now)));
  } catch {
    // Ignore storage errors
  }
  return Math.floor(now);
}

/**
 * Checks Firestore `liveDevices/{deviceId}` to recognize a previously seen physical device
 * even if local browser storage was cleared.
 */
export async function checkDeviceSeenWelcomeInCloud(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  try {
    const deviceId = sanitizeDocId(getOrCreateRecognizedDeviceId());
    const snap = await getDoc(doc(db, 'liveDevices', deviceId));
    if (!snap.exists()) return false;
    const data = snap.data() as Partial<LiveDeviceRecord>;
    const firstSeenAt = typeof data?.firstSeenAt === 'number' ? data.firstSeenAt : 0;
    return firstSeenAt > 0 && Date.now() - firstSeenAt > 15_000;
  } catch {
    return false;
  }
}

/**
 * Publishes a genuine real-time heartbeat for this physical device into `liveDevices/{deviceId}`.
 * Stores public nickname, DP, age, OS, browser, hardware cluster, & proxy state — NEVER email/Gmail.
 */
export async function upsertLiveDeviceHeartbeat(params: {
  uiMode: 'varom' | 'old' | 'sudharshan' | 'pending';
  isActive: boolean;
  currentPage?: string;
  proxyStatus?: DeviceProxyStatus;
  proxyReason?: string;
  force?: boolean;
}): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const meta = await detectDeviceMetadata().catch(() => null);
  if (!meta) return;

  const cleanName = (meta.deviceName || '').trim();
  if (!cleanName || cleanName.toLowerCase().includes('headless')) {
    return;
  }

  const deviceId = sanitizeDocId(getOrCreateRecognizedDeviceId());
  const hardwareCluster = buildStableHardwareCluster();
  const normalizedUiMode: 'varom' | 'old' | 'sudharshan' | 'pending' =
    params.uiMode === 'old' || params.uiMode === 'sudharshan' || params.uiMode === 'pending'
      ? params.uiMode
      : 'varom';
  const cleanPage = (params.currentPage || 'Home').trim().slice(0, 80);
  const publicIdentity = getPublicDeviceProfileIdentity();
  const customName = publicIdentity.customName ? publicIdentity.customName.slice(0, 60) : '';
  const avatarDataUrl =
    publicIdentity.avatarDataUrl && publicIdentity.avatarDataUrl.startsWith('data:image/')
      ? publicIdentity.avatarDataUrl.slice(0, 250000)
      : undefined;
  const age =
    typeof publicIdentity.age === 'number' &&
    Number.isInteger(publicIdentity.age) &&
    publicIdentity.age >= 1 &&
    publicIdentity.age <= 120
      ? publicIdentity.age
      : undefined;

  const proxyStatus: DeviceProxyStatus = params.proxyStatus || 'verified';
  const proxyReason = params.proxyReason ? params.proxyReason.trim().slice(0, 200) : undefined;

  const now = Date.now();
  const sig = `${deviceId}|${cleanName}|${customName}|${avatarDataUrl ? avatarDataUrl.length : 0}|${age || ''}|${normalizedUiMode}|${params.isActive}|${cleanPage}|${proxyStatus}`;
  if (!params.force && sig === lastDeviceHeartbeatSig && now - lastDeviceHeartbeatAt < HEARTBEAT_DEDUPE_MS) {
    return;
  }

  const payload: LiveDeviceRecord = {
    deviceId,
    deviceName: cleanName.slice(0, 160),
    os: (meta.os || 'OS').slice(0, 64),
    browser: (meta.browser || 'Browser').slice(0, 64),
    uiMode: normalizedUiMode,
    isActive: Boolean(params.isActive),
    firstSeenAt: getOrSaveFirstSeenAt(now),
    lastSeenAt: now,
    currentPage: cleanPage,
    hardwareCluster,
    proxyStatus,
    ...(customName ? { customName } : {}),
    ...(avatarDataUrl ? { avatarDataUrl } : {}),
    ...(age !== undefined ? { age } : {}),
    ...(proxyReason ? { proxyReason } : {})
  };

  try {
    await setDoc(doc(db, 'liveDevices', deviceId), payload, { merge: true });
    lastDeviceHeartbeatSig = sig;
    lastDeviceHeartbeatAt = now;

    // Clean up any legacy duplicate IDs replaced during canonical ID adoption
    const staleIds = drainPendingLegacyDeviceIds();
    for (const staleId of staleIds) {
      const safeStale = sanitizeDocId(staleId);
      if (safeStale && safeStale !== deviceId) {
        deleteDoc(doc(db, 'liveDevices', safeStale)).catch(() => {});
      }
    }
  } catch (err) {
    console.debug('Live device heartbeat notice:', err);
  }
}

/**
 * Subscribes to all live devices and deduplicates multiple docs belonging to the exact same
 * physical hardware cluster so Admin Portal displays ONE unified entry per device.
 */
export function subscribeToAllLiveDevices(
  onUpdate: (devices: LiveDeviceRecord[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const q = query(
    collection(db, 'liveDevices'),
    orderBy('lastSeenAt', 'desc'),
    limit(120)
  );

  return onSnapshot(
    q,
    (snap) => {
      const rawList: LiveDeviceRecord[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Partial<LiveDeviceRecord>;
        if (!d || !d.deviceName) return;
        if (d.deviceName.toLowerCase().includes('headless')) return;
        rawList.push({
          deviceId: docSnap.id,
          deviceName: String(d.deviceName).trim().slice(0, 160),
          os: String(d.os || 'OS').trim().slice(0, 64),
          browser: String(d.browser || 'Browser').trim().slice(0, 64),
          uiMode:
            d.uiMode === 'old' || d.uiMode === 'sudharshan' || d.uiMode === 'pending'
              ? d.uiMode
              : 'varom',
          isActive: Boolean(d.isActive),
          firstSeenAt: typeof d.firstSeenAt === 'number' ? d.firstSeenAt : 0,
          lastSeenAt: typeof d.lastSeenAt === 'number' ? d.lastSeenAt : 0,
          currentPage: d.currentPage ? String(d.currentPage).slice(0, 80) : 'Home',
          customName: d.customName ? String(d.customName).trim().slice(0, 60) : undefined,
          avatarDataUrl:
            typeof d.avatarDataUrl === 'string' && d.avatarDataUrl.startsWith('data:image/')
              ? d.avatarDataUrl.slice(0, 250000)
              : undefined,
          age:
            typeof d.age === 'number' && Number.isInteger(d.age) && d.age >= 1 && d.age <= 120
              ? d.age
              : undefined,
          hardwareCluster: d.hardwareCluster ? String(d.hardwareCluster).slice(0, 128) : undefined,
          proxyStatus:
            d.proxyStatus === 'blocked' || d.proxyStatus === 'flagged' ? d.proxyStatus : 'verified',
          proxyReason: d.proxyReason ? String(d.proxyReason).slice(0, 200) : undefined
        });
      });

      rawList.sort((a, b) => b.lastSeenAt - a.lastSeenAt);

      // Deduplicate records sharing the same hardwareCluster, merging profile details
      const byCluster = new Map<string, LiveDeviceRecord>();
      for (const dev of rawList) {
        const dedupeKey = dev.hardwareCluster ? `cluster:${dev.hardwareCluster}` : `id:${dev.deviceId}`;
        const existing = byCluster.get(dedupeKey);
        if (!existing) {
          byCluster.set(dedupeKey, dev);
        } else {
          // Keep fresher record as primary, enrich missing customName/avatar/age from older doc
          if (!existing.customName && dev.customName) existing.customName = dev.customName;
          if (!existing.avatarDataUrl && dev.avatarDataUrl) existing.avatarDataUrl = dev.avatarDataUrl;
          if (existing.age === undefined && dev.age !== undefined) existing.age = dev.age;
          if (dev.isActive && !existing.isActive) existing.isActive = true;
          if (dev.firstSeenAt > 0 && (existing.firstSeenAt === 0 || dev.firstSeenAt < existing.firstSeenAt)) {
            existing.firstSeenAt = dev.firstSeenAt;
          }
        }
      }

      const deduped = Array.from(byCluster.values()).sort((a, b) => b.lastSeenAt - a.lastSeenAt);
      onUpdate(deduped);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function removeLiveDeviceRecord(deviceId: string): Promise<void> {
  const safeId = sanitizeDocId(deviceId);
  await deleteDoc(doc(db, 'liveDevices', safeId));
}

export async function clearOfflineLiveDeviceRecords(
  devices: LiveDeviceRecord[],
  activeThresholdMs = 150_000
): Promise<number> {
  const now = Date.now();
  const offline = devices.filter((d) => !d.isActive || now - d.lastSeenAt >= activeThresholdMs);
  if (offline.length === 0) return 0;

  const batch = writeBatch(db);
  for (const dev of offline.slice(0, 400)) {
    batch.delete(doc(db, 'liveDevices', sanitizeDocId(dev.deviceId)));
  }
  await batch.commit();
  return Math.min(offline.length, 400);
}
