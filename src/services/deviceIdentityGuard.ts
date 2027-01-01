import {
  adoptCanonicalDeviceId,
  buildStableHardwareCluster,
  getOrCreateRecognizedDeviceId
} from './authAndDeviceService';
import {
  DeviceProfile,
  fetchDeviceProfileFromCloud,
  getCachedDeviceProfile,
  hasLocalProfileSetupDoneFlag,
  hydrateCachedProfileFromExternal,
  isProfileSetupComplete,
  markProfileSetupDoneLocally,
  readIndexedDbCanonicalDeviceId,
  readIndexedDbDeviceProfile,
  saveDeviceProfile
} from './deviceProfileService';
import { DeviceProxyStatus, upsertLiveDeviceHeartbeat } from './liveDeviceService';
import { detectDeviceMetadata, getPublicDeviceName } from '../utils/deviceKeyVerification';

export interface IdentityGuardEvaluation {
  canonicalDeviceId: string;
  hardwareCluster: string;
  shouldPrompt: boolean;
  proxyStatus: DeviceProxyStatus;
  proxyBlocked: boolean;
  proxyReasons: string[];
  profile: DeviceProfile | null;
}

let sessionEvaluationPromise: Promise<IdentityGuardEvaluation> | null = null;
let lastEvaluationResult: IdentityGuardEvaluation | null = null;
let onboardingPromptDismissedForDevice = false;

export async function collectAntiProxyTelemetry(): Promise<Record<string, unknown>> {
  if (typeof window === 'undefined') return {};
  const nav = window.navigator as Navigator & {
    userAgentData?: {
      platform?: string;
      getHighEntropyValues?: (hints: string[]) => Promise<{ platform?: string }>;
    };
  };
  let uaDataPlatform = nav.userAgentData?.platform || '';
  if (!uaDataPlatform && nav.userAgentData?.getHighEntropyValues) {
    try {
      const hints = await nav.userAgentData.getHighEntropyValues(['platform']);
      uaDataPlatform = hints?.platform || '';
    } catch {}
  }

  return {
    webdriver: Boolean((nav as Navigator & { webdriver?: boolean }).webdriver),
    userAgent: nav.userAgent || '',
    platform: nav.platform || '',
    uaDataPlatform,
    screenWidth: window.screen?.width || 0,
    screenHeight: window.screen?.height || 0,
    pluginsLength: nav.plugins ? nav.plugins.length : 0,
    languagesCount: Array.isArray(nav.languages) ? nav.languages.length : 1,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  };
}

/**
 * Multi-layer AI/Device Identity & Anti-Proxy Guard:
 * 1. Recovers canonical Device ID from cookie, localStorage, IndexedDB, & server cluster registry
 *    so the same physical device ALWAYS keeps a single ID & name across visits.
 * 2. Verifies proxy/VPN/spoofing telemetry on the backend.
 * 3. Guarantees the onboarding profile popup NEVER fires more than once per device.
 */
export async function evaluateDeviceIdentityAndProxy(
  forceRefresh = false
): Promise<IdentityGuardEvaluation> {
  if (!forceRefresh && lastEvaluationResult && !lastEvaluationResult.proxyBlocked) {
    return lastEvaluationResult;
  }
  if (!forceRefresh && sessionEvaluationPromise) {
    return sessionEvaluationPromise;
  }

  const run = async (): Promise<IdentityGuardEvaluation> => {
    const hardwareCluster = buildStableHardwareCluster();

    // Recover canonical device ID from IndexedDB if localStorage was wiped
    const idbCanonicalId = await readIndexedDbCanonicalDeviceId().catch(() => null);
    if (idbCanonicalId) {
      adoptCanonicalDeviceId(idbCanonicalId);
    }
    let canonicalDeviceId = getOrCreateRecognizedDeviceId();

    // Hydrate from IndexedDB profile if localStorage cache is empty
    let localProfile = getCachedDeviceProfile();
    if (!localProfile) {
      const idbProfile = await readIndexedDbDeviceProfile().catch(() => null);
      if (idbProfile) {
        localProfile = hydrateCachedProfileFromExternal(idbProfile, false) || idbProfile;
      }
    }

    let proxyStatus: DeviceProxyStatus = 'verified';
    let proxyBlocked = false;
    let proxyReasons: string[] = [];
    let serverAlreadyRegistered = false;
    let serverProfile: DeviceProfile | null = null;

    // Step A: Run backend anti-proxy verification & hardware-cluster identity lookup
    try {
      const telemetry = await collectAntiProxyTelemetry();
      const resp = await fetch('/api/device/identity-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestedDeviceId: canonicalDeviceId,
          hardwareCluster,
          telemetry
        })
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          canonicalDeviceId?: string;
          alreadyRegistered?: boolean;
          profile?: Partial<DeviceProfile> | null;
          proxyStatus?: DeviceProxyStatus;
          proxyBlocked?: boolean;
          proxyReasons?: string[];
        };

        if (data.canonicalDeviceId && /^[a-zA-Z0-9_-]{8,120}$/.test(data.canonicalDeviceId)) {
          canonicalDeviceId = adoptCanonicalDeviceId(data.canonicalDeviceId);
        }
        if (data.proxyStatus) proxyStatus = data.proxyStatus;
        proxyBlocked = Boolean(data.proxyBlocked);
        if (Array.isArray(data.proxyReasons)) {
          proxyReasons = data.proxyReasons.filter((r): r is string => typeof r === 'string');
        }
        serverAlreadyRegistered = Boolean(data.alreadyRegistered);
        if (data.profile && data.profile.displayName) {
          serverProfile =
            hydrateCachedProfileFromExternal(
              {
                ...data.profile,
                deviceId: canonicalDeviceId,
                hardwareCluster
              },
              true
            ) || null;
        }
      }
    } catch {
      // Offline or transient backend error — stay resilient without blocking valid learners
    }

    // Step B: Cross-check Firestore deviceProfiles/{canonicalDeviceId}
    let cloudProfile: DeviceProfile | null = null;
    if (!proxyBlocked) {
      cloudProfile = await fetchDeviceProfileFromCloud(canonicalDeviceId).catch(() => null);
    }

    const bestProfile = cloudProfile || serverProfile || localProfile;
    const isCompleteByProfile = isProfileSetupComplete(bestProfile);
    const isCompleteByFlag = hasLocalProfileSetupDoneFlag() && Boolean(bestProfile?.displayName);

    const alreadyCompleted =
      onboardingPromptDismissedForDevice ||
      serverAlreadyRegistered ||
      isCompleteByProfile ||
      isCompleteByFlag;

    if (alreadyCompleted && bestProfile) {
      markProfileSetupDoneLocally();
      onboardingPromptDismissedForDevice = true;
    }

    const result: IdentityGuardEvaluation = {
      canonicalDeviceId,
      hardwareCluster,
      shouldPrompt: !proxyBlocked && !alreadyCompleted,
      proxyStatus,
      proxyBlocked,
      proxyReasons,
      profile: bestProfile
    };

    lastEvaluationResult = result;
    return result;
  };

  sessionEvaluationPromise = run().finally(() => {
    sessionEvaluationPromise = null;
  });

  return sessionEvaluationPromise;
}

export async function registerCompletedOnboardingProfile(input: {
  displayName: string;
  age: number;
  photoDataUrl: string;
}): Promise<{
  ok: boolean;
  proxyBlocked?: boolean;
  error?: string;
  profile?: DeviceProfile;
}> {
  const hardwareCluster = buildStableHardwareCluster();
  const deviceId = getOrCreateRecognizedDeviceId();
  const meta = await detectDeviceMetadata().catch(() => null);
  const realDeviceName = (meta?.deviceName || getPublicDeviceName()).slice(0, 160);

  // Save locally & to Firestore first
  const saved = await saveDeviceProfile({
    displayName: input.displayName.trim(),
    age: input.age,
    photoDataUrl: input.photoDataUrl,
    nicknameCustomized: true,
    markSetupComplete: true
  });

  try {
    const telemetry = await collectAntiProxyTelemetry();
    const resp = await fetch('/api/device/identity-register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestedDeviceId: saved.deviceId || deviceId,
        hardwareCluster,
        displayName: saved.displayName,
        realDeviceName,
        age: saved.age,
        photoDataUrl: saved.photoDataUrl,
        telemetry
      })
    });
    if (resp.status === 403) {
      const errBody = (await resp.json().catch(() => ({}))) as {
        message?: string;
      };
      return {
        ok: false,
        proxyBlocked: true,
        error: errBody.message || 'Proxy or VPN connections cannot complete device registration.'
      };
    }
    if (resp.ok) {
      const data = (await resp.json()) as { canonicalDeviceId?: string };
      if (data.canonicalDeviceId) {
        adoptCanonicalDeviceId(data.canonicalDeviceId);
      }
    }
  } catch {
    // Firestore + localStorage + IndexedDB + Cookie persistence succeeded cleanly
  }

  markProfileSetupDoneLocally();
  onboardingPromptDismissedForDevice = true;
  if (lastEvaluationResult) {
    lastEvaluationResult = {
      ...lastEvaluationResult,
      shouldPrompt: false,
      profile: saved
    };
  }

  // Push immediate live heartbeat with updated nickname, DP, & age
  void upsertLiveDeviceHeartbeat({
    uiMode: 'varom',
    isActive: true,
    force: true
  });

  return { ok: true, profile: saved };
}

export function getLatestProxyEvaluation(): {
  proxyStatus: DeviceProxyStatus;
  proxyBlocked: boolean;
  proxyReasons: string[];
} {
  if (!lastEvaluationResult) {
    return { proxyStatus: 'verified', proxyBlocked: false, proxyReasons: [] };
  }
  return {
    proxyStatus: lastEvaluationResult.proxyStatus,
    proxyBlocked: lastEvaluationResult.proxyBlocked,
    proxyReasons: lastEvaluationResult.proxyReasons
  };
}
