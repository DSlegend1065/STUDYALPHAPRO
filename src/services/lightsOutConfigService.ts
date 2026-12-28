import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { syncAdminSiteStateRequest } from './adminServerSync';

export interface LightsOutConfig {
  enabled: boolean;
  updatedAt: string;
  updatedBy: string;
  updatedAtMs: number;
  countdownEndsAtMs?: number;
  countdownDurationSec?: number;
  maintenanceTitle?: string;
  maintenanceMessage?: string;
  supportEmail?: string;
  autoOpenOnZero?: boolean;
}

export interface SaveLightsOutOptions {
  countdownEndsAtMs?: number;
  countdownDurationSec?: number;
  maintenanceTitle?: string;
  maintenanceMessage?: string;
  supportEmail?: string;
  autoOpenOnZero?: boolean;
}

export const DEFAULT_MAINTENANCE_TITLE = "We'll Be Right Back!";
export const DEFAULT_MAINTENANCE_MESSAGE =
  'The website is currently under maintenance. Please check back again until the countdown gets to zero.';
export const DEFAULT_SUPPORT_EMAIL = 'support@studyalphapro.in';

export const LIGHTS_OUT_STORAGE_KEY = 'sapro_lights_out_config_v1';
const LIGHTS_OUT_DOC_ID = 'lightsOutConfig';
const LIGHTS_OUT_EVENT = 'sapro-lights-out-updated';

const DEFAULT_CONFIG: LightsOutConfig = {
  enabled: false,
  updatedAt: '',
  updatedBy: 'Default',
  updatedAtMs: 0,
  countdownEndsAtMs: 0,
  countdownDurationSec: 3600,
  maintenanceTitle: DEFAULT_MAINTENANCE_TITLE,
  maintenanceMessage: DEFAULT_MAINTENANCE_MESSAGE,
  supportEmail: DEFAULT_SUPPORT_EMAIL,
  autoOpenOnZero: false
};

export function isLightsOutCurrentlyBlocking(
  config: LightsOutConfig,
  nowMs: number = Date.now()
): boolean {
  if (!config.enabled) return false;
  if (
    config.autoOpenOnZero &&
    typeof config.countdownEndsAtMs === 'number' &&
    config.countdownEndsAtMs > 0 &&
    nowMs >= config.countdownEndsAtMs
  ) {
    return false;
  }
  return true;
}

function sanitizeConfig(raw: unknown): LightsOutConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.enabled !== 'boolean') return null;

  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim().length <= 64
      ? obj.updatedAt.trim()
      : '';
  const updatedBy =
    typeof obj.updatedBy === 'string' && obj.updatedBy.trim().length > 0
      ? obj.updatedBy.trim().slice(0, 120)
      : 'Admin';
  const updatedAtMs =
    typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs) && obj.updatedAtMs >= 0
      ? obj.updatedAtMs
      : 0;
  const countdownEndsAtMs =
    typeof obj.countdownEndsAtMs === 'number' &&
    Number.isFinite(obj.countdownEndsAtMs) &&
    obj.countdownEndsAtMs >= 0
      ? Math.floor(obj.countdownEndsAtMs)
      : 0;
  const countdownDurationSec =
    typeof obj.countdownDurationSec === 'number' &&
    Number.isFinite(obj.countdownDurationSec) &&
    obj.countdownDurationSec >= 0
      ? Math.min(31536000, Math.floor(obj.countdownDurationSec))
      : DEFAULT_CONFIG.countdownDurationSec;
  const maintenanceTitle =
    typeof obj.maintenanceTitle === 'string' && obj.maintenanceTitle.trim().length > 0
      ? obj.maintenanceTitle.trim().slice(0, 140)
      : DEFAULT_MAINTENANCE_TITLE;
  const maintenanceMessage =
    typeof obj.maintenanceMessage === 'string' && obj.maintenanceMessage.trim().length > 0
      ? obj.maintenanceMessage.trim().slice(0, 600)
      : DEFAULT_MAINTENANCE_MESSAGE;
  const supportEmail =
    typeof obj.supportEmail === 'string' && obj.supportEmail.trim().length > 0
      ? obj.supportEmail.trim().slice(0, 180)
      : DEFAULT_SUPPORT_EMAIL;
  const autoOpenOnZero = Boolean(obj.autoOpenOnZero);

  return {
    enabled: obj.enabled,
    updatedAt,
    updatedBy,
    updatedAtMs,
    countdownEndsAtMs,
    countdownDurationSec,
    maintenanceTitle,
    maintenanceMessage,
    supportEmail,
    autoOpenOnZero
  };
}

let inMemoryConfig: LightsOutConfig | null = null;

/**
 * Synchronous read of the last synced Lights Out website shutdown state.
 * Defaults to `false` (website live) until an admin switches Lights Out ON.
 */
export function getCachedLightsOutConfig(): LightsOutConfig {
  if (inMemoryConfig) return inMemoryConfig;
  try {
    const raw = localStorage.getItem(LIGHTS_OUT_STORAGE_KEY);
    if (raw) {
      const parsed = sanitizeConfig(JSON.parse(raw));
      if (parsed) {
        inMemoryConfig = parsed;
        return parsed;
      }
    }
  } catch {
    // Ignore storage read issues
  }
  return DEFAULT_CONFIG;
}

export function cacheLightsOutConfigLocally(config: LightsOutConfig): void {
  inMemoryConfig = config;
  try {
    localStorage.setItem(LIGHTS_OUT_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues
  }
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(LIGHTS_OUT_EVENT, { detail: config }));
    } catch {}
  }
}

/**
 * Real-time Firestore + cross-tab listener on `liveMaterialsConfig/lightsOutConfig`
 * so toggling Lights Out in the Admin Portal shuts down or restores all user sessions live.
 */
export function subscribeToLightsOutConfig(
  onUpdate: (config: LightsOutConfig) => void
): () => void {
  const ref = doc(db, 'liveMaterialsConfig', LIGHTS_OUT_DOC_ID);

  const unsubSnapshot = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        return;
      }
      const parsed = sanitizeConfig(snap.data());
      if (!parsed) return;
      const current = getCachedLightsOutConfig();
      if (current.updatedAtMs > 0 && parsed.updatedAtMs > 0 && parsed.updatedAtMs < current.updatedAtMs) {
        return;
      }
      inMemoryConfig = parsed;
      try {
        localStorage.setItem(LIGHTS_OUT_STORAGE_KEY, JSON.stringify(parsed));
      } catch {}
      onUpdate(parsed);
    },
    () => {
      // Preserve local & server-synced state without raising errors
    }
  );

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== LIGHTS_OUT_STORAGE_KEY || !e.newValue) return;
    try {
      const parsed = sanitizeConfig(JSON.parse(e.newValue));
      if (parsed) {
        inMemoryConfig = parsed;
        onUpdate(parsed);
      }
    } catch {
      // Ignore malformed cross-tab value
    }
  };

  const handleCustomEvent = (e: Event) => {
    const detail = (e as CustomEvent<LightsOutConfig>).detail;
    const parsed = sanitizeConfig(detail);
    if (parsed) {
      inMemoryConfig = parsed;
      onUpdate(parsed);
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
    window.addEventListener(LIGHTS_OUT_EVENT, handleCustomEvent);
  }

  return () => {
    unsubSnapshot();
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(LIGHTS_OUT_EVENT, handleCustomEvent);
    }
  };
}

/**
 * Persists the live Lights Out maintenance shutdown state + custom countdown timer
 * to the Cloud Server (Admin Bearer auth) and Firestore, plus localStorage fallback.
 */
export async function saveLightsOutState(
  enabled: boolean,
  updatedBy: string = 'Admin',
  options?: SaveLightsOutOptions
): Promise<{
  ok: boolean;
  syncedCloud: boolean;
  requiresAdminGoogleAuth?: boolean;
  config: LightsOutConfig;
  error?: string;
}> {
  const prev = getCachedLightsOutConfig();
  const nowMs = Date.now();
  const cleanUpdater = (updatedBy || 'Admin').trim().slice(0, 120) || 'Admin';

  const durationSec =
    typeof options?.countdownDurationSec === 'number' &&
    Number.isFinite(options.countdownDurationSec) &&
    options.countdownDurationSec >= 0
      ? Math.min(31536000, Math.floor(options.countdownDurationSec))
      : prev.countdownDurationSec ?? 3600;

  let endsAtMs = 0;
  if (enabled) {
    if (
      typeof options?.countdownEndsAtMs === 'number' &&
      Number.isFinite(options.countdownEndsAtMs) &&
      options.countdownEndsAtMs >= 0
    ) {
      endsAtMs = Math.floor(options.countdownEndsAtMs);
    } else if (durationSec > 0) {
      endsAtMs = nowMs + durationSec * 1000;
    }
  }

  const maintenanceTitle =
    (options?.maintenanceTitle ?? prev.maintenanceTitle ?? DEFAULT_MAINTENANCE_TITLE)
      .trim()
      .slice(0, 140) || DEFAULT_MAINTENANCE_TITLE;
  const maintenanceMessage =
    (options?.maintenanceMessage ?? prev.maintenanceMessage ?? DEFAULT_MAINTENANCE_MESSAGE)
      .trim()
      .slice(0, 600) || DEFAULT_MAINTENANCE_MESSAGE;
  const supportEmail =
    (options?.supportEmail ?? prev.supportEmail ?? DEFAULT_SUPPORT_EMAIL)
      .trim()
      .slice(0, 180) || DEFAULT_SUPPORT_EMAIL;
  const autoOpenOnZero =
    typeof options?.autoOpenOnZero === 'boolean'
      ? options.autoOpenOnZero
      : Boolean(prev.autoOpenOnZero);

  const payload: LightsOutConfig = {
    enabled: Boolean(enabled),
    updatedAt: new Date(nowMs).toISOString(),
    updatedBy: cleanUpdater,
    updatedAtMs: nowMs,
    countdownEndsAtMs: endsAtMs,
    countdownDurationSec: durationSec,
    maintenanceTitle,
    maintenanceMessage,
    supportEmail,
    autoOpenOnZero
  };

  cacheLightsOutConfigLocally(payload);

  void syncAdminSiteStateRequest('/api/site-state/lights-out', payload).catch(() => {});

  let firestoreSynced = false;
  let firestoreError: string | undefined;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const ref = doc(db, 'liveMaterialsConfig', LIGHTS_OUT_DOC_ID);
    await Promise.race([
      setDoc(ref, payload),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Cloud sync timeout')), 8000);
      })
    ]);
    firestoreSynced = true;
  } catch (err: any) {
    firestoreSynced = false;
    firestoreError = err?.message || 'Cloud sync failed. Check internet connection.';
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }

  return {
    ok: firestoreSynced,
    syncedCloud: firestoreSynced,
    config: payload,
    error: firestoreError
  };
}
