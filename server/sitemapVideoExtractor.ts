import type { Express, Request, Response } from 'express';
import zlib from 'node:zlib';

export type SafePublicUrlValidator = (rawUrl: string) => Promise<URL | null>;

export interface DeepExtractedMedia {
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  mediaUrl?: string;
  mediaKind?: 'hls' | 'dash' | 'video' | 'audio';
  embedUrl?: string;
  candidateStreams: Array<{
    url: string;
    kind: 'hls' | 'dash' | 'video';
    score: number;
    source: string;
  }>;
  discoveredSitemaps: string[];
}

export interface SitemapVideoEntry {
  id: string;
  pageUrl: string;
  sitemapUrl: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  lastmod?: string;
  publicationDate?: string;
  streamUrl?: string;
  streamKind: 'hls' | 'dash' | 'video' | 'embed' | 'page';
  playerLoc?: string;
  sourceHost: string;
  isDirectPlayable: boolean;
  needsResolve: boolean;
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const MAX_XML_RAW_BYTES = 4 * 1024 * 1024;
const MAX_XML_GUNZIP_BYTES = 8 * 1024 * 1024;
const MAX_HTML_SCAN_BYTES = 384 * 1024;
const MAX_REDIRECT_HOPS = 6;
const SITEMAP_FETCH_TIMEOUT_MS = 14_000;
const PAGE_PROBE_TIMEOUT_MS = 10_000;

const SITEMAP_SCAN_CACHE = new Map<
  string,
  { expiresAt: number; payload: unknown }
>();
const SITEMAP_CACHE_TTL_MS = 5 * 60 * 1000;
const SITEMAP_CACHE_MAX = 40;

export function decodeXmlAndHtmlEntities(input: string): string {
  if (!input) return '';
  let out = input.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1');
  out = out
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
  return out.replace(/\s+/g, ' ').trim();
}

function unescapeInlineJsUrl(raw: string): string {
  return decodeXmlAndHtmlEntities(raw)
    .replace(/\\\//g, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/\\u002F/gi, '/')
    .replace(/\\x26/gi, '&')
    .replace(/\\x2F/gi, '/')
    .trim();
}

function resolveHttpUrl(raw: string, base: URL): URL | null {
  const cleaned = unescapeInlineJsUrl(raw);
  if (!cleaned || cleaned.length > 4096) return null;
  if (/^(?:javascript|data|vbscript|blob|file):/i.test(cleaned)) return null;
  try {
    const resolved = new URL(cleaned, base);
    if (resolved.protocol !== 'https:' && resolved.protocol !== 'http:') return null;
    return resolved;
  } catch {
    return null;
  }
}

function parseIsoDurationSeconds(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw < 86400 * 7) {
    return Math.round(raw);
  }
  const str = String(raw || '').trim();
  if (!str) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(str)) {
    const n = Math.round(Number(str));
    return n > 0 && n < 86400 * 7 ? n : undefined;
  }
  const iso = str.match(
    /^P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i
  );
  if (iso) {
    const h = Number(iso[1] || 0);
    const m = Number(iso[2] || 0);
    const s = Math.round(Number(iso[3] || 0));
    const total = h * 3600 + m * 60 + s;
    return total > 0 ? total : undefined;
  }
  const clock = str.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})$/);
  if (clock) {
    const h = Number(clock[1] || 0);
    const m = Number(clock[2] || 0);
    const s = Number(clock[3] || 0);
    const total = h * 3600 + m * 60 + s;
    return total > 0 ? total : undefined;
  }
  return undefined;
}

export function classifyDirectStreamUrl(
  rawUrl: string
): 'hls' | 'dash' | 'video' | 'audio' | null {
  const lower = rawUrl.toLowerCase();
  if (/\.m3u8(?:$|[?#&%])/i.test(lower)) return 'hls';
  if (/\.mpd(?:$|[?#&%])/i.test(lower)) return 'dash';
  if (/\.(?:mp4|m4v|webm|mov|mkv|ts|ogv|3gp|flv)(?:$|[?#&%])/i.test(lower)) {
    return 'video';
  }
  if (/\.(?:mp3|m4a|aac|wav|opus|flac)(?:$|[?#&%])/i.test(lower)) {
    return 'audio';
  }
  return null;
}

function isLikelyPreviewOrJunkMedia(urlStr: string): boolean {
  const lower = urlStr.toLowerCase();
  return (
    /(?:doubleclick|googlesyndication|googleadservices|adserver|vast|vmap|tracking|analytics)/i.test(
      lower
    ) ||
    /(?:\/sprite|thumbnail|thumb_?\d|preview_?loop|_preview\.|hover_?video|teaser_?gif|\/ads\/|\/promo\/|favicon|blank\.mp4)/i.test(
      lower
    )
  );
}

function scoreStreamCandidate(
  urlStr: string,
  kind: 'hls' | 'dash' | 'video',
  sourceWeight: number
): number {
  let score = sourceWeight;
  const lower = urlStr.toLowerCase();
  if (kind === 'hls') score += 45;
  else if (kind === 'video') score += 38;
  else if (kind === 'dash') score += 25;

  if (/(?:master|playlist|index|manifest)\.m3u8/i.test(lower)) score += 22;
  if (/(?:1080|720|hd|high|source|original)/i.test(lower)) score += 12;
  if (/(?:240|144|low|mobile|preview|trailer|sample|thumb)/i.test(lower)) score -= 24;
  if (isLikelyPreviewOrJunkMedia(lower)) score -= 90;
  return score;
}

function inferTitleFromUrl(urlStr: string): string {
  try {
    const u = new URL(urlStr);
    const parts = u.pathname
      .split('/')
      .map((p) => p.trim())
      .filter(Boolean);
    const last = parts[parts.length - 1] || u.hostname;
    const stripped = decodeURIComponent(last)
      .replace(/\.(html?|php|aspx?|xml|mp4|m3u8|mpd|webm|mov|mkv)$/i, '')
      .replace(/[-_+]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!stripped || stripped.length < 2) {
      return u.hostname;
    }
    return stripped.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 140);
  } catch {
    return 'Extracted Video';
  }
}

async function readBoundedBuffer(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number
): Promise<Buffer> {
  if (!body) return Buffer.alloc(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (total >= maxBytes) break;
    }
  } catch {
    // ignore stream abort
  } finally {
    try {
      await reader.cancel();
    } catch {}
  }
  return Buffer.concat(chunks);
}

async function fetchPublicDocumentWithRedirects(
  initialUrl: URL,
  assertSafePublicHttpUrl: SafePublicUrlValidator,
  options: {
    headers?: Record<string, string>;
    timeoutMs?: number;
    maxBytes?: number;
    signal?: AbortSignal;
  }
): Promise<{
  status: number;
  finalUrl: URL;
  contentType: string;
  buffer: Buffer;
  text: string;
} | null> {
  const timeoutMs = options.timeoutMs ?? SITEMAP_FETCH_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? MAX_XML_RAW_BYTES;
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const hopCtrl = new AbortController();
    const onAbort = () => hopCtrl.abort();
    if (options.signal?.aborted) return null;
    options.signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => hopCtrl.abort(), timeoutMs);

    let resp: globalThis.Response;
    try {
      resp = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': BROWSER_UA,
          Accept:
            'application/xml,text/xml,application/rss+xml,application/atom+xml,text/html,application/xhtml+xml,*/*;q=0.8',
          ...(options.headers || {})
        },
        signal: hopCtrl.signal
      });
    } catch {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', onAbort);
      return null;
    }
    clearTimeout(timer);

    if (resp.status >= 300 && resp.status < 400) {
      options.signal?.removeEventListener('abort', onAbort);
      const location = resp.headers.get('location');
      try {
        await resp.body?.cancel();
      } catch {}
      if (!location) return null;
      let nextUrlStr: string;
      try {
        nextUrlStr = new URL(location, currentUrl).toString();
      } catch {
        return null;
      }
      const safeNext = await assertSafePublicHttpUrl(nextUrlStr);
      if (!safeNext) return null;
      currentUrl = safeNext;
      continue;
    }

    // Retry once on 403/401 with same-origin Referer
    if (
      (resp.status === 403 || resp.status === 401) &&
      !options.headers?.Referer &&
      !options.signal?.aborted
    ) {
      try {
        await resp.body?.cancel();
      } catch {}
      options.signal?.removeEventListener('abort', onAbort);
      const retryCtrl = new AbortController();
      const onRetryAbort = () => retryCtrl.abort();
      options.signal?.addEventListener('abort', onRetryAbort, { once: true });
      const retryTimer = setTimeout(() => retryCtrl.abort(), timeoutMs);
      try {
        resp = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': BROWSER_UA,
            Accept:
              'application/xml,text/xml,application/rss+xml,text/html,*/*;q=0.8',
            Referer: `${currentUrl.origin}/`,
            Origin: currentUrl.origin,
            ...(options.headers || {})
          },
          signal: retryCtrl.signal
        });
      } catch {
        clearTimeout(retryTimer);
        options.signal?.removeEventListener('abort', onRetryAbort);
        return null;
      }
      clearTimeout(retryTimer);
      options.signal?.removeEventListener('abort', onRetryAbort);
    } else {
      options.signal?.removeEventListener('abort', onAbort);
    }

    let buffer = await readBoundedBuffer(resp.body, maxBytes);
    // Safely decompress gzipped sitemaps (.xml.gz) with strict output cap
    const isGzipMagic =
      buffer.byteLength >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
    if (isGzipMagic) {
      try {
        buffer = zlib.gunzipSync(buffer, { maxOutputLength: MAX_XML_GUNZIP_BYTES });
      } catch {
        // fallback as raw
      }
    }

    return {
      status: resp.status,
      finalUrl: currentUrl,
      contentType: (resp.headers.get('content-type') || '').toLowerCase(),
      buffer,
      text: buffer.toString('utf8')
    };
  }
  return null;
}

function collectJsonLdVideoNodes(
  node: unknown,
  out: Array<Record<string, unknown>>,
  depth = 0
): void {
  if (!node || depth > 8) return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdVideoNodes(item, out, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const rawType = obj['@type'];
  const types = Array.isArray(rawType)
    ? rawType.map((t) => String(t).toLowerCase())
    : rawType
    ? [String(rawType).toLowerCase()]
    : [];
  if (
    types.some((t) =>
      ['videoobject', 'movie', 'clip', 'tvepisode', 'learningresource', 'mediaobject'].includes(
        t
      )
    ) ||
    typeof obj.contentUrl === 'string'
  ) {
    out.push(obj);
  }
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object') {
      collectJsonLdVideoNodes(val, out, depth + 1);
    }
  }
}

export function deepExtractMediaFromHtml(
  html: string,
  baseUrl: URL
): DeepExtractedMedia {
  const candidates: Array<{
    url: string;
    kind: 'hls' | 'dash' | 'video';
    score: number;
    source: string;
  }> = [];
  const discoveredSitemaps: string[] = [];
  const seenStreams = new Set<string>();
  const seenSitemaps = new Set<string>();

  const addStreamCandidate = (
    rawUrl: unknown,
    source: string,
    sourceWeight: number,
    explicitKind?: 'hls' | 'dash' | 'video' | null
  ) => {
    if (typeof rawUrl !== 'string') return;
    const resolved = resolveHttpUrl(rawUrl, baseUrl);
    if (!resolved) return;
    const urlStr = resolved.toString();
    if (seenStreams.has(urlStr)) return;
    const detectedKind = explicitKind || classifyDirectStreamUrl(urlStr);
    if (!detectedKind || detectedKind === 'audio') return;
    if (isLikelyPreviewOrJunkMedia(urlStr)) return;
    seenStreams.add(urlStr);
    candidates.push({
      url: urlStr,
      kind: detectedKind,
      score: scoreStreamCandidate(urlStr, detectedKind, sourceWeight),
      source
    });
  };

  let title: string | undefined;
  let description: string | undefined;
  let thumbnailUrl: string | undefined;
  let durationSec: number | undefined;
  let embedUrl: string | undefined;

  // 1. Discover <link rel="sitemap"> tags
  const linkTags = html.match(/<link\b[^>]*>/gi) || [];
  for (const tag of linkTags) {
    if (/rel=["'][^"']*sitemap[^"']*["']/i.test(tag)) {
      const href = tag.match(/href=["']([^"']+)["']/i)?.[1];
      if (href) {
        const resolved = resolveHttpUrl(href, baseUrl);
        if (resolved && !seenSitemaps.has(resolved.toString())) {
          seenSitemaps.add(resolved.toString());
          discoveredSitemaps.push(resolved.toString());
        }
      }
    }
  }

  // 2. Parse <script type="application/ld+json"> VideoObject schemas
  const jsonLdBlocks =
    html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) ||
    [];
  for (const match of jsonLdBlocks) {
    const rawJson = (match[1] || '').trim();
    if (!rawJson || rawJson.length > 512_000) continue;
    try {
      const parsed = JSON.parse(rawJson);
      const videoNodes: Array<Record<string, unknown>> = [];
      collectJsonLdVideoNodes(parsed, videoNodes);
      for (const vn of videoNodes) {
        if (!title && typeof vn.name === 'string') {
          title = decodeXmlAndHtmlEntities(vn.name).slice(0, 180);
        }
        if (!description && typeof vn.description === 'string') {
          description = decodeXmlAndHtmlEntities(vn.description).slice(0, 280);
        }
        if (!durationSec && vn.duration) {
          durationSec = parseIsoDurationSeconds(vn.duration);
        }
        if (!thumbnailUrl) {
          const thumbRaw = Array.isArray(vn.thumbnailUrl)
            ? vn.thumbnailUrl[0]
            : typeof vn.thumbnailUrl === 'object' && vn.thumbnailUrl !== null
            ? (vn.thumbnailUrl as Record<string, unknown>).url
            : vn.thumbnailUrl;
          if (typeof thumbRaw === 'string') {
            const rt = resolveHttpUrl(thumbRaw, baseUrl);
            if (rt) thumbnailUrl = rt.toString();
          }
        }
        if (typeof vn.contentUrl === 'string') {
          const guessedKind = classifyDirectStreamUrl(vn.contentUrl) || 'video';
          addStreamCandidate(vn.contentUrl, 'jsonld:contentUrl', 95, guessedKind);
        }
        if (!embedUrl && typeof vn.embedUrl === 'string') {
          const re = resolveHttpUrl(vn.embedUrl, baseUrl);
          if (re) embedUrl = re.toString();
        }
      }
    } catch {
      // ignore malformed JSON-LD
    }
  }

  // 3. Parse <meta> OpenGraph & Twitter tags
  const metaTitle =
    html.match(/<meta[^>]+(?:property|name)=["'](?:og:title|twitter:title)["'][^>]+content=["']([^"']{1,260})["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']{1,260})["'][^>]+(?:property|name)=["'](?:og:title|twitter:title)["']/i)?.[1] ||
    html.match(/<title[^>]*>([\s\S]{1,260}?)<\/title>/i)?.[1];
  if (!title && metaTitle) {
    title = decodeXmlAndHtmlEntities(metaTitle).slice(0, 180);
  }

  const metaDesc =
    html.match(/<meta[^>]+(?:property|name)=["'](?:og:description|description)["'][^>]+content=["']([^"']{1,360})["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']{1,360})["'][^>]+(?:property|name)=["'](?:og:description|description)["']/i)?.[1];
  if (!description && metaDesc) {
    description = decodeXmlAndHtmlEntities(metaDesc).slice(0, 280);
  }

  const metaThumb =
    html.match(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image|thumbnail)["'][^>]+content=["']([^"']{1,900})["']/i)?.[1] ||
    html.match(/<meta[^>]+content=["']([^"']{1,900})["'][^>]+(?:property|name)=["'](?:og:image|twitter:image|thumbnail)["']/i)?.[1];
  if (!thumbnailUrl && metaThumb) {
    const rt = resolveHttpUrl(metaThumb, baseUrl);
    if (rt) thumbnailUrl = rt.toString();
  }

  const ogVideoMatches = [
    ...html.matchAll(
      /<meta[^>]+(?:property|name)=["'](?:og:video(?::secure_url|:url)?|twitter:player:stream)["'][^>]+content=["']([^"']{1,1200})["']/gi
    ),
    ...html.matchAll(
      /<meta[^>]+content=["']([^"']{1,1200})["'][^>]+(?:property|name)=["'](?:og:video(?::secure_url|:url)?|twitter:player:stream)["']/gi
    )
  ];
  for (const m of ogVideoMatches) {
    if (m[1]) {
      const kind = classifyDirectStreamUrl(m[1]);
      if (kind && kind !== 'audio') {
        addStreamCandidate(m[1], 'meta:og:video', 85, kind);
      } else if (!embedUrl) {
        const re = resolveHttpUrl(m[1], baseUrl);
        if (re) embedUrl = re.toString();
      }
    }
  }

  // 4. Parse HTML5 <video> and <source> tags (src, data-src, data-hls, data-mp4, poster)
  const videoTagMatches = html.matchAll(/<video\b([^>]*)>([\s\S]*?)<\/video>/gi);
  for (const vm of videoTagMatches) {
    const attrs = vm[1] || '';
    const inner = vm[2] || '';
    if (!thumbnailUrl) {
      const poster = attrs.match(/\bposter=["']([^"']+)["']/i)?.[1];
      if (poster) {
        const rp = resolveHttpUrl(poster, baseUrl);
        if (rp) thumbnailUrl = rp.toString();
      }
    }
    const attrUrls = [
      ...attrs.matchAll(/\b(?:src|data-src|data-video|data-hls|data-mp4|data-stream|data-url)=["']([^"']+)["']/gi)
    ];
    for (const am of attrUrls) {
      const kind = classifyDirectStreamUrl(am[1]) || (/hls/i.test(am[0]) ? 'hls' : 'video');
      addStreamCandidate(am[1], 'html:video', 92, kind);
    }

    const sourceTags = inner.matchAll(/<source\b([^>]*)>/gi);
    for (const st of sourceTags) {
      const sAttrs = st[1] || '';
      const srcVal =
        sAttrs.match(/\b(?:src|data-src)=["']([^"']+)["']/i)?.[1] || '';
      if (!srcVal) continue;
      const typeAttr = sAttrs.match(/\btype=["']([^"']+)["']/i)?.[1] || '';
      const kindFromType = /mpegurl/i.test(typeAttr)
        ? 'hls'
        : /dash\+xml/i.test(typeAttr)
        ? 'dash'
        : /video\//i.test(typeAttr)
        ? 'video'
        : classifyDirectStreamUrl(srcVal);
      if (kindFromType && kindFromType !== 'audio') {
        addStreamCandidate(srcVal, 'html:source', 92, kindFromType);
      }
    }
  }

  // Standalone <source> tags (outside or inside unclosed video tags)
  const looseSources = html.matchAll(/<source\b([^>]*)>/gi);
  for (const st of looseSources) {
    const sAttrs = st[1] || '';
    const srcVal = sAttrs.match(/\b(?:src|data-src)=["']([^"']+)["']/i)?.[1];
    if (!srcVal) continue;
    const typeAttr = sAttrs.match(/\btype=["']([^"']+)["']/i)?.[1] || '';
    const kind = /mpegurl/i.test(typeAttr)
      ? 'hls'
      : /dash\+xml/i.test(typeAttr)
      ? 'dash'
      : /video\//i.test(typeAttr)
      ? 'video'
      : classifyDirectStreamUrl(srcVal);
    if (kind && kind !== 'audio') {
      addStreamCandidate(srcVal, 'html:source-loose', 88, kind);
    }
  }

  // 5. Scan inline scripts, player configs, & JSON payloads for direct .m3u8 / .mpd / .mp4 / .webm URLs
  const scriptAndAttrRegex =
    /(?:https?:\\?\/\\?\/|\/\/)[^\s"'<>\\`{}()[\]]+\.(?:m3u8|mpd|mp4|webm|mov)(?:\?[^\s"'<>`{}()[\]]*)?/gi;
  let streamMatch: RegExpExecArray | null;
  let scanCap = 0;
  while ((streamMatch = scriptAndAttrRegex.exec(html)) !== null && scanCap < 120) {
    scanCap += 1;
    let candidate = streamMatch[0];
    if (candidate.startsWith('//')) {
      candidate = `${baseUrl.protocol}${candidate}`;
    }
    const cleaned = unescapeInlineJsUrl(candidate);
    const kind = classifyDirectStreamUrl(cleaned);
    if (kind && kind !== 'audio') {
      addStreamCandidate(cleaned, 'script:stream', 72, kind);
    }
  }

  // 6. Look for embedded player iframes if needed for 1-hop clean stream extraction
  if (!embedUrl) {
    const iframeMatches = html.matchAll(/<iframe\b([^>]*)>/gi);
    for (const im of iframeMatches) {
      const iAttrs = im[1] || '';
      const srcVal =
        iAttrs.match(/\b(?:src|data-src)=["']([^"']+)["']/i)?.[1] || '';
      if (!srcVal) continue;
      if (/(?:googletagmanager|doubleclick|facebook|twitter|recaptcha|analytics|ads)/i.test(srcVal)) {
        continue;
      }
      if (
        /(?:player|embed|video|watch|mediadelivery|cloudflarestream|videodelivery|vimeo|dailymotion|youtube|jwplayer|bunny|stream)/i.test(
          srcVal
        )
      ) {
        const re = resolveHttpUrl(srcVal, baseUrl);
        if (re) {
          embedUrl = re.toString();
          break;
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const top = candidates[0];

  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
    ...(durationSec ? { durationSec } : {}),
    ...(top ? { mediaUrl: top.url, mediaKind: top.kind } : {}),
    ...(embedUrl ? { embedUrl } : {}),
    candidateStreams: candidates.slice(0, 12),
    discoveredSitemaps
  };
}

interface ParsedSitemapResult {
  kind: 'sitemapindex' | 'urlset' | 'rss' | 'unknown';
  childSitemaps: Array<{ loc: string; lastmod?: string }>;
  entries: SitemapVideoEntry[];
}

function getXmlTagText(block: string, tagPattern: string): string | undefined {
  const re = new RegExp(`<(?:[a-z0-9_-]+:)?${tagPattern}\\b[^>]*>([\\s\\S]*?)<\\/(?:[a-z0-9_-]+:)?${tagPattern}>`, 'i');
  const m = block.match(re);
  if (!m?.[1]) return undefined;
  const cleaned = decodeXmlAndHtmlEntities(m[1]);
  return cleaned || undefined;
}

export function parseSitemapXmlContent(
  xml: string,
  sitemapUrl: URL
): ParsedSitemapResult {
  const childSitemaps: Array<{ loc: string; lastmod?: string }> = [];
  const entries: SitemapVideoEntry[] = [];

  if (/<sitemapindex\b/i.test(xml)) {
    const blocks = xml.matchAll(/<sitemap\b[^>]*>([\s\S]*?)<\/sitemap>/gi);
    for (const m of blocks) {
      const block = m[1] || '';
      const rawLoc = getXmlTagText(block, 'loc');
      if (!rawLoc) continue;
      const resolved = resolveHttpUrl(rawLoc, sitemapUrl);
      if (!resolved) continue;
      const lastmod = getXmlTagText(block, 'lastmod');
      childSitemaps.push({
        loc: resolved.toString(),
        ...(lastmod ? { lastmod } : {})
      });
    }
    return { kind: 'sitemapindex', childSitemaps, entries };
  }

  if (/<urlset\b/i.test(xml) || /<url\b[^>]*>[\s\S]*?<loc>/i.test(xml)) {
    const urlBlocks = xml.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi);
    let idx = 0;
    for (const m of urlBlocks) {
      const block = m[1] || '';
      const rawLoc = getXmlTagText(block, 'loc');
      const resolvedPage = rawLoc ? resolveHttpUrl(rawLoc, sitemapUrl) : null;
      const pageUrl = resolvedPage ? resolvedPage.toString() : sitemapUrl.toString();
      const lastmod = getXmlTagText(block, 'lastmod');
      const imageThumb = getXmlTagText(block, 'image:loc') || getXmlTagText(block, 'loc(?=[\\s\\S]*<\\/image:image)');
      const fallbackImageLoc = block.match(/<image:image\b[^>]*>[\s\S]*?<image:loc\b[^>]*>([\s\S]*?)<\/image:loc>/i)?.[1];
      const normalizedFallbackThumb = fallbackImageLoc
        ? resolveHttpUrl(decodeXmlAndHtmlEntities(fallbackImageLoc), sitemapUrl)?.toString()
        : imageThumb
        ? resolveHttpUrl(imageThumb, sitemapUrl)?.toString()
        : undefined;

      const videoBlocks = [...block.matchAll(/<video:video\b[^>]*>([\s\S]*?)<\/video:video>/gi)];
      if (videoBlocks.length > 0) {
        for (const vb of videoBlocks) {
          idx += 1;
          const vInner = vb[1] || '';
          const rawContentLoc = getXmlTagText(vInner, 'content_loc');
          const rawPlayerLoc = getXmlTagText(vInner, 'player_loc');
          const rawThumbLoc = getXmlTagText(vInner, 'thumbnail_loc');
          const vTitle = getXmlTagText(vInner, 'title');
          const vDesc = getXmlTagText(vInner, 'description');
          const vPubDate = getXmlTagText(vInner, 'publication_date');
          const vDuration = parseIsoDurationSeconds(getXmlTagText(vInner, 'duration'));

          const resolvedContent = rawContentLoc ? resolveHttpUrl(rawContentLoc, sitemapUrl) : null;
          const resolvedPlayer = rawPlayerLoc ? resolveHttpUrl(rawPlayerLoc, sitemapUrl) : null;
          const resolvedThumb = rawThumbLoc ? resolveHttpUrl(rawThumbLoc, sitemapUrl) : null;

          let streamUrl = resolvedContent?.toString();
          let streamKind: SitemapVideoEntry['streamKind'] = 'page';
          if (streamUrl) {
            const cKind = classifyDirectStreamUrl(streamUrl);
            streamKind = cKind && cKind !== 'audio' ? cKind : 'video';
          } else {
            const directPageKind = classifyDirectStreamUrl(pageUrl);
            if (directPageKind && directPageKind !== 'audio') {
              streamUrl = pageUrl;
              streamKind = directPageKind;
            } else if (resolvedPlayer) {
              streamKind = 'embed';
            }
          }

          entries.push({
            id: `sm_${idx}_${Math.random().toString(36).slice(2, 7)}`,
            pageUrl,
            sitemapUrl: sitemapUrl.toString(),
            title: vTitle || inferTitleFromUrl(pageUrl),
            ...(vDesc ? { description: vDesc.slice(0, 280) } : {}),
            ...(resolvedThumb?.toString() || normalizedFallbackThumb
              ? { thumbnailUrl: resolvedThumb?.toString() || normalizedFallbackThumb }
              : {}),
            ...(vDuration ? { durationSec: vDuration } : {}),
            ...(lastmod ? { lastmod } : {}),
            ...(vPubDate ? { publicationDate: vPubDate } : {}),
            ...(streamUrl ? { streamUrl } : {}),
            streamKind,
            ...(resolvedPlayer ? { playerLoc: resolvedPlayer.toString() } : {}),
            sourceHost: (resolvedPage || sitemapUrl).hostname,
            isDirectPlayable: Boolean(
              streamUrl && (streamKind === 'hls' || streamKind === 'dash' || streamKind === 'video')
            ),
            needsResolve: !(
              streamUrl && (streamKind === 'hls' || streamKind === 'dash' || streamKind === 'video')
            )
          });
        }
      } else if (resolvedPage) {
        idx += 1;
        const directPageKind = classifyDirectStreamUrl(pageUrl);
        const isDirect = Boolean(directPageKind && directPageKind !== 'audio');
        entries.push({
          id: `sm_${idx}_${Math.random().toString(36).slice(2, 7)}`,
          pageUrl,
          sitemapUrl: sitemapUrl.toString(),
          title: inferTitleFromUrl(pageUrl),
          ...(normalizedFallbackThumb ? { thumbnailUrl: normalizedFallbackThumb } : {}),
          ...(lastmod ? { lastmod } : {}),
          ...(isDirect ? { streamUrl: pageUrl } : {}),
          streamKind: isDirect && directPageKind && directPageKind !== 'audio' ? directPageKind : 'page',
          sourceHost: resolvedPage.hostname,
          isDirectPlayable: isDirect,
          needsResolve: !isDirect
        });
      }
    }
    return { kind: 'urlset', childSitemaps, entries };
  }

  // RSS / Atom video feed fallback (<item> / <entry> with <media:content> or <enclosure>)
  if (/<rss\b|<feed\b/i.test(xml)) {
    const itemBlocks = [
      ...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi),
      ...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)
    ];
    let idx = 0;
    for (const m of itemBlocks) {
      idx += 1;
      const block = m[1] || '';
      const rawLink =
        getXmlTagText(block, 'link') ||
        block.match(/<link\b[^>]+href=["']([^"']+)["']/i)?.[1];
      const resolvedPage = rawLink ? resolveHttpUrl(rawLink, sitemapUrl) : null;
      const title = getXmlTagText(block, 'title') || (resolvedPage ? inferTitleFromUrl(resolvedPage.toString()) : 'Feed Video');
      const mediaUrlRaw =
        block.match(/<media:content\b[^>]+url=["']([^"']+)["']/i)?.[1] ||
        block.match(/<enclosure\b[^>]+url=["']([^"']+)["']/i)?.[1];
      const resolvedStream = mediaUrlRaw ? resolveHttpUrl(mediaUrlRaw, sitemapUrl) : null;
      const thumbRaw =
        block.match(/<media:thumbnail\b[^>]+url=["']([^"']+)["']/i)?.[1] ||
        block.match(/<itunes:image\b[^>]+href=["']([^"']+)["']/i)?.[1];
      const resolvedThumb = thumbRaw ? resolveHttpUrl(thumbRaw, sitemapUrl) : null;
      const streamKind = resolvedStream
        ? classifyDirectStreamUrl(resolvedStream.toString()) || 'video'
        : 'page';

      entries.push({
        id: `rss_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        pageUrl: resolvedPage?.toString() || resolvedStream?.toString() || sitemapUrl.toString(),
        sitemapUrl: sitemapUrl.toString(),
        title,
        ...(resolvedThumb ? { thumbnailUrl: resolvedThumb.toString() } : {}),
        ...(resolvedStream ? { streamUrl: resolvedStream.toString() } : {}),
        streamKind: streamKind === 'audio' ? 'video' : streamKind,
        sourceHost: (resolvedPage || sitemapUrl).hostname,
        isDirectPlayable: Boolean(resolvedStream),
        needsResolve: !resolvedStream
      });
    }
    return { kind: 'rss', childSitemaps, entries };
  }

  return { kind: 'unknown', childSitemaps, entries };
}

function scoreSitemapEntryRelevance(entry: SitemapVideoEntry): number {
  let score = 0;
  if (entry.isDirectPlayable) score += 200;
  if (entry.streamKind === 'hls') score += 30;
  if (entry.streamKind === 'embed') score += 60;
  if (entry.thumbnailUrl) score += 10;
  if (entry.durationSec) score += 10;
  const lower = `${entry.pageUrl} ${entry.sitemapUrl}`.toLowerCase();
  if (/(?:video|watch|lecture|course|lesson|class|play|episode|stream|media)/i.test(lower)) {
    score += 40;
  }
  if (/(?:\/tag\/|\/category\/|\/author\/|privacy|terms|contact|about|login|signup|cart|checkout)/i.test(lower)) {
    score -= 80;
  }
  return score;
}

function scoreChildSitemapRelevance(urlStr: string): number {
  const lower = urlStr.toLowerCase();
  let score = 0;
  if (/(?:video|media|lecture|course|lesson|watch|stream|movie|episode)/i.test(lower)) {
    score += 100;
  }
  if (/(?:post|article|tutorial|class|chapter)/i.test(lower)) {
    score += 30;
  }
  if (/(?:tag|category|author|user|page-sitemap)/i.test(lower)) {
    score -= 30;
  }
  return score;
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      results[i] = await worker(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function resolveVideoFromPageOrEmbed(
  pageUrlStr: string,
  assertSafePublicHttpUrl: SafePublicUrlValidator,
  options?: { playerLoc?: string; signal?: AbortSignal }
): Promise<{
  ok: boolean;
  pageUrl: string;
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  durationSec?: number;
  streamUrl?: string;
  streamKind: 'hls' | 'dash' | 'video' | 'embed' | 'page';
  candidateStreams: DeepExtractedMedia['candidateStreams'];
  embedUrl?: string;
}> {
  const safePage = await assertSafePublicHttpUrl(pageUrlStr);
  if (!safePage) {
    return {
      ok: false,
      pageUrl: pageUrlStr,
      streamKind: 'page',
      candidateStreams: []
    };
  }

  // If URL is already a direct video stream
  const directSelfKind = classifyDirectStreamUrl(safePage.toString());
  if (directSelfKind && directSelfKind !== 'audio') {
    return {
      ok: true,
      pageUrl: safePage.toString(),
      title: inferTitleFromUrl(safePage.toString()),
      streamUrl: safePage.toString(),
      streamKind: directSelfKind,
      candidateStreams: [
        { url: safePage.toString(), kind: directSelfKind, score: 100, source: 'direct-url' }
      ]
    };
  }

  const pageDoc = await fetchPublicDocumentWithRedirects(safePage, assertSafePublicHttpUrl, {
    timeoutMs: PAGE_PROBE_TIMEOUT_MS,
    maxBytes: MAX_HTML_SCAN_BYTES,
    signal: options?.signal
  });

  if (!pageDoc) {
    return {
      ok: false,
      pageUrl: safePage.toString(),
      streamKind: 'page',
      candidateStreams: []
    };
  }

  // Check if upstream redirected directly to a video/playlist!
  const redirectedKind = classifyDirectStreamUrl(pageDoc.finalUrl.toString());
  if (
    redirectedKind &&
    redirectedKind !== 'audio'
  ) {
    return {
      ok: true,
      pageUrl: safePage.toString(),
      title: inferTitleFromUrl(pageDoc.finalUrl.toString()),
      streamUrl: pageDoc.finalUrl.toString(),
      streamKind: redirectedKind,
      candidateStreams: [
        { url: pageDoc.finalUrl.toString(), kind: redirectedKind, score: 100, source: 'redirect' }
      ]
    };
  }

  if (pageDoc.text.trimStart().startsWith('#EXTM3U')) {
    return {
      ok: true,
      pageUrl: safePage.toString(),
      title: inferTitleFromUrl(pageDoc.finalUrl.toString()),
      streamUrl: pageDoc.finalUrl.toString(),
      streamKind: 'hls',
      candidateStreams: [
        { url: pageDoc.finalUrl.toString(), kind: 'hls', score: 100, source: 'm3u8-body' }
      ]
    };
  }

  const extracted = deepExtractMediaFromHtml(pageDoc.text, pageDoc.finalUrl);

  // If no direct raw stream was in the outer page HTML, follow 1-hop into embed iframe / player_loc
  const embedTarget = extracted.embedUrl || options?.playerLoc;
  if (!extracted.mediaUrl && embedTarget) {
    const safeEmbed = await assertSafePublicHttpUrl(embedTarget);
    if (safeEmbed) {
      const embedSelfKind = classifyDirectStreamUrl(safeEmbed.toString());
      if (embedSelfKind && embedSelfKind !== 'audio') {
        extracted.mediaUrl = safeEmbed.toString();
        extracted.mediaKind = embedSelfKind;
      } else {
        const embedDoc = await fetchPublicDocumentWithRedirects(
          safeEmbed,
          assertSafePublicHttpUrl,
          {
            timeoutMs: 8500,
            maxBytes: MAX_HTML_SCAN_BYTES,
            headers: {
              Referer: `${pageDoc.finalUrl.origin}/`
            },
            signal: options?.signal
          }
        );
        if (embedDoc) {
          const embedExtracted = deepExtractMediaFromHtml(
            embedDoc.text,
            embedDoc.finalUrl
          );
          if (embedExtracted.mediaUrl && embedExtracted.mediaKind && embedExtracted.mediaKind !== 'audio') {
            extracted.mediaUrl = embedExtracted.mediaUrl;
            extracted.mediaKind = embedExtracted.mediaKind;
            extracted.candidateStreams = [
              ...embedExtracted.candidateStreams,
              ...extracted.candidateStreams
            ].slice(0, 12);
          }
          if (!extracted.thumbnailUrl && embedExtracted.thumbnailUrl) {
            extracted.thumbnailUrl = embedExtracted.thumbnailUrl;
          }
          if (!extracted.durationSec && embedExtracted.durationSec) {
            extracted.durationSec = embedExtracted.durationSec;
          }
        }
      }
    }
  }

  const finalKind: SitemapVideoEntry['streamKind'] =
    extracted.mediaUrl && extracted.mediaKind && extracted.mediaKind !== 'audio'
      ? extracted.mediaKind
      : extracted.embedUrl || options?.playerLoc
      ? 'embed'
      : 'page';

  return {
    ok: Boolean(extracted.mediaUrl || extracted.embedUrl || options?.playerLoc),
    pageUrl: pageDoc.finalUrl.toString(),
    title: extracted.title || inferTitleFromUrl(pageDoc.finalUrl.toString()),
    ...(extracted.description ? { description: extracted.description } : {}),
    ...(extracted.thumbnailUrl ? { thumbnailUrl: extracted.thumbnailUrl } : {}),
    ...(extracted.durationSec ? { durationSec: extracted.durationSec } : {}),
    ...(extracted.mediaUrl ? { streamUrl: extracted.mediaUrl } : {}),
    streamKind: finalKind,
    candidateStreams: extracted.candidateStreams,
    ...(extracted.embedUrl ? { embedUrl: extracted.embedUrl } : {})
  };
}

export function registerSitemapRoutes(
  app: Express,
  assertSafePublicHttpUrl: SafePublicUrlValidator
): void {
  // 1) SMART SITEMAP & WEBSITE VIDEO SCANNER (POST /api/sitemap/scan)
  app.post('/api/sitemap/scan', async (req: Request, res: Response) => {
    const rawInputUrl = String(req.body?.url || '').trim();
    if (!rawInputUrl || rawInputUrl.length > 2048) {
      res.status(400).json({ ok: false, error: 'Please enter a valid website or sitemap URL.' });
      return;
    }

    const normalizedInput = /^https?:\/\//i.test(rawInputUrl)
      ? rawInputUrl
      : `https://${rawInputUrl}`;

    const safeTarget = await assertSafePublicHttpUrl(normalizedInput);
    if (!safeTarget) {
      res.status(400).json({
        ok: false,
        error: 'URL rejected: only public HTTP/HTTPS websites are supported.'
      });
      return;
    }

    const maxChildSitemaps = Math.max(1, Math.min(20, Number(req.body?.maxChildSitemaps || 10)));
    const maxEntries = Math.max(20, Math.min(500, Number(req.body?.maxEntries || 250)));
    const probePages = req.body?.probePages !== false;
    const probeLimit = Math.max(0, Math.min(16, Number(req.body?.probeLimit ?? 8)));
    const cacheKey = `${safeTarget.toString()}|${maxChildSitemaps}|${maxEntries}|${probePages}|${probeLimit}`;

    const cached = SITEMAP_SCAN_CACHE.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      res.json(cached.payload);
      return;
    }

    const abortCtrl = new AbortController();
    const hardTimeout = setTimeout(() => abortCtrl.abort(), 32_000);
    req.on('close', () => abortCtrl.abort());

    try {
      const sitemapsScanned: string[] = [];
      const visitedSitemapUrls = new Set<string>();
      const collectedEntries: SitemapVideoEntry[] = [];
      const pendingSitemaps: string[] = [];

      const initialDoc = await fetchPublicDocumentWithRedirects(
        safeTarget,
        assertSafePublicHttpUrl,
        {
          timeoutMs: SITEMAP_FETCH_TIMEOUT_MS,
          maxBytes: MAX_XML_RAW_BYTES,
          signal: abortCtrl.signal
        }
      );

      if (!initialDoc) {
        res.status(502).json({
          ok: false,
          error: 'Could not reach that website or sitemap right now.'
        });
        return;
      }

      const bodyTrimmed = initialDoc.text.trimStart();
      const looksXml =
        initialDoc.contentType.includes('xml') ||
        initialDoc.contentType.includes('rss') ||
        bodyTrimmed.startsWith('<?xml') ||
        /<(?:urlset|sitemapindex|rss|feed)\b/i.test(bodyTrimmed.slice(0, 1024));

      if (looksXml) {
        visitedSitemapUrls.add(initialDoc.finalUrl.toString());
        sitemapsScanned.push(initialDoc.finalUrl.toString());
        const parsed = parseSitemapXmlContent(initialDoc.text, initialDoc.finalUrl);
        for (const child of parsed.childSitemaps) {
          if (!visitedSitemapUrls.has(child.loc)) {
            pendingSitemaps.push(child.loc);
          }
        }
        collectedEntries.push(...parsed.entries);
      } else {
        // Website homepage/page given -> discover sitemaps from HTML, robots.txt, & common endpoints + also extract any direct video on this page!
        const pageMedia = deepExtractMediaFromHtml(initialDoc.text, initialDoc.finalUrl);
        for (const sm of pageMedia.discoveredSitemaps) {
          pendingSitemaps.push(sm);
        }

        if (pageMedia.mediaUrl && pageMedia.mediaKind && pageMedia.mediaKind !== 'audio') {
          collectedEntries.push({
            id: `page_direct_${Math.random().toString(36).slice(2, 8)}`,
            pageUrl: initialDoc.finalUrl.toString(),
            sitemapUrl: initialDoc.finalUrl.toString(),
            title: pageMedia.title || inferTitleFromUrl(initialDoc.finalUrl.toString()),
            ...(pageMedia.description ? { description: pageMedia.description } : {}),
            ...(pageMedia.thumbnailUrl ? { thumbnailUrl: pageMedia.thumbnailUrl } : {}),
            ...(pageMedia.durationSec ? { durationSec: pageMedia.durationSec } : {}),
            streamUrl: pageMedia.mediaUrl,
            streamKind: pageMedia.mediaKind,
            sourceHost: initialDoc.finalUrl.hostname,
            isDirectPlayable: true,
            needsResolve: false
          });
        }

        // Probe robots.txt + common sitemap URLs in parallel
        const origin = initialDoc.finalUrl.origin;
        const candidatePaths = [
          `${origin}/robots.txt`,
          `${origin}/video-sitemap.xml`,
          `${origin}/sitemap-video.xml`,
          `${origin}/sitemap_video.xml`,
          `${origin}/sitemap_index.xml`,
          `${origin}/sitemap.xml`,
          `${origin}/wp-sitemap.xml`
        ];

        await runWithConcurrency(candidatePaths, 4, async (candUrl) => {
          if (abortCtrl.signal.aborted) return;
          const safeCand = await assertSafePublicHttpUrl(candUrl);
          if (!safeCand) return;
          const doc = await fetchPublicDocumentWithRedirects(safeCand, assertSafePublicHttpUrl, {
            timeoutMs: 7500,
            maxBytes: MAX_XML_RAW_BYTES,
            signal: abortCtrl.signal
          });
          if (!doc || doc.status >= 400) return;
          if (candUrl.endsWith('/robots.txt')) {
            const lines = doc.text.split(/\r?\n/);
            for (const line of lines) {
              const smMatch = line.match(/^\s*Sitemap:\s*(\S+)/i);
              if (smMatch?.[1]) {
                const resolvedSm = resolveHttpUrl(smMatch[1], safeCand);
                if (resolvedSm) pendingSitemaps.push(resolvedSm.toString());
              }
            }
            return;
          }
          const t = doc.text.trimStart();
          if (
            t.startsWith('<?xml') ||
            /<(?:urlset|sitemapindex|rss|feed)\b/i.test(t.slice(0, 1024))
          ) {
            if (!visitedSitemapUrls.has(doc.finalUrl.toString())) {
              visitedSitemapUrls.add(doc.finalUrl.toString());
              sitemapsScanned.push(doc.finalUrl.toString());
              const parsed = parseSitemapXmlContent(doc.text, doc.finalUrl);
              for (const c of parsed.childSitemaps) {
                pendingSitemaps.push(c.loc);
              }
              collectedEntries.push(...parsed.entries);
            }
          }
        });
      }

      // Deduplicate and prioritize child sitemaps (video/lecture sitemaps first!)
      const uniquePending = Array.from(new Set(pendingSitemaps))
        .filter((u) => !visitedSitemapUrls.has(u))
        .sort((a, b) => scoreChildSitemapRelevance(b) - scoreChildSitemapRelevance(a))
        .slice(0, maxChildSitemaps);

      if (uniquePending.length > 0 && !abortCtrl.signal.aborted) {
        await runWithConcurrency(uniquePending, 4, async (childUrl) => {
          if (abortCtrl.signal.aborted || collectedEntries.length >= maxEntries * 2) return;
          const safeChild = await assertSafePublicHttpUrl(childUrl);
          if (!safeChild || visitedSitemapUrls.has(safeChild.toString())) return;
          visitedSitemapUrls.add(safeChild.toString());
          const doc = await fetchPublicDocumentWithRedirects(safeChild, assertSafePublicHttpUrl, {
            timeoutMs: SITEMAP_FETCH_TIMEOUT_MS,
            maxBytes: MAX_XML_RAW_BYTES,
            signal: abortCtrl.signal
          });
          if (!doc || doc.status >= 400) return;
          sitemapsScanned.push(doc.finalUrl.toString());
          const parsed = parseSitemapXmlContent(doc.text, doc.finalUrl);
          collectedEntries.push(...parsed.entries);
        });
      }

      // Deduplicate entries by streamUrl / pageUrl
      const dedupedMap = new Map<string, SitemapVideoEntry>();
      for (const item of collectedEntries) {
        const key = (item.streamUrl || item.pageUrl).toLowerCase();
        const existing = dedupedMap.get(key);
        if (!existing || (item.isDirectPlayable && !existing.isDirectPlayable)) {
          dedupedMap.set(key, item);
        }
      }

      let entries = Array.from(dedupedMap.values())
        .sort((a, b) => scoreSitemapEntryRelevance(b) - scoreSitemapEntryRelevance(a))
        .slice(0, maxEntries);

      // Automatically deep-extract the top page entries that don't yet have a raw streamUrl
      if (probePages && probeLimit > 0 && !abortCtrl.signal.aborted) {
        const toProbe = entries.filter((e) => e.needsResolve).slice(0, probeLimit);
        if (toProbe.length > 0) {
          await runWithConcurrency(toProbe, 4, async (entry) => {
            if (abortCtrl.signal.aborted) return;
            const resolved = await resolveVideoFromPageOrEmbed(
              entry.pageUrl,
              assertSafePublicHttpUrl,
              { playerLoc: entry.playerLoc, signal: abortCtrl.signal }
            );
            if (resolved.title && (!entry.title || entry.title === inferTitleFromUrl(entry.pageUrl))) {
              entry.title = resolved.title;
            }
            if (!entry.description && resolved.description) {
              entry.description = resolved.description;
            }
            if (!entry.thumbnailUrl && resolved.thumbnailUrl) {
              entry.thumbnailUrl = resolved.thumbnailUrl;
            }
            if (!entry.durationSec && resolved.durationSec) {
              entry.durationSec = resolved.durationSec;
            }
            if (resolved.streamUrl) {
              entry.streamUrl = resolved.streamUrl;
              entry.streamKind = resolved.streamKind;
              entry.isDirectPlayable =
                resolved.streamKind === 'hls' ||
                resolved.streamKind === 'dash' ||
                resolved.streamKind === 'video';
              entry.needsResolve = !entry.isDirectPlayable;
            } else if (resolved.embedUrl) {
              entry.playerLoc = resolved.embedUrl;
              entry.streamKind = 'embed';
            }
          });
        }
      }

      // Re-sort so newly extracted direct playable streams bubble to the top
      entries = entries.sort(
        (a, b) => scoreSitemapEntryRelevance(b) - scoreSitemapEntryRelevance(a)
      );

      const directStreamsCount = entries.filter((e) => e.isDirectPlayable).length;
      const payload = {
        ok: true,
        sourceUrl: safeTarget.toString(),
        sitemapsScanned: Array.from(new Set(sitemapsScanned)),
        totalFound: entries.length,
        directStreamsCount,
        items: entries
      };

      if (SITEMAP_SCAN_CACHE.size >= SITEMAP_CACHE_MAX) {
        const oldest = SITEMAP_SCAN_CACHE.keys().next().value;
        if (oldest) SITEMAP_SCAN_CACHE.delete(oldest);
      }
      SITEMAP_SCAN_CACHE.set(cacheKey, {
        expiresAt: Date.now() + SITEMAP_CACHE_TTL_MS,
        payload
      });

      res.json(payload);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({
          ok: false,
          error: 'Failed to scan sitemap or extract video links from that website.'
        });
      }
    } finally {
      clearTimeout(hardTimeout);
    }
  });

  // 2) ON-DEMAND DEEP STREAM EXTRACTOR FOR ANY SITEMAP PAGE OR PLAYER LINK (POST /api/sitemap/resolve)
  app.post('/api/sitemap/resolve', async (req: Request, res: Response) => {
    const rawUrl = String(req.body?.url || '').trim();
    const rawPlayerLoc = req.body?.playerLoc ? String(req.body.playerLoc).trim() : undefined;
    if (!rawUrl || rawUrl.length > 4096) {
      res.status(400).json({ ok: false, error: 'INVALID_URL' });
      return;
    }

    const safeTarget = await assertSafePublicHttpUrl(rawUrl);
    if (!safeTarget) {
      res.status(400).json({ ok: false, error: 'UNSAFE_OR_INVALID_URL' });
      return;
    }

    const abortCtrl = new AbortController();
    const timeout = setTimeout(() => abortCtrl.abort(), 14_000);
    req.on('close', () => abortCtrl.abort());

    try {
      const resolved = await resolveVideoFromPageOrEmbed(
        safeTarget.toString(),
        assertSafePublicHttpUrl,
        { playerLoc: rawPlayerLoc, signal: abortCtrl.signal }
      );
      res.json(resolved);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ ok: false, error: 'RESOLVE_FAILED' });
      }
    } finally {
      clearTimeout(timeout);
    }
  });
}
