import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { syncAdminSiteStateRequest } from './adminServerSync';
import {
  hashAdminPassword,
  verifyAdminPortalPassword
} from './adminPasswordService';
import { fetchApiWithFallback, isStaticOnlyHostingOrigin } from '../utils/liveVoiceClient';

export interface PwKeyCodeConfig {
  requirePwKeyCode: boolean;
  isCustomPasscodeActive?: boolean;
  passcodeHash?: string;
  passcodeHint?: string;
  updatedAt: string;
  updatedBy: string;
  updatedAtMs: number;
}

export const PW_KEYCODE_STORAGE_KEY = 'pw_keycode_requirement_v1';
const PW_KEYCODE_DOC_ID = 'pwKeyCodeConfig';

const DEFAULT_CONFIG: PwKeyCodeConfig = {
  requirePwKeyCode: false,
  isCustomPasscodeActive: false,
  passcodeHash: '',
  passcodeHint: '',
  updatedAt: '',
  updatedBy: 'Default',
  updatedAtMs: 0
};

function sanitizeConfig(raw: unknown): PwKeyCodeConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.requirePwKeyCode !== 'boolean') return null;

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
  const passcodeHash =
    typeof obj.passcodeHash === 'string' && /^[0-9a-f]{64}$/i.test(obj.passcodeHash.trim())
      ? obj.passcodeHash.trim().toLowerCase()
      : '';
  const isCustomPasscodeActive = Boolean(obj.isCustomPasscodeActive);
  const passcodeHint =
    isCustomPasscodeActive && typeof obj.passcodeHint === 'string'
      ? obj.passcodeHint.trim().slice(0, 80)
      : '';

  return {
    requirePwKeyCode: obj.requirePwKeyCode,
    isCustomPasscodeActive,
    passcodeHash,
    passcodeHint,
    updatedAt,
    updatedBy,
    updatedAtMs
  };
}

let inMemoryConfig: PwKeyCodeConfig | null = null;

export function getCachedPwKeyCodeConfig(): PwKeyCodeConfig {
  if (inMemoryConfig) return inMemoryConfig;
  try {
    const raw = localStorage.getItem(PW_KEYCODE_STORAGE_KEY);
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

export function cachePwKeyCodeConfigLocally(config: PwKeyCodeConfig): void {
  inMemoryConfig = config;
  try {
    localStorage.setItem(PW_KEYCODE_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota issues
  }
}

export function subscribeToPwKeyCodeConfig(
  onUpdate: (config: PwKeyCodeConfig) => void
): () => void {
  const ref = doc(db, 'liveMaterialsConfig', PW_KEYCODE_DOC_ID);

  const unsubSnapshot = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const parsed = sanitizeConfig(snap.data());
      if (parsed) {
        cachePwKeyCodeConfigLocally(parsed);
        onUpdate(parsed);
      }
    },
    () => {
      // Keep local & server-synced config quietly
    }
  );

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== PW_KEYCODE_STORAGE_KEY || !e.newValue) return;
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

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  return () => {
    unsubSnapshot();
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

export async function savePwKeyCodeRequirement(
  requirePwKeyCode: boolean,
  updatedBy: string = 'Admin'
): Promise<{
  ok: boolean;
  syncedCloud: boolean;
  requiresAdminGoogleAuth?: boolean;
  config: PwKeyCodeConfig;
  error?: string;
}> {
  const existing = getCachedPwKeyCodeConfig();
  const nowMs = Date.now();
  const cleanUpdater = (updatedBy || 'Admin').trim().slice(0, 120) || 'Admin';
  const payload: PwKeyCodeConfig = {
    requirePwKeyCode: Boolean(requirePwKeyCode),
    isCustomPasscodeActive: Boolean(existing.isCustomPasscodeActive),
    passcodeHash: existing.passcodeHash || '',
    passcodeHint: existing.passcodeHint || '',
    updatedAt: new Date(nowMs).toISOString(),
    updatedBy: cleanUpdater,
    updatedAtMs: nowMs
  };

  cachePwKeyCodeConfigLocally(payload);

  const serverPromise = syncAdminSiteStateRequest('/api/site-state/config', {
    requirePwKeyCode: payload.requirePwKeyCode,
    updatedBy: cleanUpdater
  }).catch(() => ({ ok: false, syncedServer: false }));

  let firestoreSynced = false;
  let firestoreError: string | undefined;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const ref = doc(db, 'liveMaterialsConfig', PW_KEYCODE_DOC_ID);
    await Promise.race([
      setDoc(ref, payload),
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Cloud sync timeout')), 5000);
      })
    ]);
    firestoreSynced = true;
  } catch (err: any) {
    firestoreSynced = false;
    firestoreError = err?.message || undefined;
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
  }

  const serverRes = await serverPromise;
  const ok = serverRes.ok || firestoreSynced;

  return {
    ok,
    syncedCloud: Boolean(serverRes.syncedServer || firestoreSynced),
    config: payload,
    error: ok ? undefined : firestoreError || 'Could not sync PW passcode setting.'
  };
}

export async function saveCustomPwPasscode(
  newPasscode: string,
  updatedBy: string = 'Admin',
  passcodeHint = ''
): Promise<PwKeyCodeConfig> {
  const clean = newPasscode.trim();
  if (clean.length < 4 || clean.length > 64) {
    throw new Error('Custom PW passcode must be between 4 and 64 characters.');
  }

  const existing = getCachedPwKeyCodeConfig();
  const passcodeHash = await hashAdminPassword(clean);
  const nowMs = Date.now();
  const cleanUpdater = (updatedBy || 'Admin').trim().slice(0, 120) || 'Admin';
  const nextConfig: PwKeyCodeConfig = {
    requirePwKeyCode: Boolean(existing.requirePwKeyCode),
    isCustomPasscodeActive: true,
    passcodeHash,
    passcodeHint: passcodeHint.trim().slice(0, 80),
    updatedAt: new Date(nowMs).toISOString(),
    updatedBy: cleanUpdater,
    updatedAtMs: nowMs
  };

  cachePwKeyCodeConfigLocally(nextConfig);

  const serverRes = await syncAdminSiteStateRequest('/api/site-state/pw-passcode', {
    isCustomPasscodeActive: true,
    passcodeHash,
    passcodeHint: nextConfig.passcodeHint,
    updatedBy: cleanUpdater
  });

  let firestoreOk = false;
  try {
    await setDoc(doc(db, 'liveMaterialsConfig', PW_KEYCODE_DOC_ID), nextConfig);
    firestoreOk = true;
  } catch {
    firestoreOk = false;
  }

  if (!serverRes.ok && !firestoreOk) {
    const serverMsg =
      serverRes.data && typeof serverRes.data.message === 'string'
        ? serverRes.data.message
        : undefined;
    throw new Error(serverMsg || 'Could not save PW passcode. Please re-enter Admin Portal.');
  }

  return nextConfig;
}

export async function resetPwPasscodeToDefault(
  updatedBy: string = 'Admin'
): Promise<PwKeyCodeConfig> {
  const existing = getCachedPwKeyCodeConfig();
  const nowMs = Date.now();
  const cleanUpdater = (updatedBy || 'Admin').trim().slice(0, 120) || 'Admin';
  const nextConfig: PwKeyCodeConfig = {
    requirePwKeyCode: Boolean(existing.requirePwKeyCode),
    isCustomPasscodeActive: false,
    passcodeHash: '',
    passcodeHint: '',
    updatedAt: new Date(nowMs).toISOString(),
    updatedBy: cleanUpdater,
    updatedAtMs: nowMs
  };

  cachePwKeyCodeConfigLocally(nextConfig);

  const serverRes = await syncAdminSiteStateRequest('/api/site-state/pw-passcode', {
    isCustomPasscodeActive: false,
    passcodeHash: '',
    passcodeHint: '',
    updatedBy: cleanUpdater
  });

  try {
    await setDoc(doc(db, 'liveMaterialsConfig', PW_KEYCODE_DOC_ID), nextConfig);
  } catch {
    if (!serverRes.ok) {
      const serverMsg =
        serverRes.data && typeof serverRes.data.message === 'string'
          ? serverRes.data.message
          : undefined;
      throw new Error(serverMsg || 'Could not reset PW passcode.');
    }
  }

  return nextConfig;
}

export async function verifyPwPasscode(
  inputPasscode: string
): Promise<{ success: boolean; message?: string }> {
  const trimmed = inputPasscode.trim();
  if (!trimmed) {
    return { success: false, message: 'Please enter the Physics Wallah passcode.' };
  }

  if (!isStaticOnlyHostingOrigin()) {
    try {
      const resp = await fetchApiWithFallback('/api/pw/verify-passcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: trimmed })
      });
      if (resp.status !== 404 && resp.status !== 405 && resp.status !== 502 && resp.status !== 503) {
        const data = (await resp.json().catch(() => null)) as {
          ok?: boolean;
          message?: string;
        } | null;
        if (resp.ok && data?.ok) {
          return { success: true };
        }
        return {
          success: false,
          message: data?.message || 'Invalid Physics Wallah passcode.'
        };
      }
    } catch {
      // Fall back to cached / Firestore verification
    }
  }

  let cfg = getCachedPwKeyCodeConfig();
  try {
    const snap = await getDoc(doc(db, 'liveMaterialsConfig', PW_KEYCODE_DOC_ID));
    if (snap.exists()) {
      const remote = sanitizeConfig(snap.data());
      if (remote) {
        cfg = remote;
        cachePwKeyCodeConfigLocally(remote);
      }
    }
  } catch {
    // Keep cached config
  }

  if (cfg.isCustomPasscodeActive && cfg.passcodeHash) {
    const candidateHash = await hashAdminPassword(trimmed);
    if (candidateHash === cfg.passcodeHash) {
      return { success: true };
    }
    const hintSuffix = cfg.passcodeHint ? ` (Hint: ${cfg.passcodeHint})` : '';
    return {
      success: false,
      message: `Invalid Physics Wallah passcode.${hintSuffix}`
    };
  }

  return verifyAdminPortalPassword(trimmed, { storeAdminToken: false });
}
