import { doc, getDoc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase/config';
import {
  buildStableHardwareCluster,
  getOrCreateRecognizedDeviceId
} from './authAndDeviceService';
import { detectDeviceMetadata, getPublicDeviceName } from '../utils/deviceKeyVerification';
import { getIdentityKv, setIdentityKv } from '../utils/indexedDbCache';

export interface DeviceProfile {
  deviceId: string;
  displayName: string;
  realDeviceName: string;
  photoDataUrl?: string;
  gmail?: string;
  age?: number;
  uiChoice?: 'pending' | 'varom' | 'old';
  uiLocked: boolean;
  nicknameCustomized?: boolean;
  setupCompletedAt?: number;
  hardwareCluster?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PresetAvatarOption {
  id: string;
  label: string;
  from: string;
  to: string;
  glyph: string;
}

export const PRESET_AVATARS: PresetAvatarOption[] = [
  { id: 'sky_scholar', label: 'Scholar', from: '#0EA5E9', to: '#2563EB', glyph: 'SA' },
  { id: 'emerald_ace', label: 'Ace', from: '#10B981', to: '#059669', glyph: '10' },
  { id: 'amber_spark', label: 'Spark', from: '#F59E0B', to: '#EA580C', glyph: '★' },
  { id: 'indigo_nova', label: 'Nova', from: '#6366F1', to: '#4338CA', glyph: '⚡' },
  { id: 'rose_blazer', label: 'Blazer', from: '#F43F5E', to: '#BE123C', glyph: '♦' },
  { id: 'teal_zen', label: 'Zen', from: '#14B8A6', to: '#0F766E', glyph: '∞' }
];

const DEVICE_PROFILE_STORAGE_KEY = 'sapro_device_profile_v1';
const SETUP_DONE_STORAGE_KEY = 'sapro_profile_setup_done_v1';
const SETUP_DONE_COOKIE_NAME = 'sapro_setup_done';
const IDB_PROFILE_KEY = 'device_profile';
const IDB_DEVICE_ID_KEY = 'canonical_device_id';

function sanitizeDocId(raw: string): string {
  const cleaned = (raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 120);
  return cleaned || 'device_unknown';
}

export function getProfileDeviceId(): string {
  return sanitizeDocId(getOrCreateRecognizedDeviceId());
}

/**
 * Generates a crisp circular-ready 192x192 JPEG data URI for a selected preset DP.
 */
export function generatePresetAvatarDataUrl(
  presetId: string,
  nicknameHint?: string
): string {
  const preset = PRESET_AVATARS.find((p) => p.id === presetId) || PRESET_AVATARS[0];
  const initial = (nicknameHint || '').trim().replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase();
  const centerText = initial || preset.glyph;

  if (typeof document === 'undefined') {
    return '';
  }

  const canvas = document.createElement('canvas');
  canvas.width = 192;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const grad = ctx.createLinearGradient(0, 0, 192, 192);
  grad.addColorStop(0, preset.from);
  grad.addColorStop(1, preset.to);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 192, 192);

  // Subtle highlight glow ring
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.arc(48, 44, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.arc(154, 152, 54, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 68px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(centerText, 96, 98);

  return canvas.toDataURL('image/jpeg', 0.88);
}

/**
 * Checks whether a display name is merely an auto-generated hardware fallback rather than a
 * student-chosen nickname.
 */
export function isDefaultHardwareDisplayName(name?: string | null): boolean {
  const clean = (name || '').trim();
  if (!clean) return true;
  if (clean.length < 2) return true;
  const low = clean.toLowerCase();
  const fallback = getPublicDeviceName().trim().toLowerCase();
  if (fallback && low === fallback) return true;
  if (/\[[a-z0-9_-]{4,12}\]$/i.test(clean)) return true;
  return /^(android smartphone|smart device|windows pc|apple mac|apple iphone|apple ipad|linux pc|chromebook|recognized device|student device)\b/i.test(
    low
  ) || /\s·\s(chrome|safari|firefox|edge|opera|brave|samsung internet|browser)$/i.test(low);
}

function readSetupDoneCookie(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    return document.cookie.split(';').some((p) => p.trim() === `${SETUP_DONE_COOKIE_NAME}=1`);
  } catch {
    return false;
  }
}

export function markProfileSetupDoneLocally(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SETUP_DONE_STORAGE_KEY, '1');
  } catch {}
  try {
    document.cookie = `${SETUP_DONE_COOKIE_NAME}=1; Max-Age=31536000; Path=/; SameSite=Lax`;
  } catch {}
}

export function hasLocalProfileSetupDoneFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem(SETUP_DONE_STORAGE_KEY) === '1') return true;
  } catch {}
  return readSetupDoneCookie();
}

export function isProfileSetupComplete(profile: DeviceProfile | null): boolean {
  if (!profile) return false;
  if (profile.setupCompletedAt && profile.setupCompletedAt > 0) {
    return true;
  }
  if (
    profile.nicknameCustomized === true &&
    profile.displayName.trim().length >= 2 &&
    !isDefaultHardwareDisplayName(profile.displayName)
  ) {
    return true;
  }
  // Legacy user who already customized name & uploaded DP or set age
  if (
    profile.displayName.trim().length >= 2 &&
    !isDefaultHardwareDisplayName(profile.displayName) &&
    (Boolean(profile.photoDataUrl) || typeof profile.age === 'number')
  ) {
    return true;
  }
  return false;
}

function normalizeParsedProfile(
  raw: Partial<DeviceProfile> | null | undefined,
  fallbackDeviceId?: string
): DeviceProfile | null {
  if (!raw || typeof raw.displayName !== 'string' || !raw.displayName.trim()) {
    return null;
  }
  const displayName = raw.displayName.trim().slice(0, 60);
  return {
    deviceId: sanitizeDocId(raw.deviceId || fallbackDeviceId || getProfileDeviceId()),
    displayName,
    realDeviceName: String(raw.realDeviceName || getPublicDeviceName()).slice(0, 160),
    photoDataUrl:
      typeof raw.photoDataUrl === 'string' && raw.photoDataUrl.startsWith('data:image/')
        ? raw.photoDataUrl.slice(0, 250000)
        : undefined,
    gmail:
      typeof raw.gmail === 'string' && raw.gmail.trim()
        ? raw.gmail.trim().slice(0, 254)
        : undefined,
    age:
      typeof raw.age === 'number' && Number.isInteger(raw.age) && raw.age >= 1 && raw.age <= 120
        ? raw.age
        : undefined,
    uiChoice:
      raw.uiChoice === 'old' || raw.uiChoice === 'varom' || raw.uiChoice === 'pending'
        ? raw.uiChoice
        : undefined,
    uiLocked: Boolean(raw.uiLocked),
    nicknameCustomized:
      typeof raw.nicknameCustomized === 'boolean'
        ? raw.nicknameCustomized
        : !isDefaultHardwareDisplayName(displayName),
    setupCompletedAt:
      typeof raw.setupCompletedAt === 'number' && raw.setupCompletedAt > 0
        ? raw.setupCompletedAt
        : undefined,
    hardwareCluster:
      typeof raw.hardwareCluster === 'string' && raw.hardwareCluster.trim()
        ? raw.hardwareCluster.trim().slice(0, 128)
        : buildStableHardwareCluster(),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now()
  };
}

export function getCachedDeviceProfile(): DeviceProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(DEVICE_PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DeviceProfile>;
    return normalizeParsedProfile(parsed);
  } catch {
    return null;
  }
}

export function writeCachedDeviceProfile(profile: DeviceProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEVICE_PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
  if (isProfileSetupComplete(profile)) {
    markProfileSetupDoneLocally();
  }
  void setIdentityKv(IDB_PROFILE_KEY, profile);
  void setIdentityKv(IDB_DEVICE_ID_KEY, profile.deviceId);
}

export async function readIndexedDbDeviceProfile(): Promise<DeviceProfile | null> {
  const stored = await getIdentityKv<Partial<DeviceProfile>>(IDB_PROFILE_KEY);
  return normalizeParsedProfile(stored);
}

export async function readIndexedDbCanonicalDeviceId(): Promise<string | null> {
  const id = await getIdentityKv<string>(IDB_DEVICE_ID_KEY);
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{8,120}$/.test(id) ? id : null;
}

export function hydrateCachedProfileFromExternal(
  external: Partial<DeviceProfile>,
  emitEvent = true
): DeviceProfile | null {
  const existing = getCachedDeviceProfile();
  const normalized = normalizeParsedProfile({
    ...existing,
    ...external,
    uiChoice: existing?.uiChoice || external.uiChoice,
    uiLocked: Boolean(existing?.uiLocked || external.uiLocked)
  });
  if (!normalized) return null;
  writeCachedDeviceProfile(normalized);
  if (emitEvent && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sapro-device-profile-updated', { detail: normalized }));
  }
  return normalized;
}

/**
 * Returns the public display identity for header, dashboard, lecture comments, & live devices.
 * NEVER exposes private Gmail.
 */
export function getPublicDeviceProfileIdentity(): {
  name: string;
  customName: string | null;
  avatarDataUrl: string | null;
  age?: number;
  hasCustomizedProfile: boolean;
} {
  const cached = getCachedDeviceProfile();
  const realFallback = getPublicDeviceName().slice(0, 60);
  const custom = cached?.displayName?.trim() || '';
  const hasCustomized = Boolean(
    cached &&
      (cached.nicknameCustomized ||
        (custom && custom !== realFallback && !isDefaultHardwareDisplayName(custom)))
  );
  return {
    name: custom || realFallback,
    customName: hasCustomized && custom ? custom.slice(0, 60) : null,
    avatarDataUrl:
      cached?.photoDataUrl && cached.photoDataUrl.startsWith('data:image/')
        ? cached.photoDataUrl.slice(0, 250000)
        : null,
    age:
      typeof cached?.age === 'number' && Number.isInteger(cached.age) && cached.age >= 1 && cached.age <= 120
        ? cached.age
        : undefined,
    hasCustomizedProfile: hasCustomized
  };
}

/**
 * Compresses any cropped image data URL down to a crisp small square JPEG avatar (max 192px)
 * so it uploads fast and fits cleanly inside Firestore docs.
 */
export async function compressAvatarDataUrl(
  sourceDataUrl: string,
  targetSize = 192,
  quality = 0.8
): Promise<string> {
  if (typeof document === 'undefined') return sourceDataUrl.slice(0, 240000);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(sourceDataUrl.slice(0, 240000));
          return;
        }
        const s = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - s) / 2);
        const sy = Math.max(0, (img.height - s) / 2);
        ctx.drawImage(img, sx, sy, s, s, 0, 0, targetSize, targetSize);
        let out = canvas.toDataURL('image/jpeg', quality);
        if (out.length > 220000) {
          out = canvas.toDataURL('image/jpeg', 0.6);
        }
        resolve(out);
      } catch {
        resolve(sourceDataUrl.slice(0, 240000));
      }
    };
    img.onerror = () => resolve(sourceDataUrl.slice(0, 240000));
    img.src = sourceDataUrl;
  });
}

export async function fetchDeviceProfileFromCloud(overrideDeviceId?: string): Promise<DeviceProfile | null> {
  if (typeof window === 'undefined') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return getCachedDeviceProfile();
  }
  const deviceId = sanitizeDocId(overrideDeviceId || getProfileDeviceId());
  try {
    const snap = await getDoc(doc(db, 'deviceProfiles', deviceId));
    if (!snap.exists()) return getCachedDeviceProfile();
    const d = snap.data() as Partial<DeviceProfile>;
    const profile = normalizeParsedProfile({ ...d, deviceId }, deviceId);
    if (profile) {
      writeCachedDeviceProfile(profile);
    }
    return profile || getCachedDeviceProfile();
  } catch {
    return getCachedDeviceProfile();
  }
}

/**
 * Permanently locks a device's UI choice ('varom' | 'old') in Firestore `deviceProfiles/{deviceId}`.
 */
export async function lockDeviceUiPermanently(
  requestedChoice: 'varom' | 'old'
): Promise<'varom' | 'old'> {
  const safeChoice: 'varom' | 'old' = requestedChoice === 'old' ? 'old' : 'varom';
  const cached = getCachedDeviceProfile();
  if (cached?.uiLocked && (cached.uiChoice === 'old' || cached.uiChoice === 'varom')) {
    return cached.uiChoice;
  }

  const deviceId = getProfileDeviceId();
  const hardwareCluster = buildStableHardwareCluster();
  const meta = await detectDeviceMetadata().catch(() => null);
  const realDeviceName = (meta?.deviceName || getPublicDeviceName()).slice(0, 160);
  const defaultDisplayName = (cached?.displayName || meta?.publicDeviceName || getPublicDeviceName())
    .trim()
    .slice(0, 60);

  const profileRef = doc(db, 'deviceProfiles', deviceId);
  let lockedChoice: 'varom' | 'old' = safeChoice;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(profileRef);
      const now = Date.now();

      if (snap.exists()) {
        const existing = snap.data() as Partial<DeviceProfile>;
        if (existing.uiLocked && (existing.uiChoice === 'old' || existing.uiChoice === 'varom')) {
          lockedChoice = existing.uiChoice;
          const synced = normalizeParsedProfile(
            {
              ...existing,
              deviceId,
              displayName: String(existing.displayName || defaultDisplayName).slice(0, 60),
              realDeviceName: String(existing.realDeviceName || realDeviceName).slice(0, 160),
              uiChoice: lockedChoice,
              uiLocked: true,
              hardwareCluster: existing.hardwareCluster || hardwareCluster,
              createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now,
              updatedAt: typeof existing.updatedAt === 'number' ? existing.updatedAt : now
            },
            deviceId
          );
          if (synced) writeCachedDeviceProfile(synced);
          return;
        }

        const updated: Record<string, unknown> = {
          deviceId,
          displayName: String(existing.displayName || defaultDisplayName).slice(0, 60),
          realDeviceName: String(existing.realDeviceName || realDeviceName).slice(0, 160),
          uiChoice: safeChoice,
          uiLocked: true,
          hardwareCluster: existing.hardwareCluster || hardwareCluster,
          createdAt: typeof existing.createdAt === 'number' ? existing.createdAt : now,
          updatedAt: now
        };
        if (typeof existing.photoDataUrl === 'string' && existing.photoDataUrl) {
          updated.photoDataUrl = existing.photoDataUrl.slice(0, 250000);
        }
        if (typeof existing.gmail === 'string' && existing.gmail.trim()) {
          updated.gmail = existing.gmail.trim().slice(0, 254);
        }
        if (typeof existing.age === 'number' && Number.isInteger(existing.age)) {
          updated.age = existing.age;
        }
        if (typeof existing.nicknameCustomized === 'boolean') {
          updated.nicknameCustomized = existing.nicknameCustomized;
        }
        if (typeof existing.setupCompletedAt === 'number') {
          updated.setupCompletedAt = existing.setupCompletedAt;
        }
        tx.set(profileRef, updated);
        const normalized = normalizeParsedProfile(updated as Partial<DeviceProfile>, deviceId);
        if (normalized) writeCachedDeviceProfile(normalized);
        return;
      }

      const fresh: Record<string, unknown> = {
        deviceId,
        displayName: defaultDisplayName || 'Smart Device',
        realDeviceName: realDeviceName || 'Smart Device',
        uiChoice: safeChoice,
        uiLocked: true,
        hardwareCluster,
        createdAt: now,
        updatedAt: now
      };
      if (cached?.photoDataUrl) fresh.photoDataUrl = cached.photoDataUrl.slice(0, 250000);
      if (cached?.gmail) fresh.gmail = cached.gmail.slice(0, 254);
      if (cached?.age) fresh.age = cached.age;
      if (typeof cached?.nicknameCustomized === 'boolean') {
        fresh.nicknameCustomized = cached.nicknameCustomized;
      }
      if (typeof cached?.setupCompletedAt === 'number') {
        fresh.setupCompletedAt = cached.setupCompletedAt;
      }
      tx.set(profileRef, fresh);
      const normalized = normalizeParsedProfile(fresh as Partial<DeviceProfile>, deviceId);
      if (normalized) writeCachedDeviceProfile(normalized);
    });
  } catch {
    const now = Date.now();
    writeCachedDeviceProfile({
      deviceId,
      displayName: defaultDisplayName || 'Smart Device',
      realDeviceName: realDeviceName || 'Smart Device',
      photoDataUrl: cached?.photoDataUrl,
      gmail: cached?.gmail,
      age: cached?.age,
      uiChoice: safeChoice,
      uiLocked: true,
      nicknameCustomized: cached?.nicknameCustomized,
      setupCompletedAt: cached?.setupCompletedAt,
      hardwareCluster,
      createdAt: cached?.createdAt || now,
      updatedAt: now
    });
  }

  return lockedChoice;
}

/**
 * Saves custom device name, cropped DP, and Age/optional Gmail permanently across
 * Firestore, IndexedDB, localStorage, and cookies without breaking locked UI state.
 */
export async function saveDeviceProfile(input: {
  displayName: string;
  photoDataUrl?: string | null;
  gmail?: string;
  age?: number | null;
  nicknameCustomized?: boolean;
  markSetupComplete?: boolean;
}): Promise<DeviceProfile> {
  const deviceId = getProfileDeviceId();
  const hardwareCluster = buildStableHardwareCluster();
  const meta = await detectDeviceMetadata().catch(() => null);
  const realDeviceName = (meta?.deviceName || getPublicDeviceName()).slice(0, 160);
  const cleanName = (input.displayName || '').trim().slice(0, 60) || getPublicDeviceName().slice(0, 60);
  const cleanGmail = (input.gmail || '').trim().slice(0, 254);
  const cleanAge =
    typeof input.age === 'number' && Number.isInteger(input.age) && input.age >= 1 && input.age <= 120
      ? input.age
      : undefined;

  let compressedPhoto: string | undefined;
  if (input.photoDataUrl && input.photoDataUrl.startsWith('data:image/')) {
    compressedPhoto = await compressAvatarDataUrl(input.photoDataUrl, 192, 0.8);
  }

  const cached = getCachedDeviceProfile();
  const now = Date.now();
  const isCustomName =
    typeof input.nicknameCustomized === 'boolean'
      ? input.nicknameCustomized
      : !isDefaultHardwareDisplayName(cleanName);
  const completedAt =
    input.markSetupComplete || isCustomName
      ? cached?.setupCompletedAt || now
      : cached?.setupCompletedAt;

  const profileRef = doc(db, 'deviceProfiles', deviceId);

  let savedProfile: DeviceProfile = {
    deviceId,
    displayName: cleanName,
    realDeviceName,
    photoDataUrl: compressedPhoto,
    gmail: cleanGmail || undefined,
    age: cleanAge,
    uiChoice: cached?.uiChoice,
    uiLocked: Boolean(cached?.uiLocked),
    nicknameCustomized: isCustomName,
    setupCompletedAt: completedAt,
    hardwareCluster,
    createdAt: cached?.createdAt || now,
    updatedAt: now
  };

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(profileRef);
      const existing = snap.exists() ? (snap.data() as Partial<DeviceProfile>) : null;
      const locked = Boolean(existing?.uiLocked || cached?.uiLocked);
      const uiChoice =
        existing?.uiLocked && (existing.uiChoice === 'old' || existing.uiChoice === 'varom')
          ? existing.uiChoice
          : cached?.uiChoice;

      const effectiveCompletedAt =
        existing?.setupCompletedAt && existing.setupCompletedAt > 0
          ? existing.setupCompletedAt
          : completedAt;

      const payload: Record<string, unknown> = {
        deviceId,
        displayName: cleanName,
        realDeviceName,
        uiLocked: Boolean(locked && (uiChoice === 'old' || uiChoice === 'varom')),
        nicknameCustomized: isCustomName,
        hardwareCluster,
        createdAt: typeof existing?.createdAt === 'number' ? existing.createdAt : now,
        updatedAt: now
      };

      if (effectiveCompletedAt) {
        payload.setupCompletedAt = effectiveCompletedAt;
      }
      if (uiChoice === 'old' || uiChoice === 'varom') {
        payload.uiChoice = uiChoice;
      }
      if (compressedPhoto) {
        payload.photoDataUrl = compressedPhoto;
      }
      if (cleanGmail) {
        payload.gmail = cleanGmail;
      }
      if (cleanAge !== undefined) {
        payload.age = cleanAge;
      }

      tx.set(profileRef, payload);
      savedProfile = {
        deviceId,
        displayName: cleanName,
        realDeviceName,
        photoDataUrl: compressedPhoto,
        gmail: cleanGmail || undefined,
        age: cleanAge,
        uiChoice: (payload.uiChoice as DeviceProfile['uiChoice']) || undefined,
        uiLocked: Boolean(payload.uiLocked),
        nicknameCustomized: isCustomName,
        setupCompletedAt: effectiveCompletedAt,
        hardwareCluster,
        createdAt: Number(payload.createdAt),
        updatedAt: now
      };
    });
  } catch (err) {
    console.debug('Device profile cloud save notice:', err);
  }

  writeCachedDeviceProfile(savedProfile);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sapro-device-profile-updated', { detail: savedProfile }));
  }
  return savedProfile;
}
