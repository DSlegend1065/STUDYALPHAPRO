import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  AnimationTier,
  DEVICE_PROFILE_EVENT,
  DeviceProfile,
  getCachedDeviceProfile
} from '../utils/deviceAdapter';
import {
  getRuntimeOptimizationState,
  RuntimeOptimizationState,
  subscribeRuntimeOptimization
} from '../services/backgroundOptimizerService';

export type CrispBlurIntensity = 'micro' | 'crisp' | 'hard' | 'home';

const CRISP_BLUR_EVENT = 'sapro:crisp-blur-transition';

/**
 * Emits a lightweight navigation transition event without blocking pointer frames.
 */
export function emitCrispBlurTransition(intensity: CrispBlurIntensity = 'crisp'): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent<{ intensity: CrispBlurIntensity }>(CRISP_BLUR_EVENT, {
        detail: { intensity }
      })
    );
  } catch {
    // Ignore non-browser environments
  }
}

interface MotionBlurContextType {
  motionBlurEnabled: boolean;
  deviceTier: 'standard' | 'high';
  isLowEndDevice: boolean;
  animationTier: AnimationTier;
  enableBackdropBlur: boolean;
  enableAmbientOrbs: boolean;
  viewportRootMargin: string;
  notesSyncDebounceMs: number;
  triggerSectionBlur: (intensity?: CrispBlurIntensity) => void;
}

const initialProfile = getCachedDeviceProfile();
const initialRuntime = getRuntimeOptimizationState();

const MotionBlurContext = createContext<MotionBlurContextType>({
  motionBlurEnabled: true,
  deviceTier: initialProfile.animationTier === 'full' ? 'high' : 'standard',
  isLowEndDevice: initialProfile.isLowEnd,
  animationTier: initialRuntime.animationTier,
  enableBackdropBlur: initialRuntime.enableBackdropBlur,
  enableAmbientOrbs: initialRuntime.enableAmbientOrbs,
  viewportRootMargin: initialRuntime.viewportRootMargin,
  notesSyncDebounceMs: initialRuntime.notesSyncDebounceMs,
  triggerSectionBlur: emitCrispBlurTransition
});

export const MotionBlurProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<DeviceProfile>(() => getCachedDeviceProfile());
  const [runtime, setRuntime] = useState<RuntimeOptimizationState>(() => getRuntimeOptimizationState());

  const fireVeil = useCallback((_intensity: CrispBlurIntensity = 'crisp') => {
    // No-op: view-level CSS animations handle crisp transitions directly on the compositor without full-tree re-renders
  }, []);

  useEffect(() => {
    const syncDomAttrs = (nextProfile: DeviceProfile) => {
      const htmlRoot = document.documentElement;
      htmlRoot.setAttribute('data-device-gpu', nextProfile.animationTier === 'full' ? 'high' : 'standard');
      htmlRoot.style.setProperty('--mb-x', '0px');
      htmlRoot.style.setProperty('--mb-y', '0px');
      htmlRoot.style.setProperty('--mb-total', '0px');
      htmlRoot.style.setProperty('--mb-vx', '0');
      htmlRoot.style.setProperty('--mb-vy', '0');
    };

    syncDomAttrs(getCachedDeviceProfile());

    const onProfileChange = (ev: Event) => {
      const custom = ev as CustomEvent<DeviceProfile>;
      if (custom.detail) {
        setProfile(custom.detail);
        syncDomAttrs(custom.detail);
      }
    };

    window.addEventListener(DEVICE_PROFILE_EVENT, onProfileChange);
    const unsubRuntime = subscribeRuntimeOptimization((nextState) => {
      setRuntime(nextState);
    });

    return () => {
      window.removeEventListener(DEVICE_PROFILE_EVENT, onProfileChange);
      unsubRuntime();
    };
  }, []);

  const deviceTier: 'standard' | 'high' = profile.animationTier === 'full' ? 'high' : 'standard';

  const contextValue = useMemo<MotionBlurContextType>(
    () => ({
      motionBlurEnabled: true,
      deviceTier,
      isLowEndDevice: profile.isLowEnd || runtime.animationTier === 'calm',
      animationTier: runtime.animationTier,
      enableBackdropBlur: runtime.enableBackdropBlur,
      enableAmbientOrbs: runtime.enableAmbientOrbs,
      viewportRootMargin: runtime.viewportRootMargin,
      notesSyncDebounceMs: runtime.notesSyncDebounceMs,
      triggerSectionBlur: fireVeil
    }),
    [deviceTier, profile.isLowEnd, runtime, fireVeil]
  );

  return (
    <MotionBlurContext.Provider value={contextValue}>
      {children}
    </MotionBlurContext.Provider>
  );
};

export const useMotionBlur = () => useContext(MotionBlurContext);
