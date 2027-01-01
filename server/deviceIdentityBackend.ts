import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export type ProxyStatus = 'verified' | 'flagged' | 'blocked';

export interface StoredDeviceIdentityRecord {
  canonicalDeviceId: string;
  hardwareCluster: string;
  displayName: string;
  realDeviceName: string;
  age?: number;
  photoDataUrl?: string;
  nicknameCustomized: boolean;
  setupCompletedAt: number;
  ipHash: string;
  proxyStatus: ProxyStatus;
  proxyReason?: string;
  createdAt: number;
  updatedAt: number;
}

interface DeviceIdentityRegistryDisk {
  version: number;
  byCluster: Record<string, StoredDeviceIdentityRecord>;
  byDeviceId: Record<string, string>;
}

const REGISTRY_SALT = 'sapro_device_registry_salt_v1::';
const MAX_RECORDS = 4000;
const CHURN_WINDOW_MS = 20 * 60 * 1000;
const IP_CHURN_MAP = new Map<string, Map<string, number>>();

let cachedRegistry: DeviceIdentityRegistryDisk | null = null;
let resolvedRegistryPath: string | null = null;

function resolveRegistryFilePath(projectRoot: string): string {
  if (resolvedRegistryPath) return resolvedRegistryPath;
  const candidates = [
    path.join(projectRoot, '.data', 'device-identity-registry.json'),
    '/tmp/studyalpha-device-identity-registry.json'
  ];
  for (const candidate of candidates) {
    try {
      fs.mkdirSync(path.dirname(candidate), { recursive: true });
      if (!fs.existsSync(candidate)) {
        fs.writeFileSync(
          candidate,
          JSON.stringify({ version: 1, byCluster: {}, byDeviceId: {} }),
          'utf8'
        );
      }
      resolvedRegistryPath = candidate;
      return candidate;
    } catch {
      // Try fallback path
    }
  }
  resolvedRegistryPath = candidates[1];
  return resolvedRegistryPath;
}

function loadRegistry(projectRoot: string): DeviceIdentityRegistryDisk {
  if (cachedRegistry) return cachedRegistry;
  const filePath = resolveRegistryFilePath(projectRoot);
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DeviceIdentityRegistryDisk>;
    if (parsed && typeof parsed === 'object' && parsed.byCluster && parsed.byDeviceId) {
      cachedRegistry = {
        version: 1,
        byCluster: { ...parsed.byCluster },
        byDeviceId: { ...parsed.byDeviceId }
      };
      return cachedRegistry;
    }
  } catch {
    // Re-initialize fresh registry on corrupt/missing file
  }
  cachedRegistry = { version: 1, byCluster: {}, byDeviceId: {} };
  return cachedRegistry;
}

function saveRegistry(projectRoot: string, registry: DeviceIdentityRegistryDisk): void {
  const entries = Object.entries(registry.byCluster);
  if (entries.length > MAX_RECORDS) {
    entries.sort((a, b) => (a[1].updatedAt || 0) - (b[1].updatedAt || 0));
    const toRemove = entries.slice(0, entries.length - MAX_RECORDS);
    for (const [cluster, rec] of toRemove) {
      delete registry.byCluster[cluster];
      if (rec?.canonicalDeviceId && registry.byDeviceId[rec.canonicalDeviceId] === cluster) {
        delete registry.byDeviceId[rec.canonicalDeviceId];
      }
    }
  }

  cachedRegistry = registry;
  const filePath = resolveRegistryFilePath(projectRoot);
  try {
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(registry), 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    try {
      fs.writeFileSync(filePath, JSON.stringify(registry), 'utf8');
    } catch {
      // Ignore disk-full failures cleanly
    }
  }
}

function sanitizeId(raw: unknown, fallback = ''): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 120);
  return clean || fallback;
}

function sanitizeCluster(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.:|-]/g, '')
    .slice(0, 128);
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim();
  if (!clean) return true;
  if (
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean.startsWith('10.') ||
    clean.startsWith('192.168.') ||
    clean.startsWith('fc') ||
    clean.startsWith('fd') ||
    clean.startsWith('fe80:')
  ) {
    return true;
  }
  const match172 = clean.match(/^172\.(\d+)\./);
  if (match172) {
    const octet = Number(match172[1]);
    if (octet >= 16 && octet <= 31) return true;
  }
  return false;
}

function extractClientIpAndHash(req: express.Request): {
  ipHash: string;
  publicHops: string[];
  rawForwardedCount: number;
} {
  const xff = String(req.headers['x-forwarded-for'] || '').trim();
  const xffParts = xff
    ? xff
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean)
    : [];
  const publicHops = xffParts.filter((ip) => !isPrivateOrLoopbackIp(ip));
  const primaryIp =
    publicHops[0] ||
    xffParts[0] ||
    String(req.socket?.remoteAddress || 'unknown').replace(/^::ffff:/i, '');
  const ipHash = crypto
    .createHash('sha256')
    .update(`${REGISTRY_SALT}${primaryIp}`)
    .digest('hex')
    .slice(0, 24);
  return {
    ipHash,
    publicHops,
    rawForwardedCount: xffParts.length
  };
}

interface TelemetryPayload {
  webdriver?: boolean;
  userAgent?: string;
  platform?: string;
  uaDataPlatform?: string;
  screenWidth?: number;
  screenHeight?: number;
  pluginsLength?: number;
  languagesCount?: number;
  timezone?: string;
}

function evaluateProxyRisk(
  req: express.Request,
  ipHash: string,
  publicHops: string[],
  hardwareCluster: string,
  telemetry: TelemetryPayload
): {
  proxyStatus: ProxyStatus;
  proxyBlocked: boolean;
  proxyReasons: string[];
} {
  const reasons: string[] = [];
  let hardBlock = false;
  let softFlag = false;

  // 1. Explicit anonymizer / Tor / proxy headers
  const torExit = String(req.headers['x-tor-exit'] || '').trim();
  const anonymizer = String(req.headers['x-anonymizer'] || req.headers['x-proxy-id'] || '').trim();
  if (torExit || anonymizer) {
    hardBlock = true;
    reasons.push('Anonymizer or Tor proxy header detected');
  }

  const viaHeader = String(req.headers['via'] || '').toLowerCase();
  if (/\b(squid|privoxy|tor|tinyproxy|3proxy|polipo|ccproxy|vpn|proxy)\b/i.test(viaHeader)) {
    hardBlock = true;
    reasons.push('HTTP proxy hop detected in Via header');
  }

  const forwardedHeader = String(req.headers['forwarded'] || '').toLowerCase();
  if (
    forwardedHeader &&
    (/for=["']?unknown/i.test(forwardedHeader) || /for=["']?_hidden/i.test(forwardedHeader))
  ) {
    softFlag = true;
    reasons.push('Obfuscated Forwarded header detected');
  }

  // Cloud Run / reverse proxies normally add 1-2 public IPs; >= 4 public hops indicates a proxy chain
  const uniquePublicHops = Array.from(new Set(publicHops));
  if (uniquePublicHops.length >= 4) {
    hardBlock = true;
    reasons.push('Multi-hop proxy chain detected');
  }

  // 2. Automated / headless proxy emulation check
  if (telemetry.webdriver === true) {
    hardBlock = true;
    reasons.push('Automated headless browser emulation is blocked');
  }

  // 3. Spoofed User-Agent vs Chromium Client Hints platform mismatch
  const ua = String(telemetry.userAgent || req.headers['user-agent'] || '');
  const uadPlat = String(telemetry.uaDataPlatform || '').trim().toLowerCase();
  if (ua && uadPlat) {
    const uaClaimsAndroid = /android/i.test(ua);
    const uaClaimsWindows = /windows nt/i.test(ua);
    const uaClaimsIos = /iphone|ipad|ipod/i.test(ua);
    if (
      (uaClaimsAndroid && (uadPlat.includes('windows') || uadPlat.includes('macos'))) ||
      (uaClaimsWindows && (uadPlat.includes('android') || uadPlat.includes('ios'))) ||
      (uaClaimsIos && (uadPlat.includes('windows') || uadPlat.includes('android')))
    ) {
      hardBlock = true;
      reasons.push('Spoofed device platform signature mismatch');
    }
  }

  // 4. Zero / impossible viewport screen geometry
  if (
    typeof telemetry.screenWidth === 'number' &&
    typeof telemetry.screenHeight === 'number' &&
    (telemetry.screenWidth <= 0 || telemetry.screenHeight <= 0)
  ) {
    softFlag = true;
    reasons.push('Invalid screen dimensions reported');
  }

  // 5. Same IP rapidly rotating distinct hardware identities (proxy identity spoofing)
  if (hardwareCluster) {
    const now = Date.now();
    let clusterTimes = IP_CHURN_MAP.get(ipHash);
    if (!clusterTimes) {
      clusterTimes = new Map<string, number>();
      IP_CHURN_MAP.set(ipHash, clusterTimes);
    }
    for (const [cl, seenAt] of clusterTimes.entries()) {
      if (now - seenAt > CHURN_WINDOW_MS) {
        clusterTimes.delete(cl);
      }
    }
    clusterTimes.set(hardwareCluster, now);
    if (clusterTimes.size >= 5) {
      hardBlock = true;
      reasons.push('Excessive rotating device identities from this network');
    }
    if (IP_CHURN_MAP.size > 2000) {
      const oldestIp = IP_CHURN_MAP.keys().next().value;
      if (oldestIp) IP_CHURN_MAP.delete(oldestIp);
    }
  }

  const proxyStatus: ProxyStatus = hardBlock ? 'blocked' : softFlag ? 'flagged' : 'verified';
  return {
    proxyStatus,
    proxyBlocked: proxyStatus === 'blocked',
    proxyReasons: reasons
  };
}

function findExistingRecord(
  registry: DeviceIdentityRegistryDisk,
  hardwareCluster: string,
  requestedDeviceId: string
): StoredDeviceIdentityRecord | null {
  if (hardwareCluster && registry.byCluster[hardwareCluster]) {
    return registry.byCluster[hardwareCluster];
  }
  if (requestedDeviceId) {
    const mappedCluster = registry.byDeviceId[requestedDeviceId];
    if (mappedCluster && registry.byCluster[mappedCluster]) {
      return registry.byCluster[mappedCluster];
    }
  }
  return null;
}

export function registerDeviceIdentityRoutes(app: express.Application, projectRoot: string): void {
  const jsonParser = express.json({ limit: '512kb' });

  app.post('/api/device/identity-check', jsonParser, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const requestedDeviceId = sanitizeId(body.requestedDeviceId || body.deviceId, '');
    const hardwareCluster = sanitizeCluster(body.hardwareCluster);
    const telemetry = (body.telemetry || {}) as TelemetryPayload;

    const { ipHash, publicHops } = extractClientIpAndHash(req);
    const proxyEval = evaluateProxyRisk(req, ipHash, publicHops, hardwareCluster, telemetry);

    const registry = loadRegistry(projectRoot);
    const existing = findExistingRecord(registry, hardwareCluster, requestedDeviceId);

    const canonicalDeviceId =
      existing?.canonicalDeviceId ||
      requestedDeviceId ||
      `sapro_dev_${crypto.createHash('sha256').update(hardwareCluster || ipHash).digest('hex').slice(0, 12).toUpperCase()}`;

    if (existing) {
      let dirty = false;
      if (hardwareCluster && !registry.byCluster[hardwareCluster]) {
        registry.byCluster[hardwareCluster] = existing;
        dirty = true;
      }
      if (requestedDeviceId && !registry.byDeviceId[requestedDeviceId]) {
        registry.byDeviceId[requestedDeviceId] = existing.hardwareCluster || hardwareCluster;
        dirty = true;
      }
      existing.proxyStatus = proxyEval.proxyStatus;
      existing.proxyReason = proxyEval.proxyReasons[0];
      existing.ipHash = ipHash;
      existing.updatedAt = Date.now();
      if (dirty || Date.now() - (existing.updatedAt || 0) > 60_000) {
        saveRegistry(projectRoot, registry);
      }
    }

    res.json({
      ok: true,
      canonicalDeviceId,
      hardwareCluster,
      alreadyRegistered: Boolean(existing && existing.setupCompletedAt > 0),
      profile: existing
        ? {
            deviceId: existing.canonicalDeviceId,
            displayName: existing.displayName,
            realDeviceName: existing.realDeviceName,
            age: existing.age,
            photoDataUrl: existing.photoDataUrl,
            nicknameCustomized: existing.nicknameCustomized,
            setupCompletedAt: existing.setupCompletedAt,
            hardwareCluster: existing.hardwareCluster
          }
        : null,
      proxyStatus: proxyEval.proxyStatus,
      proxyBlocked: proxyEval.proxyBlocked,
      proxyReasons: proxyEval.proxyReasons
    });
  });

  app.post('/api/device/identity-register', jsonParser, (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const requestedDeviceId = sanitizeId(body.requestedDeviceId || body.deviceId, '');
    const hardwareCluster = sanitizeCluster(body.hardwareCluster);
    const displayName = String(body.displayName || '').trim().slice(0, 60);
    const realDeviceName = String(body.realDeviceName || 'Smart Device').trim().slice(0, 160);
    const rawAge = Number(body.age);
    const age =
      Number.isInteger(rawAge) && rawAge >= 5 && rawAge <= 100
        ? rawAge
        : undefined;
    const rawPhoto = typeof body.photoDataUrl === 'string' ? body.photoDataUrl.trim() : '';
    const photoDataUrl =
      rawPhoto.startsWith('data:image/') && rawPhoto.length <= 250000
        ? rawPhoto
        : undefined;
    const telemetry = (body.telemetry || {}) as TelemetryPayload;

    if (!displayName || displayName.length < 2) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_NAME',
        message: 'Please enter a valid nickname (at least 2 characters).'
      });
      return;
    }

    const { ipHash, publicHops } = extractClientIpAndHash(req);
    const proxyEval = evaluateProxyRisk(req, ipHash, publicHops, hardwareCluster, telemetry);
    if (proxyEval.proxyBlocked) {
      res.status(403).json({
        ok: false,
        error: 'PROXY_BLOCKED',
        proxyStatus: proxyEval.proxyStatus,
        proxyReasons: proxyEval.proxyReasons,
        message: proxyEval.proxyReasons[0] || 'Proxy or VPN connection is not allowed.'
      });
      return;
    }

    const registry = loadRegistry(projectRoot);
    const existing = findExistingRecord(registry, hardwareCluster, requestedDeviceId);
    const now = Date.now();

    const canonicalDeviceId =
      existing?.canonicalDeviceId ||
      requestedDeviceId ||
      `sapro_dev_${crypto.createHash('sha256').update(hardwareCluster || ipHash).digest('hex').slice(0, 12).toUpperCase()}`;

    const clusterKey = hardwareCluster || existing?.hardwareCluster || `id_${canonicalDeviceId}`;

    const record: StoredDeviceIdentityRecord = {
      canonicalDeviceId,
      hardwareCluster: clusterKey,
      displayName,
      realDeviceName,
      age: age ?? existing?.age,
      photoDataUrl: photoDataUrl || existing?.photoDataUrl,
      nicknameCustomized: true,
      setupCompletedAt: existing?.setupCompletedAt || now,
      ipHash,
      proxyStatus: proxyEval.proxyStatus,
      proxyReason: proxyEval.proxyReasons[0],
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };

    registry.byCluster[clusterKey] = record;
    registry.byDeviceId[canonicalDeviceId] = clusterKey;
    if (requestedDeviceId) {
      registry.byDeviceId[requestedDeviceId] = clusterKey;
    }
    saveRegistry(projectRoot, registry);

    res.json({
      ok: true,
      canonicalDeviceId,
      hardwareCluster: clusterKey,
      alreadyRegistered: true,
      profile: {
        deviceId: record.canonicalDeviceId,
        displayName: record.displayName,
        realDeviceName: record.realDeviceName,
        age: record.age,
        photoDataUrl: record.photoDataUrl,
        nicknameCustomized: record.nicknameCustomized,
        setupCompletedAt: record.setupCompletedAt,
        hardwareCluster: record.hardwareCluster
      },
      proxyStatus: proxyEval.proxyStatus,
      proxyBlocked: false,
      proxyReasons: proxyEval.proxyReasons
    });
  });
}
