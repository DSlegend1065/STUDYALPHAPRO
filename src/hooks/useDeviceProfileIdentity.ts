import { useEffect, useState } from 'react';
import { getPublicDeviceProfileIdentity } from '../services/deviceProfileService';

export function useDeviceProfileIdentity() {
  const [identity, setIdentity] = useState(() => getPublicDeviceProfileIdentity());

  useEffect(() => {
    const refresh = () => {
      setIdentity(getPublicDeviceProfileIdentity());
    };
    window.addEventListener('sapro-device-profile-updated', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('sapro-device-profile-updated', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  return identity;
}
