import { CustomFolderRecord } from '../types';

const MISSION_JEET_UNLOCK_KEY = 'sapro_mission_jeet_unlocked_v1';
const ONLINE_MCQ_UNLOCK_KEY = 'sapro_online_mcq_unlocked_v1';
const PW_UNLOCK_KEY = 'sapro_pw_unlocked_v1';

let memMissionJeetUnlocked = false;
let memOnlineMcqUnlocked = false;
let memPwUnlocked = false;

export function isMissionJeetFolderMatch(raw?: string | null): boolean {
  if (!raw) return false;
  const compact = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
  return compact.includes('missionjeet');
}

export function isMissionJeetTarget(
  targetId: string | null | undefined,
  customFolders: CustomFolderRecord[],
  fallbackTitle?: string
): boolean {
  if (isMissionJeetFolderMatch(targetId) || isMissionJeetFolderMatch(fallbackTitle)) {
    return true;
  }
  const cleanId = (targetId || '').trim().toLowerCase();
  if (!cleanId || cleanId === 'root') return false;

  const visited = new Set<string>();
  let cursor = cleanId;
  let depth = 0;

  while (cursor && !visited.has(cursor) && depth < 8) {
    visited.add(cursor);
    depth += 1;
    const folder = customFolders.find((f) => f.id.trim().toLowerCase() === cursor);
    if (!folder) break;
    if (isMissionJeetFolderMatch(folder.id) || isMissionJeetFolderMatch(folder.title)) {
      return true;
    }
    const parent = (folder.parentId || '').trim().toLowerCase();
    if (!parent || parent === 'root') break;
    if (isMissionJeetFolderMatch(parent)) return true;
    cursor = parent;
  }

  return false;
}

export function isPwFolderMatch(raw?: string | null): boolean {
  if (!raw) return false;
  const clean = raw.trim().toLowerCase();
  if (
    clean === 'pw' ||
    clean === 'project_45' ||
    clean === 'udaan_10' ||
    clean.startsWith('p45_') ||
    clean.startsWith('udaan_')
  ) {
    return true;
  }
  const compact = clean.replace(/[^a-z0-9]+/g, '');
  return compact === 'physicswallah' || compact === 'project45' || compact === 'udaan10';
}

export function isPwBatchTarget(
  targetId: string | null | undefined,
  customFolders: CustomFolderRecord[],
  fallbackTitle?: string
): boolean {
  if (isPwFolderMatch(targetId) || isPwFolderMatch(fallbackTitle)) {
    return true;
  }
  const cleanId = (targetId || '').trim().toLowerCase();
  if (!cleanId || cleanId === 'root') return false;

  const visited = new Set<string>();
  let cursor = cleanId;
  let depth = 0;

  while (cursor && !visited.has(cursor) && depth < 8) {
    visited.add(cursor);
    depth += 1;
    const folder = customFolders.find((f) => f.id.trim().toLowerCase() === cursor);
    if (!folder) break;
    if (isPwFolderMatch(folder.id) || isPwFolderMatch(folder.title)) {
      return true;
    }
    const parent = (folder.parentId || '').trim().toLowerCase();
    if (!parent || parent === 'root') break;
    if (isPwFolderMatch(parent)) return true;
    cursor = parent;
  }

  return false;
}

export function isMissionJeetUnlocked(): boolean {
  if (memMissionJeetUnlocked) return true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const val = window.sessionStorage.getItem(MISSION_JEET_UNLOCK_KEY) === 'true';
      if (val) memMissionJeetUnlocked = true;
      return val;
    }
  } catch {}
  return false;
}

export function unlockMissionJeetSession(): void {
  memMissionJeetUnlocked = true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(MISSION_JEET_UNLOCK_KEY, 'true');
    }
  } catch {}
}

export function isOnlineMcqUnlocked(): boolean {
  if (memOnlineMcqUnlocked) return true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const val = window.sessionStorage.getItem(ONLINE_MCQ_UNLOCK_KEY) === 'true';
      if (val) memOnlineMcqUnlocked = true;
      return val;
    }
  } catch {}
  return false;
}

export function unlockOnlineMcqSession(): void {
  memOnlineMcqUnlocked = true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(ONLINE_MCQ_UNLOCK_KEY, 'true');
    }
  } catch {}
}

export function isPwBatchUnlocked(): boolean {
  if (memPwUnlocked) return true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const val = window.sessionStorage.getItem(PW_UNLOCK_KEY) === 'true';
      if (val) memPwUnlocked = true;
      return val;
    }
  } catch {}
  return false;
}

export function unlockPwBatchSession(): void {
  memPwUnlocked = true;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(PW_UNLOCK_KEY, 'true');
    }
  } catch {}
}

export function clearProtectedFolderUnlocks(): void {
  memMissionJeetUnlocked = false;
  memOnlineMcqUnlocked = false;
  memPwUnlocked = false;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(MISSION_JEET_UNLOCK_KEY);
      window.sessionStorage.removeItem(ONLINE_MCQ_UNLOCK_KEY);
      window.sessionStorage.removeItem(PW_UNLOCK_KEY);
    }
  } catch {}
}
