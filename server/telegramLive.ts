import type { Express, Request, Response } from 'express';

const TELEGRAM_INVITE_URL = 'https://t.me/+7ZRui0Iw2aRiZDZl';
const CACHE_TTL_MS = 120_000; // 2m cache prevents Telegram rate limits
const RATE_LIMIT_BACKOFF_MS = 180_000; // 3m backoff on HTTP 429
const FAILURE_BACKOFF_MS = 30_000; // 30s retry window on transient failure
const UPSTREAM_TIMEOUT_MS = 7_500;

export interface TelegramLiveStats {
  title: string;
  inviteUrl: string;
  subscribersCount: number;
  subscribersText: string;
  unitLabel: 'Subscriber' | 'Subscribers' | 'Member' | 'Members';
  onlineCount: number | null;
  updatedAt: string;
  fetchedAtMs: number;
  source: 'telegram_live';
}

let cachedTelegramStats: TelegramLiveStats | null = null;
let rateLimitedUntilMs = 0;
let lastFailureMessage = '';
let inflightTelegramFetch: Promise<TelegramLiveStats> | null = null;

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseTelegramInteger(raw: string): number | null {
  const digits = raw.replace(/[\s,.\u00A0]/g, '').trim();
  if (!/^\d+$/.test(digits)) return null;
  const val = Number(digits);
  return Number.isFinite(val) ? val : null;
}

async function fetchLiveTelegramStats(): Promise<TelegramLiveStats> {
  if (inflightTelegramFetch) {
    return inflightTelegramFetch;
  }

  if (Date.now() < rateLimitedUntilMs) {
    if (cachedTelegramStats) return cachedTelegramStats;
    throw new Error(lastFailureMessage || 'Telegram cooldown active.');
  }

  inflightTelegramFetch = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      const resp = await fetch(TELEGRAM_INVITE_URL, {
        method: 'GET',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Cache-Control': 'no-cache'
        },
        redirect: 'follow',
        signal: controller.signal
      });

      if (resp.status === 429) {
        rateLimitedUntilMs = Date.now() + RATE_LIMIT_BACKOFF_MS;
        lastFailureMessage = 'Telegram rate limit reached. Cooling down.';
        throw new Error(lastFailureMessage);
      }

      if (!resp.ok) {
        rateLimitedUntilMs = Date.now() + FAILURE_BACKOFF_MS;
        lastFailureMessage = `Telegram responded with HTTP ${resp.status}`;
        throw new Error(lastFailureMessage);
      }

      const html = await resp.text();
      const rawTitle =
        html.match(/<div class=["']tgme_page_title["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
        html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i)?.[1] ||
        '';
      const rawExtra =
        html.match(/<div class=["']tgme_page_extra["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
        html.match(/<meta\s+property=["']og:description["']\s+content=["']([^"']+)["']/i)?.[1] ||
        '';

      const title =
        decodeHtmlEntities(rawTitle.replace(/<[^>]+>/g, '')) || 'STUDY ALPHA PRO';
      const extraText = decodeHtmlEntities(rawExtra.replace(/<[^>]+>/g, ''));

      const countMatch = extraText.match(/([\d\s,.\u00A0]+)\s*(subscriber|subscribers|member|members)/i);
      if (!countMatch?.[1]) {
        rateLimitedUntilMs = Date.now() + FAILURE_BACKOFF_MS;
        lastFailureMessage = 'Could not parse Telegram subscriber count.';
        throw new Error(lastFailureMessage);
      }

      const subscribersCount = parseTelegramInteger(countMatch[1]);
      if (subscribersCount === null) {
        rateLimitedUntilMs = Date.now() + FAILURE_BACKOFF_MS;
        lastFailureMessage = 'Invalid Telegram subscriber number.';
        throw new Error(lastFailureMessage);
      }

      const isMemberKind = /member/i.test(countMatch[2]);
      const unitLabel: TelegramLiveStats['unitLabel'] = isMemberKind
        ? subscribersCount === 1
          ? 'Member'
          : 'Members'
        : subscribersCount === 1
        ? 'Subscriber'
        : 'Subscribers';

      const onlineMatch = extraText.match(/([\d\s,.\u00A0]+)\s*online/i);
      const onlineCount = onlineMatch?.[1] ? parseTelegramInteger(onlineMatch[1]) : null;

      const now = Date.now();
      const stats: TelegramLiveStats = {
        title,
        inviteUrl: TELEGRAM_INVITE_URL,
        subscribersCount,
        subscribersText: subscribersCount.toLocaleString('en-US'),
        unitLabel,
        onlineCount,
        updatedAt: new Date(now).toISOString(),
        fetchedAtMs: now,
        source: 'telegram_live'
      };

      cachedTelegramStats = stats;
      rateLimitedUntilMs = 0;
      lastFailureMessage = '';
      return stats;
    } catch (err) {
      if (Date.now() >= rateLimitedUntilMs) {
        rateLimitedUntilMs = Date.now() + FAILURE_BACKOFF_MS;
        lastFailureMessage =
          err instanceof Error
            ? err.message
            : 'Unable to fetch Telegram subscriber count right now.';
      }
      if (cachedTelegramStats) {
        return cachedTelegramStats;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  })().finally(() => {
    inflightTelegramFetch = null;
  });

  return inflightTelegramFetch;
}

export function registerTelegramLiveRoutes(app: Express): void {
  app.options('/api/telegram/live-members', (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  });

  app.get('/api/telegram/live-members', async (_req: Request, res: Response) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    const now = Date.now();
    if (cachedTelegramStats && now - cachedTelegramStats.fetchedAtMs < CACHE_TTL_MS) {
      res.json({
        ok: true,
        ...cachedTelegramStats,
        nextRefreshMs: Math.max(1_000, cachedTelegramStats.fetchedAtMs + CACHE_TTL_MS - now)
      });
      return;
    }

    if (now < rateLimitedUntilMs && !cachedTelegramStats) {
      const retrySec = Math.max(10, Math.ceil((rateLimitedUntilMs - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(503).json({
        ok: false,
        error: 'TELEGRAM_LIVE_UNAVAILABLE',
        message: lastFailureMessage || 'Telegram cooldown active.',
        inviteUrl: TELEGRAM_INVITE_URL
      });
      return;
    }

    try {
      const stats = await fetchLiveTelegramStats();
      res.json({
        ok: true,
        ...stats,
        nextRefreshMs: Math.max(1_000, stats.fetchedAtMs + CACHE_TTL_MS - Date.now())
      });
    } catch (err) {
      const retrySec = Math.max(
        10,
        Math.ceil(Math.max(0, rateLimitedUntilMs - Date.now()) / 1000) || 60
      );
      res.setHeader('Retry-After', String(retrySec));
      res.status(503).json({
        ok: false,
        error: 'TELEGRAM_LIVE_UNAVAILABLE',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to fetch Telegram subscriber count right now.',
        inviteUrl: TELEGRAM_INVITE_URL
      });
    }
  });
}
