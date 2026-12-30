import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_ORIGIN = 'https://studyalphapro.wasmer.app';

const AARAMBH_BUILTIN_SUBJECT_IDS = new Set([
  'next_chapter_talks',
  'marathon',
  'hindi',
  'hindi_a',
  'hindi_b',
  'english',
  'it_ai_doubt_test',
  'nt_test',
  'ai',
  'it',
  'science',
  'physics',
  'chemistry',
  'biology',
  'math',
  'maths',
  'sst',
  'social',
  'social_science',
  'sanskrit'
]);

const NON_VIDEO_SUBFOLDERS = new Set([
  'notes',
  'dpp',
  'acp',
  'module',
  'qna',
  'online_mcq',
  'sample_papers',
  'photos',
  'test'
]);

const SUBJECT_COVER_PATHS = {
  science: '/covers/nt/aarambh_science.jpg',
  physics: '/covers/nt/aarambh_science.jpg',
  chemistry: '/covers/nt/aarambh_science.jpg',
  biology: '/covers/nt/aarambh_science.jpg',
  math: '/covers/nt/aarambh_math.jpg',
  maths: '/covers/nt/aarambh_math.jpg',
  sst: '/covers/nt/aarambh_sst.jpg',
  english: '/covers/nt/aarambh_english.jpg',
  hindi: '/covers/nt/aarambh_hindi.jpg',
  sanskrit: '/covers/nt/aarambh_sanskrit.jpg',
  it: '/covers/nt/aarambh_it_ai_doubt_test.jpg',
  ai: '/covers/nt/aarambh_it_ai_doubt_test.jpg',
  it_ai_doubt_test: '/covers/nt/aarambh_it_ai_doubt_test.jpg',
  nt_test: '/covers/nt/aarambh_nt_test.jpg',
  abhay_science: '/covers/nt/abhay_science.jpg',
  abhay_math: '/covers/nt/abhay_math.jpg',
  abhay_sst: '/covers/nt/abhay_sst.jpg',
  abhay_english: '/covers/nt/abhay_english.jpg',
  abhay_hindi: '/covers/nt/abhay_hindi.jpg',
  abhay_sanskrit: '/covers/nt/abhay_sanskrit.jpg',
  abhay_it: '/covers/nt/abhay_it.jpg'
};

function escapeXml(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeFirestoreValue(val) {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const obj = {};
    for (const [k, v] of Object.entries(fields)) {
      obj[k] = decodeFirestoreValue(v);
    }
    return obj;
  }
  return undefined;
}

function decodeFirestoreFields(fields) {
  const out = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function readStr(data, key) {
  const val = data?.[key];
  return typeof val === 'string' ? val.trim() : '';
}

function extractYtId(rawUrl) {
  if (!rawUrl) return '';
  const match = rawUrl.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  return match ? match[1] : '';
}

function extractDriveId(rawUrl) {
  if (!rawUrl || !/drive\.google\.com|docs\.google\.com/i.test(rawUrl)) return '';
  const match =
    rawUrl.match(/\/file\/d\/([a-zA-Z0-9_-]{15,})/) ||
    rawUrl.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  return match ? match[1] : '';
}

export async function generateStaticLecturesSitemap() {
  const publicOut = path.join(ROOT_DIR, 'public', 'lectures-sitemap.xml');
  const distDir = path.join(ROOT_DIR, 'dist');

  const cfgPath = path.join(ROOT_DIR, 'firebase-applet-config.json');
  if (!fs.existsSync(cfgPath)) {
    return 0;
  }

  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  if (!cfg?.projectId || !cfg?.apiKey || !cfg?.firestoreDatabaseId) {
    return 0;
  }

  const origin = (() => {
    const rawOrigin = String(process.env.SITEMAP_ORIGIN || process.env.APP_URL || '').trim();
    if (rawOrigin) {
      try {
        const parsed = new URL(rawOrigin);
        const host = parsed.hostname.toLowerCase();
        const isTempHost =
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host === '0.0.0.0' ||
          host.endsWith('.run.app');
        if (!isTempHost) {
          return parsed.origin;
        }
      } catch {}
    }
    return DEFAULT_ORIGIN;
  })();

  try {
    const queryUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:runQuery?key=${encodeURIComponent(
      cfg.apiKey
    )}`;
    const foldersUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      cfg.projectId
    )}/databases/${encodeURIComponent(
      cfg.firestoreDatabaseId
    )}/documents/liveMaterialsConfig/customFolders?key=${encodeURIComponent(cfg.apiKey)}`;

    const [materialsResp, foldersResp] = await Promise.all([
      fetch(queryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'studyMaterials' }],
            limit: 2400
          }
        }),
        signal: AbortSignal.timeout(5000)
      }),
      fetch(foldersUrl, { signal: AbortSignal.timeout(4000) }).catch(() => null)
    ]);

    const materialDocs = [];
    if (materialsResp.ok) {
      const json = await materialsResp.json();
      if (Array.isArray(json)) {
        for (const entry of json) {
          const docObj = entry?.document;
          if (!docObj?.fields) continue;
          const docId = String(docObj.name || '').split('/').pop() || '';
          materialDocs.push({ docId, data: decodeFirestoreFields(docObj.fields) });
        }
      }
    }

    const folderParentMap = new Map();
    if (foldersResp && foldersResp.ok) {
      const fJson = await foldersResp.json();
      const decoded = decodeFirestoreFields(fJson?.fields);
      if (Array.isArray(decoded?.folders)) {
        for (const cf of decoded.folders) {
          const id = readStr(cf, 'id');
          const parentId = readStr(cf, 'parentId').toLowerCase();
          if (id && parentId) folderParentMap.set(id.toLowerCase(), parentId);
        }
      }
    }

    const resolveBatch = (subjectId) => {
      const lower = subjectId.trim().toLowerCase();
      if (!lower) return null;
      if (lower.startsWith('abhay_')) return 'Abhay';
      if (
        lower.startsWith('udaan_') ||
        lower.startsWith('p45_') ||
        lower === 'mps' ||
        lower === 'mps_works'
      ) {
        return null;
      }
      if (AARAMBH_BUILTIN_SUBJECT_IDS.has(lower)) return 'Aarambh';

      let cursor = lower;
      const visited = new Set();
      while (cursor && !visited.has(cursor)) {
        visited.add(cursor);
        const parent = folderParentMap.get(cursor);
        if (!parent) break;
        if (parent === 'abhay_26') return 'Abhay';
        if (parent === 'aarambh') return 'Aarambh';
        if (parent === 'udaan_10' || parent === 'project_45' || parent === 'pw') return null;
        cursor = parent;
      }
      return null;
    };

    const seenIds = new Set();
    const lectures = [];

    for (const { docId, data } of materialDocs) {
      const id = (readStr(data, 'id') || docId).trim();
      if (!id || seenIds.has(id)) continue;
      if (data?.isDeleted === true || data?.deleted === true) continue;

      const subjectId = readStr(data, 'subjectId');
      const batch = resolveBatch(subjectId);
      if (!batch) continue;

      const rawType = readStr(data, 'type').toLowerCase();
      const rawSub = readStr(data, 'subFolderId').toLowerCase();
      const rawUrl = readStr(data, 'driveUrl') || readStr(data, 'pdfUrl');
      if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) continue;

      const ytId = extractYtId(rawUrl);
      const isDirectVideoFile = /\.(mp4|m4v|webm|mov|m3u8)(?:[?#]|$)/i.test(rawUrl);
      const isVideo =
        rawType === 'video' ||
        rawType === 'hls' ||
        rawSub === 'lecture' ||
        Boolean(ytId) ||
        isDirectVideoFile;
      if (!isVideo) continue;
      if (rawSub && NON_VIDEO_SUBFOLDERS.has(rawSub) && rawType !== 'video' && !isDirectVideoFile) {
        continue;
      }

      const title = (readStr(data, 'title') || 'Video Lecture').slice(0, 100);
      const chapter = readStr(data, 'chapter');
      const rawDesc = readStr(data, 'description');
      const description = (
        rawDesc ||
        `Watch ${title}${chapter ? ` (${chapter})` : ''} from ${batch} Batch on Study Alpha Pro.`
      ).slice(0, 1800);

      const rawThumb = readStr(data, 'thumbnailUrl');
      const fallbackCover =
        SUBJECT_COVER_PATHS[subjectId.toLowerCase()] ||
        (batch === 'Abhay' ? '/covers/nt/abhay_science.jpg' : '/covers/nt/aarambh_science.jpg');
      const thumbnailUrl =
        rawThumb && /^https?:\/\//i.test(rawThumb)
          ? rawThumb
          : ytId
          ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
          : fallbackCover;

      let contentLoc;
      let playerLoc;
      if (isDirectVideoFile) {
        contentLoc = rawUrl;
      } else if (ytId) {
        playerLoc = `https://www.youtube.com/embed/${ytId}`;
      } else {
        const driveId = extractDriveId(rawUrl);
        if (driveId) {
          playerLoc = `https://drive.google.com/file/d/${driveId}/preview`;
        } else {
          contentLoc = rawUrl;
        }
      }

      const rawCreated = readStr(data, 'createdAt') || readStr(data, 'updatedAt');
      const parsedDate = rawCreated ? new Date(rawCreated) : new Date();
      const pubDateIso = Number.isNaN(parsedDate.getTime())
        ? new Date().toISOString()
        : parsedDate.toISOString();

      seenIds.add(id);
      lectures.push({
        id,
        batch,
        title,
        description,
        thumbnailUrl,
        contentLoc,
        playerLoc,
        pubDateIso
      });
    }

    lectures.sort((a, b) => b.pubDateIso.localeCompare(a.pubDateIso));

    if (lectures.length === 0 && fs.existsSync(publicOut)) {
      const existingXml = fs.readFileSync(publicOut, 'utf8');
      if (existingXml.includes('<url>')) {
        if (fs.existsSync(distDir)) {
          fs.writeFileSync(path.join(distDir, 'lectures-sitemap.xml'), existingXml, 'utf8');
        }
        return 0;
      }
    }

    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
      '        xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">'
    ];

    for (const lec of lectures) {
      const pageUrl = `${origin}/lecture/${encodeURIComponent(lec.id)}`;
      const thumbUrl = /^https?:\/\//i.test(lec.thumbnailUrl)
        ? lec.thumbnailUrl
        : `${origin}${lec.thumbnailUrl.startsWith('/') ? '' : '/'}${lec.thumbnailUrl}`;
      lines.push('  <url>');
      lines.push(`    <loc>${escapeXml(pageUrl)}</loc>`);
      lines.push(`    <lastmod>${lec.pubDateIso.slice(0, 10)}</lastmod>`);
      lines.push('    <video:video>');
      lines.push(`      <video:thumbnail_loc>${escapeXml(thumbUrl)}</video:thumbnail_loc>`);
      lines.push(`      <video:title>${escapeXml(lec.title)}</video:title>`);
      lines.push(`      <video:description>${escapeXml(lec.description)}</video:description>`);
      if (lec.contentLoc) {
        lines.push(`      <video:content_loc>${escapeXml(lec.contentLoc)}</video:content_loc>`);
      } else if (lec.playerLoc) {
        lines.push(`      <video:player_loc allow_embed="yes">${escapeXml(lec.playerLoc)}</video:player_loc>`);
      }
      lines.push(`      <video:publication_date>${lec.pubDateIso}</video:publication_date>`);
      lines.push('      <video:family_friendly>yes</video:family_friendly>');
      lines.push(`      <video:category>${escapeXml(`${lec.batch} Batch`)}</video:category>`);
      lines.push('    </video:video>');
      lines.push('  </url>');
    }

    lines.push('</urlset>', '');
    const xml = lines.join('\n');

    fs.writeFileSync(publicOut, xml, 'utf8');
    if (fs.existsSync(distDir)) {
      fs.writeFileSync(path.join(distDir, 'lectures-sitemap.xml'), xml, 'utf8');
    }

    console.log(`Generated lectures-sitemap.xml with ${lectures.length} Aarambh & Abhay video lectures.`);
    return lectures.length;
  } catch (err) {
    if (fs.existsSync(publicOut)) {
      const existingXml = fs.readFileSync(publicOut, 'utf8');
      if (existingXml.includes('<url>') && fs.existsSync(distDir)) {
        fs.writeFileSync(path.join(distDir, 'lectures-sitemap.xml'), existingXml, 'utf8');
      }
    }
    return 0;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  generateStaticLecturesSitemap();
}
