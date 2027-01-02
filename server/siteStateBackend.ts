import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { CustomFolderRecord, StudyMaterial } from '../src/types.ts';

const HASH_DOMAIN_SALT = 'sapro_admin_portal_pw_v1::';

// Non-reversible SHA-256 hashes (salted with HASH_DOMAIN_SALT) for built-in default admin codes
const DEFAULT_ADMIN_HASHES = new Set([
  'a8f2e8ca8fb938968d23d339ab8e3de88481de2f64a9193765758b84a95dfda1',
  '309d1df1c67a9d7824bc3416f0a29ae4b97b5dc7e7a7d3ee496afbf6cf7dbcfc',
  'cc8ad695e9f374c1e750c2929f75a7bb900a5fa3a9ce3b48bf3c3e0d09850683',
  '5593b66cfa10a2df681923e554f3c0eebd9321ad7178e1486f6fce95ffc15f6f',
  'cfa06afcffc0bcf314724fefc602531152622635c9ab75d844d24b7801260faa',
  'd558075a5e3927b2a72f076a9ea7c95975483814bd33a8ab2905b18a4192966e',
  '3893c4d2139d4ada5e9b9d50c0a124faec6272ea5a09e05a2c722f711575d5ef',
  'b166a328bb7697a5dd47f3d9ee69d9d2a6fa681723c8462f0fda3fac4ab8d4e5',
  '3abafdf10b488d1fa8c8b30751603847f5ca1a291bfb222273993f4044d53717'
]);

const ADMIN_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
let cachedSessionSecret: string | null = null;

function resolvePersistedFallbackSecret(): string {
  if (cachedSessionSecret) return cachedSessionSecret;
  const candidates = [
    path.join(process.cwd(), '.data', 'admin-session-secret'),
    '/tmp/studyalpha-admin-session-secret'
  ];
  for (const fp of candidates) {
    try {
      if (fs.existsSync(fp)) {
        const existing = fs.readFileSync(fp, 'utf8').trim();
        if (existing.length >= 32) {
          cachedSessionSecret = existing;
          return cachedSessionSecret;
        }
      }
    } catch {}
  }
  const generated = crypto.randomBytes(32).toString('hex');
  for (const fp of candidates) {
    try {
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      fs.writeFileSync(fp, generated, { encoding: 'utf8', mode: 0o600 });
      cachedSessionSecret = generated;
      return cachedSessionSecret;
    } catch {}
  }
  cachedSessionSecret = generated;
  return cachedSessionSecret;
}

function getSessionSecret(): string {
  const configured = String(process.env.ADMIN_SESSION_SECRET || '').trim();
  return configured.length >= 16 ? configured : resolvePersistedFallbackSecret();
}

function sha256Salted(raw: string): string {
  return crypto
    .createHash('sha256')
    .update(`${HASH_DOMAIN_SALT}${raw}`)
    .digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

export interface PersistedSiteState {
  revision: number;
  lightsOutConfig: {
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
  streamWorkerConfig: {
    workerBaseUrl: string;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  adminPasswordConfig: {
    isCustomActive: boolean;
    passwordHash: string;
    passwordHint: string;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  saProKeyCodeConfig: {
    requireSaProKeyCode: boolean;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  pwKeyCodeConfig: {
    requirePwKeyCode: boolean;
    isCustomPasscodeActive?: boolean;
    passcodeHash?: string;
    passcodeHint?: string;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  userEntryRestartConfig: {
    enabled: boolean;
    restartEpoch: number;
    triggeredAt: number;
    updatedAt: string;
    updatedBy: string;
    updatedAtMs: number;
  };
  customFolders: CustomFolderRecord[];
  folderDpOverrides: Record<string, string>;
  customFoldersUpdatedAtMs: number;
  overlayMaterials: StudyMaterial[];
  deletedIds: string[];
  lectureAlerts: Array<{
    id: string;
    materialId: string;
    title: string;
    subjectId: string;
    thumbnailUrl?: string;
    timestamp: number;
  }>;
}

function createInitialSiteState(): PersistedSiteState {
  return {
    revision: 1,
    lightsOutConfig: {
      enabled: false,
      updatedAt: '',
      updatedBy: 'Default',
      updatedAtMs: 0,
      countdownEndsAtMs: 0,
      countdownDurationSec: 3600,
      maintenanceTitle: "We'll Be Right Back!",
      maintenanceMessage: 'The website is currently under maintenance. Please check back again until the countdown gets to zero.',
      supportEmail: 'support@studyalphapro.in',
      autoOpenOnZero: false
    },
    streamWorkerConfig: {
      workerBaseUrl: '',
      updatedAt: '',
      updatedBy: 'Default',
      updatedAtMs: 0
    },
    adminPasswordConfig: {
      isCustomActive: false,
      passwordHash: '',
      passwordHint: '',
      updatedAt: '',
      updatedBy: 'system',
      updatedAtMs: 0
    },
    saProKeyCodeConfig: {
      requireSaProKeyCode: false,
      updatedAt: '',
      updatedBy: 'Default',
      updatedAtMs: 0
    },
    pwKeyCodeConfig: {
      requirePwKeyCode: false,
      isCustomPasscodeActive: false,
      passcodeHash: '',
      passcodeHint: '',
      updatedAt: '',
      updatedBy: 'Default',
      updatedAtMs: 0
    },
    userEntryRestartConfig: {
      enabled: false,
      restartEpoch: 0,
      triggeredAt: 0,
      updatedAt: '',
      updatedBy: 'Default',
      updatedAtMs: 0
    },
    customFolders: [],
    folderDpOverrides: {},
    customFoldersUpdatedAtMs: 0,
    overlayMaterials: [],
    deletedIds: [],
    lectureAlerts: []
  };
}

function signAdminToken(role = 'admin'): { token: string; expiresAtMs: number } {
  const now = Date.now();
  const expiresAtMs = now + ADMIN_TOKEN_TTL_MS;
  const payloadObj = {
    role,
    iat: now,
    exp: expiresAtMs,
    jti: crypto.randomBytes(12).toString('hex')
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAtMs
  };
}

function verifyAdminToken(rawToken: string): { valid: boolean; expiresAtMs?: number } {
  const trimmed = String(rawToken || '').trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0) return { valid: false };
  const payloadB64 = trimmed.slice(0, dotIdx);
  const sig = trimmed.slice(dotIdx + 1);
  if (!payloadB64 || !sig) return { valid: false };

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeHexEqual(sig, expectedSig)) return { valid: false };

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    if (parsed?.role !== 'admin') return { valid: false };
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return { valid: false };
    }
    return { valid: true, expiresAtMs: parsed.exp };
  } catch {
    return { valid: false };
  }
}

function extractBearer(req: express.Request): string {
  const header = String(req.headers.authorization || '').trim();
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

function sanitizeSafeUrlOrEmpty(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  if (/^(javascript|vbscript|data:text\/html):/i.test(s)) return '';
  return s.slice(0, 800000);
}

function sanitizeIncomingMaterial(raw: unknown): StudyMaterial | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' ? obj.id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) : '';
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 300) : '';
  const subjectId = typeof obj.subjectId === 'string' ? obj.subjectId.trim().slice(0, 100) : '';
  if (!id || !title || !subjectId) return null;

  const allowedTypes = new Set([
    'video',
    'notes',
    'questions',
    'pdf',
    'photo',
    'link',
    'dpp',
    'module',
    'acp',
    'test'
  ]);
  const rawType = typeof obj.type === 'string' ? obj.type.trim().toLowerCase() : 'notes';
  const type = (allowedTypes.has(rawType) ? rawType : 'notes') as StudyMaterial['type'];

  const driveUrl = sanitizeSafeUrlOrEmpty(obj.driveUrl);
  const pdfUrl = sanitizeSafeUrlOrEmpty(obj.pdfUrl);
  const thumbnailUrl = sanitizeSafeUrlOrEmpty(obj.thumbnailUrl);

  const sanitized: StudyMaterial = {
    id,
    title,
    subjectId,
    type,
    createdAt:
      typeof obj.createdAt === 'string' && obj.createdAt.trim()
        ? obj.createdAt.trim().slice(0, 64)
        : new Date().toISOString()
  };

  if (typeof obj.updatedAt === 'string' && obj.updatedAt.trim()) {
    sanitized.updatedAt = obj.updatedAt.trim().slice(0, 64);
  } else {
    sanitized.updatedAt = new Date().toISOString();
  }
  if (typeof obj.subFolderId === 'string' && obj.subFolderId.trim()) {
    sanitized.subFolderId = obj.subFolderId.trim().toLowerCase().slice(0, 96);
  }
  if (typeof obj.categoryFolderId === 'string' && obj.categoryFolderId.trim()) {
    sanitized.categoryFolderId = obj.categoryFolderId.trim().toLowerCase().slice(0, 64);
  }
  if (typeof obj.chapter === 'string' && obj.chapter.trim()) {
    sanitized.chapter = obj.chapter.trim().slice(0, 300);
  }
  if (typeof obj.description === 'string' && obj.description.trim()) {
    sanitized.description = obj.description.trim().slice(0, 2000);
  }
  if (typeof obj.size === 'string' && obj.size.trim()) {
    sanitized.size = obj.size.trim().slice(0, 96);
  }
  if (typeof obj.durationSeconds === 'number' && Number.isFinite(obj.durationSeconds)) {
    sanitized.durationSeconds = obj.durationSeconds;
  }
  if (typeof obj.orderIndex === 'number' && Number.isFinite(obj.orderIndex)) {
    sanitized.orderIndex = obj.orderIndex;
  }
  if (driveUrl) sanitized.driveUrl = driveUrl;
  if (pdfUrl) sanitized.pdfUrl = pdfUrl;
  if (thumbnailUrl) sanitized.thumbnailUrl = thumbnailUrl;

  return sanitized;
}

const SAFE_UPLOAD_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{8,80}$/;

export function registerSiteStateRoutes(
  app: express.Express,
  projectRoot: string
): void {
  const dataDir = path.join(projectRoot, '.data');
  const primaryStateFile = path.join(dataDir, 'site-state.json');
  const fallbackStateFile = '/tmp/studyalpha-site-state.json';
  let activeStateFile = primaryStateFile;

  const primaryUploadDir = path.resolve(dataDir, 'uploaded-files');
  const fallbackUploadDir = path.resolve('/tmp', 'studyalpha-uploaded-files');
  let activeUploadDir = primaryUploadDir;

  const state: PersistedSiteState = createInitialSiteState();
  const sseClients = new Set<express.Response>();

  const loadStateFromDisk = () => {
    for (const candidateFile of [primaryStateFile, fallbackStateFile]) {
      try {
        if (!fs.existsSync(candidateFile)) continue;
        const parsed = JSON.parse(fs.readFileSync(candidateFile, 'utf8')) as Partial<PersistedSiteState>;
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.revision === 'number' && parsed.revision > 0) {
            state.revision = parsed.revision;
          }
          if (parsed.lightsOutConfig && typeof parsed.lightsOutConfig.enabled === 'boolean') {
            state.lightsOutConfig = { ...state.lightsOutConfig, ...parsed.lightsOutConfig };
          }
          if (parsed.streamWorkerConfig && typeof parsed.streamWorkerConfig.workerBaseUrl === 'string') {
            state.streamWorkerConfig = { ...state.streamWorkerConfig, ...parsed.streamWorkerConfig };
          }
          if (parsed.adminPasswordConfig && typeof parsed.adminPasswordConfig.isCustomActive === 'boolean') {
            state.adminPasswordConfig = { ...state.adminPasswordConfig, ...parsed.adminPasswordConfig };
          }
          if (parsed.saProKeyCodeConfig && typeof parsed.saProKeyCodeConfig.requireSaProKeyCode === 'boolean') {
            state.saProKeyCodeConfig = { ...state.saProKeyCodeConfig, ...parsed.saProKeyCodeConfig };
          }
          if (parsed.pwKeyCodeConfig && typeof parsed.pwKeyCodeConfig.requirePwKeyCode === 'boolean') {
            state.pwKeyCodeConfig = { ...state.pwKeyCodeConfig, ...parsed.pwKeyCodeConfig };
          }
          if (parsed.userEntryRestartConfig && typeof parsed.userEntryRestartConfig.enabled === 'boolean') {
            state.userEntryRestartConfig = {
              ...state.userEntryRestartConfig,
              ...parsed.userEntryRestartConfig
            };
          }
          if (Array.isArray(parsed.customFolders)) {
            state.customFolders = parsed.customFolders;
          }
          if (parsed.folderDpOverrides && typeof parsed.folderDpOverrides === 'object') {
            state.folderDpOverrides = parsed.folderDpOverrides;
          }
          if (typeof parsed.customFoldersUpdatedAtMs === 'number') {
            state.customFoldersUpdatedAtMs = parsed.customFoldersUpdatedAtMs;
          }
          if (Array.isArray(parsed.overlayMaterials)) {
            state.overlayMaterials = parsed.overlayMaterials;
          }
          if (Array.isArray(parsed.deletedIds)) {
            state.deletedIds = parsed.deletedIds.filter((id) => typeof id === 'string' && id.length > 0);
          }
          if (Array.isArray(parsed.lectureAlerts)) {
            state.lectureAlerts = parsed.lectureAlerts.filter(
              (a) => a && typeof a.materialId === 'string' && typeof a.title === 'string'
            );
          }
          activeStateFile = candidateFile;
          return;
        }
      } catch {
        // Ignore corrupt file and try fallback
      }
    }
  };

  loadStateFromDisk();

  let persistTimer: ReturnType<typeof setTimeout> | null = null;
  const persistStateNow = () => {
    const serialized = JSON.stringify(state);
    try {
      fs.mkdirSync(path.dirname(activeStateFile), { recursive: true });
      fs.writeFileSync(activeStateFile, serialized, 'utf8');
    } catch {
      try {
        activeStateFile = fallbackStateFile;
        fs.writeFileSync(fallbackStateFile, serialized, 'utf8');
      } catch {
        // Continue operating cleanly in memory if filesystem is read-only
      }
    }
  };

  const schedulePersist = () => {
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      persistStateNow();
    }, 80);
  };

  const buildPublicStatePayload = () => ({
    ok: true,
    revision: state.revision,
    lightsOutConfig: state.lightsOutConfig,
    streamWorkerConfig: state.streamWorkerConfig,
    adminPasswordStatus: {
      isCustomActive: state.adminPasswordConfig.isCustomActive,
      passwordHint: state.adminPasswordConfig.passwordHint,
      updatedAt: state.adminPasswordConfig.updatedAt,
      updatedAtMs: state.adminPasswordConfig.updatedAtMs,
      updatedBy: state.adminPasswordConfig.updatedBy
    },
    saProKeyCodeConfig: state.saProKeyCodeConfig,
    pwKeyCodeConfig: {
      requirePwKeyCode: Boolean(state.pwKeyCodeConfig.requirePwKeyCode),
      isCustomPasscodeActive: Boolean(state.pwKeyCodeConfig.isCustomPasscodeActive),
      passcodeHint: state.pwKeyCodeConfig.passcodeHint || '',
      updatedAt: state.pwKeyCodeConfig.updatedAt || '',
      updatedBy: state.pwKeyCodeConfig.updatedBy || 'Default',
      updatedAtMs: state.pwKeyCodeConfig.updatedAtMs || 0
    },
    userEntryRestartConfig: state.userEntryRestartConfig,
    customFolders: state.customFolders,
    folderDpOverrides: state.folderDpOverrides,
    customFoldersUpdatedAtMs: state.customFoldersUpdatedAtMs,
    overlayMaterials: state.overlayMaterials,
    deletedIds: state.deletedIds,
    lectureAlerts: state.lectureAlerts
  });

  const broadcastStateChange = () => {
    const payloadStr = JSON.stringify(buildPublicStatePayload());
    for (const client of sseClients) {
      try {
        client.write(`event: site-state\ndata: ${payloadStr}\n\n`);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  const requireAdminAuth = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    const token = extractBearer(req);
    const check = verifyAdminToken(token);
    if (!check.valid) {
      res.status(401).json({
        ok: false,
        error: 'ADMIN_AUTH_REQUIRED',
        message: 'Admin portal session required. Enter the Admin Code to continue.'
      });
      return;
    }
    next();
  };

  // Verify Admin Code & mint in-memory HMAC Bearer session token
  app.post('/api/admin/unlock', express.json({ limit: '16kb' }), (req, res) => {
    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!rawPin || rawPin.length > 128) {
      res.status(400).json({ ok: false, message: 'Please enter the Admin Portal password.' });
      return;
    }

    const envPasscode = String(process.env.ADMIN_PORTAL_PASSCODE || '').trim();
    const candidateHashExact = sha256Salted(rawPin);
    const candidateHashUpper = sha256Salted(rawPin.toUpperCase());

    let matched = false;
    if (envPasscode && timingSafeHexEqual(sha256Salted(rawPin), sha256Salted(envPasscode))) {
      matched = true;
    }

    if (!matched) {
      for (const builtInHash of DEFAULT_ADMIN_HASHES) {
        if (
          timingSafeHexEqual(candidateHashExact, builtInHash) ||
          timingSafeHexEqual(candidateHashUpper, builtInHash)
        ) {
          matched = true;
          break;
        }
      }
    }

    if (
      !matched &&
      state.adminPasswordConfig.isCustomActive &&
      state.adminPasswordConfig.passwordHash
    ) {
      if (timingSafeHexEqual(candidateHashExact, state.adminPasswordConfig.passwordHash)) {
        matched = true;
      }
    }

    if (!matched) {
      const hintSuffix = state.adminPasswordConfig.passwordHint
        ? ` (Hint: ${state.adminPasswordConfig.passwordHint})`
        : '';
      res.status(403).json({
        ok: false,
        message: `Invalid Admin Portal password.${hintSuffix}`
      });
      return;
    }

    const { token, expiresAtMs } = signAdminToken('admin');
    res.json({ ok: true, token, expiresAtMs });
  });

  // Timing-safe verification for student Physics Wallah (PW) batch passcode
  app.post('/api/pw/verify-passcode', express.json({ limit: '16kb' }), (req, res) => {
    const rawPasscode =
      typeof req.body?.passcode === 'string'
        ? req.body.passcode.trim()
        : typeof req.body?.pin === 'string'
        ? req.body.pin.trim()
        : '';
    if (!rawPasscode || rawPasscode.length > 128) {
      res.status(400).json({ ok: false, message: 'Please enter the Physics Wallah passcode.' });
      return;
    }

    const candidateHashExact = sha256Salted(rawPasscode);
    const hasCustomPwPasscode =
      Boolean(state.pwKeyCodeConfig.isCustomPasscodeActive) &&
      Boolean(state.pwKeyCodeConfig.passcodeHash);

    let matched = false;
    if (hasCustomPwPasscode && state.pwKeyCodeConfig.passcodeHash) {
      if (timingSafeHexEqual(candidateHashExact, state.pwKeyCodeConfig.passcodeHash)) {
        matched = true;
      }
    } else {
      const envPasscode = String(process.env.ADMIN_PORTAL_PASSCODE || '').trim();
      const candidateHashUpper = sha256Salted(rawPasscode.toUpperCase());
      if (envPasscode && timingSafeHexEqual(sha256Salted(rawPasscode), sha256Salted(envPasscode))) {
        matched = true;
      }
      if (!matched) {
        for (const builtInHash of DEFAULT_ADMIN_HASHES) {
          if (
            timingSafeHexEqual(candidateHashExact, builtInHash) ||
            timingSafeHexEqual(candidateHashUpper, builtInHash)
          ) {
            matched = true;
            break;
          }
        }
      }
      if (
        !matched &&
        state.adminPasswordConfig.isCustomActive &&
        state.adminPasswordConfig.passwordHash &&
        timingSafeHexEqual(candidateHashExact, state.adminPasswordConfig.passwordHash)
      ) {
        matched = true;
      }
    }

    if (!matched) {
      const hint = hasCustomPwPasscode
        ? state.pwKeyCodeConfig.passcodeHint
        : state.adminPasswordConfig.passwordHint;
      const hintSuffix = hint ? ` (Hint: ${hint})` : '';
      res.status(403).json({
        ok: false,
        message: `Invalid Physics Wallah passcode.${hintSuffix}`
      });
      return;
    }

    res.json({ ok: true });
  });

  // Public site-state sync endpoint (no sensitive password hashes returned)
  app.get('/api/site-state', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const since = Number(req.query.since || 0);
    if (Number.isFinite(since) && since > 0 && since === state.revision) {
      res.json({ ok: true, unchanged: true, revision: state.revision });
      return;
    }
    res.json(buildPublicStatePayload());
  });

  // Real-time Server-Sent Events stream for instant Lights Out / Admin update propagation
  app.get('/api/site-state/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    sseClients.add(res);
    res.write(`event: site-state\ndata: ${JSON.stringify(buildPublicStatePayload())}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  // Toggle "Turn Off Website" (Lights Out) & custom maintenance timer live without requiring Google Sign-In
  app.post('/api/site-state/lights-out', express.json({ limit: '16kb' }), requireAdminAuth, (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    const updatedBy =
      typeof req.body?.updatedBy === 'string' && req.body.updatedBy.trim()
        ? req.body.updatedBy.trim().slice(0, 120)
        : 'Admin';
    const rawEndsAt = Number(req.body?.countdownEndsAtMs);
    const countdownEndsAtMs =
      Number.isFinite(rawEndsAt) && rawEndsAt >= 0 ? Math.floor(rawEndsAt) : 0;
    const rawDurationSec = Number(req.body?.countdownDurationSec);
    const countdownDurationSec =
      Number.isFinite(rawDurationSec) && rawDurationSec >= 0
        ? Math.min(31536000, Math.floor(rawDurationSec))
        : 0;
    const maintenanceTitle =
      typeof req.body?.maintenanceTitle === 'string' && req.body.maintenanceTitle.trim()
        ? req.body.maintenanceTitle.trim().slice(0, 140)
        : "We'll Be Right Back!";
    const maintenanceMessage =
      typeof req.body?.maintenanceMessage === 'string' && req.body.maintenanceMessage.trim()
        ? req.body.maintenanceMessage.trim().slice(0, 600)
        : 'The website is currently under maintenance. Please check back again until the countdown gets to zero.';
    const supportEmail =
      typeof req.body?.supportEmail === 'string' && req.body.supportEmail.trim()
        ? req.body.supportEmail.trim().slice(0, 180)
        : 'support@studyalphapro.in';
    const autoOpenOnZero = Boolean(req.body?.autoOpenOnZero);
    const nowMs = Date.now();
    state.lightsOutConfig = {
      enabled,
      updatedAt: new Date(nowMs).toISOString(),
      updatedBy,
      updatedAtMs: nowMs,
      countdownEndsAtMs,
      countdownDurationSec,
      maintenanceTitle,
      maintenanceMessage,
      supportEmail,
      autoOpenOnZero
    };
    state.revision += 1;
    persistStateNow();
    broadcastStateChange();
    res.json({
      ok: true,
      revision: state.revision,
      config: state.lightsOutConfig
    });
  });

  // Update streaming worker / app toggles without requiring Google Sign-In
  app.post('/api/site-state/config', express.json({ limit: '64kb' }), requireAdminAuth, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const updatedBy =
      typeof body.updatedBy === 'string' && body.updatedBy.trim()
        ? body.updatedBy.trim().slice(0, 120)
        : 'Admin';
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (typeof body.workerBaseUrl === 'string') {
      state.streamWorkerConfig = {
        workerBaseUrl: body.workerBaseUrl.trim().slice(0, 320),
        updatedAt: nowIso,
        updatedBy,
        updatedAtMs: nowMs
      };
    }
    if (typeof body.requireSaProKeyCode === 'boolean') {
      state.saProKeyCodeConfig = {
        requireSaProKeyCode: body.requireSaProKeyCode,
        updatedAt: nowIso,
        updatedBy,
        updatedAtMs: nowMs
      };
    }
    if (typeof body.requirePwKeyCode === 'boolean') {
      state.pwKeyCodeConfig = {
        ...state.pwKeyCodeConfig,
        requirePwKeyCode: body.requirePwKeyCode,
        updatedAt: nowIso,
        updatedBy,
        updatedAtMs: nowMs
      };
    }
    if (body.userEntryRestartConfig && typeof body.userEntryRestartConfig === 'object') {
      const u = body.userEntryRestartConfig as Record<string, unknown>;
      state.userEntryRestartConfig = {
        enabled: Boolean(u.enabled),
        restartEpoch: typeof u.restartEpoch === 'number' ? u.restartEpoch : state.userEntryRestartConfig.restartEpoch,
        triggeredAt: typeof u.triggeredAt === 'number' ? u.triggeredAt : nowMs,
        updatedAt: nowIso,
        updatedBy,
        updatedAtMs: nowMs
      };
    }

    state.revision += 1;
    persistStateNow();
    broadcastStateChange();
    res.json({ ok: true, revision: state.revision });
  });

  // Update Admin Portal custom password hash on server
  app.post('/api/site-state/admin-password', express.json({ limit: '16kb' }), requireAdminAuth, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const isCustomActive = Boolean(body.isCustomActive);
    const rawHash = typeof body.passwordHash === 'string' ? body.passwordHash.trim().toLowerCase() : '';
    if (isCustomActive && !/^[0-9a-f]{64}$/.test(rawHash)) {
      res.status(400).json({ ok: false, message: 'Invalid password hash format.' });
      return;
    }

    const nowMs = Date.now();
    state.adminPasswordConfig = {
      isCustomActive,
      passwordHash: isCustomActive ? rawHash : '',
      passwordHint:
        isCustomActive && typeof body.passwordHint === 'string'
          ? body.passwordHint.trim().slice(0, 80)
          : '',
      updatedAt: new Date(nowMs).toISOString(),
      updatedBy:
        typeof body.updatedBy === 'string' && body.updatedBy.trim()
          ? body.updatedBy.trim().slice(0, 120)
          : 'Admin',
      updatedAtMs: nowMs
    };
    state.revision += 1;
    persistStateNow();
    broadcastStateChange();
    res.json({
      ok: true,
      revision: state.revision,
      adminPasswordStatus: {
        isCustomActive: state.adminPasswordConfig.isCustomActive,
        passwordHint: state.adminPasswordConfig.passwordHint,
        updatedAt: state.adminPasswordConfig.updatedAt,
        updatedAtMs: state.adminPasswordConfig.updatedAtMs,
        updatedBy: state.adminPasswordConfig.updatedBy
      }
    });
  });

  // Update Physics Wallah (PW) custom passcode hash & hint on server
  app.post('/api/site-state/pw-passcode', express.json({ limit: '16kb' }), requireAdminAuth, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const isCustomPasscodeActive = Boolean(body.isCustomPasscodeActive);
    const rawHash = typeof body.passcodeHash === 'string' ? body.passcodeHash.trim().toLowerCase() : '';
    if (isCustomPasscodeActive && !/^[0-9a-f]{64}$/.test(rawHash)) {
      res.status(400).json({ ok: false, message: 'Invalid passcode hash format.' });
      return;
    }

    const nowMs = Date.now();
    state.pwKeyCodeConfig = {
      ...state.pwKeyCodeConfig,
      isCustomPasscodeActive,
      passcodeHash: isCustomPasscodeActive ? rawHash : '',
      passcodeHint:
        isCustomPasscodeActive && typeof body.passcodeHint === 'string'
          ? body.passcodeHint.trim().slice(0, 80)
          : '',
      updatedAt: new Date(nowMs).toISOString(),
      updatedBy:
        typeof body.updatedBy === 'string' && body.updatedBy.trim()
          ? body.updatedBy.trim().slice(0, 120)
          : 'Admin',
      updatedAtMs: nowMs
    };
    state.revision += 1;
    persistStateNow();
    broadcastStateChange();
    res.json({
      ok: true,
      revision: state.revision,
      pwKeyCodeConfig: {
        requirePwKeyCode: Boolean(state.pwKeyCodeConfig.requirePwKeyCode),
        isCustomPasscodeActive: Boolean(state.pwKeyCodeConfig.isCustomPasscodeActive),
        passcodeHint: state.pwKeyCodeConfig.passcodeHint || '',
        updatedAt: state.pwKeyCodeConfig.updatedAt,
        updatedBy: state.pwKeyCodeConfig.updatedBy,
        updatedAtMs: state.pwKeyCodeConfig.updatedAtMs
      }
    });
  });

  // Persist Custom Folders & Folder DP Overrides live
  app.post('/api/site-state/folders', express.json({ limit: '4mb' }), requireAdminAuth, (req, res) => {
    const body = (req.body || {}) as {
      folders?: CustomFolderRecord[];
      customFolders?: CustomFolderRecord[];
      dpOverrides?: Record<string, string>;
      folderDpOverrides?: Record<string, string>;
    };
    const incomingFolders = Array.isArray(body.folders)
      ? body.folders
      : Array.isArray(body.customFolders)
      ? body.customFolders
      : null;
    if (incomingFolders) {
      state.customFolders = incomingFolders.slice(0, 200);
    }
    const incomingOverrides =
      body.dpOverrides && typeof body.dpOverrides === 'object'
        ? body.dpOverrides
        : body.folderDpOverrides && typeof body.folderDpOverrides === 'object'
        ? body.folderDpOverrides
        : null;
    if (incomingOverrides) {
      const cleanOverrides: Record<string, string> = {};
      for (const [k, v] of Object.entries(incomingOverrides)) {
        if (typeof k === 'string' && k.trim() && typeof v === 'string' && v.trim()) {
          if (!/^(javascript|vbscript):/i.test(v.trim())) {
            cleanOverrides[k.trim().slice(0, 80)] = v.trim().slice(0, 400000);
          }
        }
      }
      state.folderDpOverrides = cleanOverrides;
    }
    state.customFoldersUpdatedAtMs = Date.now();
    state.revision += 1;
    persistStateNow();
    broadcastStateChange();
    res.json({ ok: true, revision: state.revision });
  });

  // Persist Admin material uploads, updates, reorders, and deletions across all users/devices
  app.post('/api/site-state/materials', express.json({ limit: '16mb' }), requireAdminAuth, (req, res) => {
    const body = (req.body || {}) as {
      action?: 'upsert' | 'bulk-upsert' | 'bulk_upsert' | 'delete' | 'delete-many' | 'reorder' | 'restore';
      item?: unknown;
      items?: unknown[];
      id?: string;
      ids?: string[];
    };

    const action = body.action || 'upsert';
    const deletedSet = new Set(state.deletedIds);
    const matMap = new Map<string, StudyMaterial>();
    for (const m of state.overlayMaterials) {
      if (m?.id) matMap.set(m.id, m);
    }

    const recordLectureAlert = (item: StudyMaterial, nowTs: number) => {
      const subLow = (item.subFolderId || '').toLowerCase();
      if (item.type !== 'video' && subLow !== 'lecture') return;
      const safeThumb =
        item.thumbnailUrl &&
        item.thumbnailUrl.length <= 2048 &&
        (/^(https?:\/\/|\/)/i.test(item.thumbnailUrl))
          ? item.thumbnailUrl
          : undefined;
      const alertEntry = {
        id: `lec_${item.id}`,
        materialId: item.id,
        title: item.title,
        subjectId: item.subjectId,
        ...(safeThumb ? { thumbnailUrl: safeThumb } : {}),
        timestamp: nowTs
      };
      state.lectureAlerts = [
        alertEntry,
        ...state.lectureAlerts.filter((a) => a.materialId !== item.id)
      ].slice(0, 25);
    };

    const nowTs = Date.now();
    if (action === 'upsert') {
      const sanitized = sanitizeIncomingMaterial(body.item);
      if (!sanitized) {
        res.status(400).json({ ok: false, message: 'Invalid material payload.' });
        return;
      }
      const isNewUpload = !matMap.has(sanitized.id);
      deletedSet.delete(sanitized.id);
      matMap.set(sanitized.id, sanitized);
      if (isNewUpload) {
        recordLectureAlert(sanitized, nowTs);
      }
    } else if (action === 'bulk-upsert' || action === 'bulk_upsert' || action === 'reorder') {
      const items = Array.isArray(body.items) ? body.items : [];
      items.forEach((raw, idx) => {
        const sanitized = sanitizeIncomingMaterial(raw);
        if (sanitized) {
          const isNewUpload = !matMap.has(sanitized.id) && action !== 'reorder';
          deletedSet.delete(sanitized.id);
          matMap.set(sanitized.id, sanitized);
          if (isNewUpload) {
            recordLectureAlert(sanitized, nowTs + idx);
          }
        }
      });
    } else if (action === 'delete') {
      const targetId = typeof body.id === 'string' ? body.id.trim() : '';
      if (targetId) {
        matMap.delete(targetId);
        deletedSet.add(targetId);
        state.lectureAlerts = state.lectureAlerts.filter((a) => a.materialId !== targetId);
      }
      if (Array.isArray(body.ids)) {
        for (const rawId of body.ids) {
          const tid = typeof rawId === 'string' ? rawId.trim() : '';
          if (tid) {
            matMap.delete(tid);
            deletedSet.add(tid);
            state.lectureAlerts = state.lectureAlerts.filter((a) => a.materialId !== tid);
          }
        }
      }
    } else if (action === 'delete-many') {
      const ids = Array.isArray(body.ids) ? body.ids : [];
      for (const rawId of ids) {
        const tid = typeof rawId === 'string' ? rawId.trim() : '';
        if (tid) {
          matMap.delete(tid);
          deletedSet.add(tid);
          state.lectureAlerts = state.lectureAlerts.filter((a) => a.materialId !== tid);
        }
      }
    } else if (action === 'restore') {
      const targetId = typeof body.id === 'string' ? body.id.trim() : '';
      if (targetId) {
        deletedSet.delete(targetId);
      }
    }

    state.overlayMaterials = Array.from(matMap.values()).slice(0, 2500);
    state.deletedIds = Array.from(deletedSet).slice(-4000);
    state.revision += 1;
    schedulePersist();
    broadcastStateChange();
    res.json({
      ok: true,
      revision: state.revision,
      overlayCount: state.overlayMaterials.length,
      deletedCount: state.deletedIds.length
    });
  });

  // Upload device file (PDF/video/image) for Admin Code mode without needing Firestore auth
  const ensureUploadDir = (): string | null => {
    for (const dir of [activeUploadDir, fallbackUploadDir]) {
      try {
        fs.mkdirSync(dir, { recursive: true });
        activeUploadDir = dir;
        return dir;
      } catch {
        // try next dir
      }
    }
    return null;
  };

  app.post('/api/site-state/files', express.json({ limit: '38mb' }), requireAdminAuth, (req, res) => {
    const body = (req.body || {}) as {
      fileId?: string;
      mimeType?: string;
      fileType?: string;
      fileName?: string;
      dataBase64?: string;
    };

    const rawBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';
    if (!rawBase64 || rawBase64.length > 36 * 1024 * 1024) {
      res.status(400).json({ ok: false, message: 'Invalid or oversized file payload.' });
      return;
    }

    const uploadDir = ensureUploadDir();
    if (!uploadDir) {
      res.status(500).json({ ok: false, message: 'Server file storage is unavailable.' });
      return;
    }

    const cleanId =
      typeof body.fileId === 'string' && SAFE_UPLOAD_FILE_ID_REGEX.test(body.fileId.trim())
        ? body.fileId.trim()
        : `sf_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    const filePath = path.resolve(uploadDir, `${cleanId}.bin`);
    const metaPath = path.resolve(uploadDir, `${cleanId}.json`);
    if (
      !filePath.startsWith(uploadDir + path.sep) ||
      !metaPath.startsWith(uploadDir + path.sep)
    ) {
      res.status(400).json({ ok: false, message: 'Invalid file ID.' });
      return;
    }

    const buffer = Buffer.from(rawBase64, 'base64');
    const mimeType =
      typeof body.mimeType === 'string' && /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(body.mimeType.trim())
        ? body.mimeType.trim()
        : 'application/octet-stream';
    const fileType =
      body.fileType === 'video' || body.fileType === 'photo' || body.fileType === 'pdf'
        ? body.fileType
        : 'pdf';
    const fileName =
      typeof body.fileName === 'string'
        ? body.fileName.replace(/[\x00-\x1f\x7f"\\;]/g, '_').slice(0, 120)
        : `${cleanId}.bin`;

    fs.writeFileSync(filePath, buffer);
    fs.writeFileSync(
      metaPath,
      JSON.stringify({ fileId: cleanId, mimeType, fileType, fileName, byteSize: buffer.byteLength }),
      'utf8'
    );

    const cloudUrl = `/api/site-state/files/${encodeURIComponent(cleanId)}?mime=${encodeURIComponent(
      mimeType
    )}&type=${encodeURIComponent(fileType)}&name=${encodeURIComponent(fileName)}`;

    res.json({ ok: true, fileId: cleanId, cloudUrl, byteSize: buffer.byteLength });
  });

  app.get('/api/site-state/files/:id', (req, res) => {
    const cleanId = String(req.params.id || '').trim();
    if (!SAFE_UPLOAD_FILE_ID_REGEX.test(cleanId)) {
      res.status(400).json({ ok: false, message: 'Invalid file ID.' });
      return;
    }

    let resolvedDir = '';
    for (const dir of [activeUploadDir, fallbackUploadDir]) {
      const candidate = path.resolve(dir, `${cleanId}.bin`);
      if (candidate.startsWith(dir + path.sep) && fs.existsSync(candidate)) {
        resolvedDir = dir;
        break;
      }
    }

    if (!resolvedDir) {
      res.status(404).json({ ok: false, message: 'Uploaded file not found.' });
      return;
    }

    const filePath = path.resolve(resolvedDir, `${cleanId}.bin`);
    const metaPath = path.resolve(resolvedDir, `${cleanId}.json`);
    if (!filePath.startsWith(resolvedDir + path.sep)) {
      res.status(400).end();
      return;
    }

    let mimeType = 'application/octet-stream';
    try {
      if (metaPath.startsWith(resolvedDir + path.sep) && fs.existsSync(metaPath)) {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { mimeType?: string };
        if (meta?.mimeType) mimeType = meta.mimeType;
      }
    } catch {}

    const stat = fs.statSync(filePath);
    const total = stat.size;
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');

    const range = String(req.headers.range || '').trim();
    const match = range.match(/^bytes=(\d+)-(\d*)$/i);
    if (match) {
      const start = Math.min(Number(match[1]) || 0, Math.max(0, total - 1));
      const end = match[2] ? Math.min(Number(match[2]) || total - 1, total - 1) : total - 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(total));
    fs.createReadStream(filePath).pipe(res);
  });
}
