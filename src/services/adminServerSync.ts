import type { CustomFolderRecord, StudyMaterial } from '../types';
import {
  fetchApiWithFallback,
  isStaticOnlyHostingOrigin,
  resolveLiveVoiceApiBase
} from '../utils/liveVoiceClient';

export interface ServerSiteStatePayload {
  ok?: boolean;
  unchanged?: boolean;
  revision: number;
  lightsOutConfig?: {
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
  };
  streamWorkerConfig?: {
    workerBaseUrl: string;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  adminPasswordStatus?: {
    isCustomActive: boolean;
    passwordHint: string;
    updatedAt: string;
    updatedAtMs: number;
    updatedBy: string;
  };
  saProKeyCodeConfig?: {
    requireSaProKeyCode: boolean;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  pwKeyCodeConfig?: {
    requirePwKeyCode: boolean;
    isCustomPasscodeActive?: boolean;
    passcodeHint?: string;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  userEntryRestartConfig?: {
    enabled: boolean;
    restartEpoch: number;
    triggeredAt: number;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  customFolders?: CustomFolderRecord[];
  folderDpOverrides?: Record<string, string>;
  customFoldersUpdatedAtMs?: number;
  overlayMaterials?: StudyMaterial[];
  deletedIds?: string[];
  lectureAlerts?: Array<{
    id: string;
    materialId: string;
    title: string;
    subjectId: string;
    thumbnailUrl?: string;
    timestamp: number;
  }>;
}

const ADMIN_TOKEN_SESSION_KEY = 'sapro_admin_bearer_token_v1';
const ADMIN_TOKEN_EXP_SESSION_KEY = 'sapro_admin_bearer_exp_v1';

// Keep admin session token in JS memory + tab sessionStorage so HMR or brief reloads do not drop server sync
let inMemoryAdminToken: string | null = null;
let inMemoryTokenExpiresAtMs = 0;

export function getAdminBearerToken(): string | null {
  if (!inMemoryAdminToken && typeof window !== 'undefined') {
    try {
      const storedToken = sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY);
      const storedExp = Number(sessionStorage.getItem(ADMIN_TOKEN_EXP_SESSION_KEY) || '0');
      if (storedToken) {
        inMemoryAdminToken = storedToken;
        inMemoryTokenExpiresAtMs = Number.isFinite(storedExp) ? storedExp : 0;
      }
    } catch {}
  }
  if (!inMemoryAdminToken) return null;
  if (inMemoryTokenExpiresAtMs > 0 && Date.now() >= inMemoryTokenExpiresAtMs) {
    clearAdminBearerToken();
    return null;
  }
  return inMemoryAdminToken;
}

export function clearAdminBearerToken(): void {
  inMemoryAdminToken = null;
  inMemoryTokenExpiresAtMs = 0;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(ADMIN_TOKEN_SESSION_KEY);
      sessionStorage.removeItem(ADMIN_TOKEN_EXP_SESSION_KEY);
    } catch {}
  }
}

export async function unlockAdminSessionOnServer(
  pin: string,
  options?: { storeAdminToken?: boolean }
): Promise<{
  reachedServer: boolean;
  ok: boolean;
  message?: string;
}> {
  const storeAdminToken = options?.storeAdminToken !== false;
  if (typeof window === 'undefined' || isStaticOnlyHostingOrigin()) {
    return { reachedServer: false, ok: false };
  }

  try {
    const resp = await fetchApiWithFallback(
      '/api/admin/unlock',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin })
      },
      { perOriginTimeoutMs: 5000 }
    );

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('application/json')) {
      return { reachedServer: false, ok: false };
    }

    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      token?: string;
      expiresAtMs?: number;
      message?: string;
    };

    if (resp.ok && data.ok && typeof data.token === 'string' && data.token) {
      if (storeAdminToken) {
        inMemoryAdminToken = data.token;
        inMemoryTokenExpiresAtMs =
          typeof data.expiresAtMs === 'number'
            ? data.expiresAtMs
            : Date.now() + 23 * 60 * 60 * 1000;
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, data.token);
            sessionStorage.setItem(ADMIN_TOKEN_EXP_SESSION_KEY, String(inMemoryTokenExpiresAtMs));
          } catch {}
        }
      }
      return { reachedServer: true, ok: true };
    }

    return {
      reachedServer: true,
      ok: false,
      message: data.message || 'Invalid verification code.'
    };
  } catch {
    return { reachedServer: false, ok: false };
  }
}

export async function syncAdminSiteStateRequest<T = Record<string, unknown>>(
  path: string,
  body: unknown
): Promise<{ ok: boolean; syncedServer: boolean; data?: T }> {
  if (typeof window === 'undefined' || isStaticOnlyHostingOrigin()) {
    return { ok: false, syncedServer: false };
  }

  const token = getAdminBearerToken();
  if (!token) {
    return { ok: false, syncedServer: false };
  }

  try {
    const resp = await fetchApiWithFallback(
      path,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body)
      },
      { perOriginTimeoutMs: 7000 }
    );

    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (resp.status === 401) {
      clearAdminBearerToken();
      return { ok: false, syncedServer: false };
    }
    if (!resp.ok || !ct.includes('application/json')) {
      return { ok: false, syncedServer: false };
    }

    const data = (await resp.json().catch(() => ({}))) as T;
    return { ok: true, syncedServer: true, data };
  } catch {
    return { ok: false, syncedServer: false };
  }
}

export async function uploadDeviceFileToServer(params: {
  fileId: string;
  fileName: string;
  mimeType: string;
  fileType: 'video' | 'photo' | 'pdf';
  dataBase64: string;
}): Promise<{ ok: boolean; cloudUrl?: string }> {
  const res = await syncAdminSiteStateRequest<{ ok?: boolean; cloudUrl?: string }>(
    '/api/site-state/files',
    params
  );
  if (res.ok && res.data?.cloudUrl) {
    return { ok: true, cloudUrl: res.data.cloudUrl };
  }
  return { ok: false };
}

export async function fetchServerSiteState(
  sinceRevision?: number
): Promise<ServerSiteStatePayload | null> {
  if (typeof window === 'undefined' || isStaticOnlyHostingOrigin()) {
    return null;
  }

  const qs =
    typeof sinceRevision === 'number' && sinceRevision > 0 ? `?since=${sinceRevision}` : '';
  try {
    const resp = await fetchApiWithFallback(
      `/api/site-state${qs}`,
      { method: 'GET', cache: 'no-store' },
      { perOriginTimeoutMs: 5000 }
    );
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !ct.includes('application/json')) return null;
    const payload = (await resp.json().catch(() => null)) as ServerSiteStatePayload | null;
    return payload && payload.ok ? payload : null;
  } catch {
    return null;
  }
}

export function subscribeServerSiteState(
  onUpdate: (state: ServerSiteStatePayload) => void
): () => void {
  if (typeof window === 'undefined' || isStaticOnlyHostingOrigin()) {
    return () => {};
  }

  let active = true;
  let lastRevision = 0;
  let sse: EventSource | null = null;
  let sseConnected = false;
  let backoffUntilMs = 0;
  let consecutiveFailures = 0;
  let lastFocusPollMs = 0;
  let sseReconnectTimer: number | null = null;
  let sseErrorCount = 0;

  const handlePayload = (payload: ServerSiteStatePayload | null) => {
    if (!active) return;
    if (!payload || !payload.ok) {
      consecutiveFailures = Math.min(consecutiveFailures + 1, 6);
      backoffUntilMs = Date.now() + Math.min(300_000, 15_000 * Math.pow(2, consecutiveFailures - 1));
      return;
    }
    consecutiveFailures = 0;
    backoffUntilMs = 0;
    if (payload.unchanged) return;
    if (typeof payload.revision === 'number' && payload.revision > lastRevision) {
      lastRevision = payload.revision;
      onUpdate(payload);
    } else if (lastRevision === 0) {
      lastRevision = payload.revision || 1;
      onUpdate(payload);
    }
  };

  void fetchServerSiteState().then(handlePayload);

  const scheduleSseReconnect = () => {
    if (!active || sseReconnectTimer !== null) return;
    const delayMs = Math.min(30_000, 3_000 * Math.pow(2, Math.min(sseErrorCount, 3)));
    sseReconnectTimer = window.setTimeout(() => {
      sseReconnectTimer = null;
      if (active) connectSse();
    }, delayMs);
  };

  const connectSse = () => {
    if (!active) return;
    if (sse) {
      try {
        sse.close();
      } catch {}
      sse = null;
    }
    try {
      const base = resolveLiveVoiceApiBase();
      const source = new EventSource(`${base}/api/site-state/events`);
      sse = source;
      source.addEventListener('site-state', (ev) => {
        if (!active) return;
        sseConnected = true;
        sseErrorCount = 0;
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as ServerSiteStatePayload;
          handlePayload(parsed);
        } catch {}
      });
      source.onerror = () => {
        sseConnected = false;
        sseErrorCount += 1;
        if (sseErrorCount >= 2 && sse === source) {
          try {
            source.close();
          } catch {}
          sse = null;
          scheduleSseReconnect();
        }
      };
    } catch {
      sse = null;
      sseErrorCount += 1;
      scheduleSseReconnect();
    }
  };

  connectSse();

  const pollIfNeeded = () => {
    if (!active || document.visibilityState === 'hidden') return;
    if (Date.now() < backoffUntilMs) return;
    if (sseConnected && sse?.readyState === EventSource.OPEN) return;
    void fetchServerSiteState(lastRevision).then(handlePayload);
  };

  const pollTimer = window.setInterval(pollIfNeeded, 15_000);
  const onFocusOrVisible = () => {
    if (document.visibilityState === 'hidden') return;
    if (!sse || sse.readyState === EventSource.CLOSED) {
      connectSse();
    }
    if (Date.now() < backoffUntilMs) return;
    if (Date.now() - lastFocusPollMs < 8_000) return;
    lastFocusPollMs = Date.now();
    void fetchServerSiteState(lastRevision).then(handlePayload);
  };

  window.addEventListener('focus', onFocusOrVisible);
  document.addEventListener('visibilitychange', onFocusOrVisible);

  return () => {
    active = false;
    window.clearInterval(pollTimer);
    if (sseReconnectTimer !== null) {
      window.clearTimeout(sseReconnectTimer);
      sseReconnectTimer = null;
    }
    window.removeEventListener('focus', onFocusOrVisible);
    document.removeEventListener('visibilitychange', onFocusOrVisible);
    if (sse) {
      try {
        sse.close();
      } catch {}
    }
  };
}
