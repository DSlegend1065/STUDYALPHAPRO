import {
  GEMINI_FAST_MODEL,
  getGeminiClient,
  isGeminiApiKeyAuthError,
  resolveGeminiApiKey,
  setVertexModePreference
} from './geminiConfig.ts';

export class PhotoEditorAiError extends Error {
  statusCode: number;
  code: string;

  constructor(code: string, message: string, statusCode = 502) {
    super(message);
    this.name = 'PhotoEditorAiError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export type PhotoEditAiMode = 'erase' | 'idea' | 'recolor';

export interface PhotoEditAiRequest {
  mode: PhotoEditAiMode;
  imageDataUrl: string;
  maskDataUrl?: string;
  prompt?: string;
  targetColor?: string;
}

export interface PhotoEditEraseDirective {
  strategy: 'onion_texture' | 'gradient_fill' | 'surround_sample';
  sampleDirections: Array<'left' | 'right' | 'top' | 'bottom' | 'all'>;
  featherRadiusPx: number;
  textureGrain: number;
  summary: string;
}

export interface PhotoEditIdeaDirective {
  brightnessDelta: number;
  contrastDelta: number;
  saturationDelta: number;
  hueRotateDeg: number;
  warmthDelta: number;
  vignetteStrength: number;
  tintHex: string;
  tintOpacity: number;
  eraseMaskedArea: boolean;
  overlaySvg: string;
  summary: string;
}

export interface PhotoEditRecolorDirective {
  tintOpacity: number;
  preserveLuminance: boolean;
  saturationBoost: number;
  summary: string;
}

export interface PhotoEditAiResponse {
  ok: true;
  mode: PhotoEditAiMode;
  model: string;
  erase?: PhotoEditEraseDirective;
  idea?: PhotoEditIdeaDirective;
  recolor?: PhotoEditRecolorDirective;
}

function parseDataUrl(raw: string): { mimeType: string; base64: string } {
  const trimmed = (raw || '').trim();
  const match = trimmed.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new PhotoEditorAiError(
      'INVALID_IMAGE_DATA',
      'Image must be a valid PNG, JPEG, or WebP data URL.',
      400
    );
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  if (base64.length > 14_000_000) {
    throw new PhotoEditorAiError('IMAGE_TOO_LARGE', 'Image payload is too large for editing.', 413);
  }
  return { mimeType, base64 };
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function sanitizeSafeSvg(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith('<svg')) return '';
  if (/<script|on[a-z]+\s*=|javascript:|<foreignObject|<iframe/i.test(trimmed)) return '';
  if (trimmed.length > 12_000) return '';
  return trimmed;
}

const EDIT_IMAGE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    strategy: {
      type: 'string',
      enum: ['onion_texture', 'gradient_fill', 'surround_sample']
    },
    sampleDirections: {
      type: 'array',
      items: {
        type: 'string',
        enum: ['left', 'right', 'top', 'bottom', 'all']
      }
    },
    featherRadiusPx: { type: 'number' },
    textureGrain: { type: 'number' },
    brightnessDelta: { type: 'number' },
    contrastDelta: { type: 'number' },
    saturationDelta: { type: 'number' },
    hueRotateDeg: { type: 'number' },
    warmthDelta: { type: 'number' },
    vignetteStrength: { type: 'number' },
    tintHex: { type: 'string' },
    tintOpacity: { type: 'number' },
    eraseMaskedArea: { type: 'boolean' },
    overlaySvg: { type: 'string' },
    preserveLuminance: { type: 'boolean' },
    saturationBoost: { type: 'number' }
  },
  required: ['summary']
} as const;

export async function analyzePhotoEditWithAi(
  req: PhotoEditAiRequest
): Promise<PhotoEditAiResponse> {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) {
    throw new PhotoEditorAiError(
      'GEMINI_NOT_CONFIGURED',
      'AI editing requires an active Gemini API key on the server.',
      503
    );
  }

  const baseImg = parseDataUrl(req.imageDataUrl);
  const maskImg = req.maskDataUrl ? parseDataUrl(req.maskDataUrl) : null;

  const userPrompt = (req.prompt || '').trim().slice(0, 600);
  const targetColor = (req.targetColor || '#38bdf8').trim().slice(0, 24);

  const systemInstruction = [
    'You are the image editing engine for Study Alpha Pro.',
    'You analyze an image (and an optional painted selection mask image where bright red/white pixels show the selected region) and output structured JSON editing directives.',
    'Be precise and concise.',
    req.mode === 'erase'
      ? 'MODE=erase: Examine the selected region in the mask relative to the base image. Pick strategy ("onion_texture" for patterned/textured backgrounds, "gradient_fill" for smooth gradients/sky/studio backdrops, "surround_sample" for sharp edges), sampleDirections (only sides showing clean background around the mask, or ["all"]), featherRadiusPx (3..16), and textureGrain (0..0.35).'
      : req.mode === 'recolor'
      ? `MODE=recolor: Target color is ${targetColor}. Recommend natural tintOpacity (0.18..0.68), preserveLuminance (true for realistic shading), saturationBoost (-0.2..0.4), and a short summary.`
      : 'MODE=idea: Translate the user creative editing prompt into non-destructive color/tone adjustments (brightnessDelta -0.4..0.4, contrastDelta -0.4..0.4, saturationDelta -0.7..0.7, hueRotateDeg -180..180, warmthDelta -0.4..0.4, vignetteStrength 0..0.75, tintHex hex or "", tintOpacity 0..0.55). Set eraseMaskedArea=true if user asked to remove/erase/clean an object. Only generate overlaySvg (clean <svg viewBox="0 0 1000 1000">...</svg> with no scripts) if the user explicitly requested adding text, frame, glow shape, or sticker.'
  ].join('\n');

  const inputBlocks: Array<
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'text'; text: string }
  > = [
    {
      type: 'image',
      mime_type: baseImg.mimeType,
      data: baseImg.base64
    }
  ];

  if (maskImg) {
    inputBlocks.push({
      type: 'image',
      mime_type: maskImg.mimeType,
      data: maskImg.base64
    });
  }

  inputBlocks.push({
    type: 'text',
    text:
      req.mode === 'erase'
        ? 'Image 1 is the current photo. Image 2 marks the selected region to erase cleanly. Return JSON directives to reconstruct and blend the background naturally.'
        : req.mode === 'recolor'
        ? `Recolor ${maskImg ? 'the selected masked area' : 'the photo'} cleanly toward ${targetColor}. Return JSON parameters.`
        : `User editing instruction: "${userPrompt || 'Enhance clarity and color balance'}". ${
            maskImg
              ? 'Image 2 marks the user-selected area to prioritize.'
              : 'Apply cleanly across the image.'
          } Return JSON editing parameters.`
  });

  const modelCandidates = [GEMINI_FAST_MODEL, 'gemini-helium'];
  let outputText = '';
  let modelUsed = modelCandidates[0];
  let lastError: unknown = null;

  for (const model of modelCandidates) {
    for (const forceVertex of [false, true]) {
      try {
        const ai = getGeminiClient(apiKey, forceVertex ? { forceVertex: true } : undefined);
        const interaction = await ai.interactions.create({
          model,
          input: inputBlocks,
          system_instruction: systemInstruction,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: EDIT_IMAGE_SCHEMA as unknown as Record<string, unknown>
          },
          store: false
        });
        const text = (interaction.output_text || '').trim();
        if (!text) {
          throw new Error('Empty response from Gemini editor.');
        }
        if (forceVertex) {
          setVertexModePreference(apiKey, true);
        }
        outputText = text;
        modelUsed = model;
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        if (!forceVertex && isGeminiApiKeyAuthError(err)) {
          continue;
        }
        break;
      }
    }
    if (outputText) break;
  }

  if (!outputText) {
    if (isGeminiApiKeyAuthError(lastError)) {
      throw new PhotoEditorAiError(
        'GEMINI_AUTH_ERROR',
        'Server Gemini API key is invalid or unauthorized for image analysis.',
        401
      );
    }
    throw new PhotoEditorAiError(
      'AI_EDIT_FAILED',
      lastError instanceof Error ? lastError.message : 'AI photo edit failed.',
      502
    );
  }

  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(outputText) as Record<string, unknown>;
  } catch {
    throw new PhotoEditorAiError('INVALID_AI_JSON', 'AI returned unreadable edit directives.', 502);
  }

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim().slice(0, 180)
      : 'AI edit ready';

  if (req.mode === 'erase') {
    const validStrategies = new Set(['onion_texture', 'gradient_fill', 'surround_sample']);
    const validDirs = new Set(['left', 'right', 'top', 'bottom', 'all']);
    const rawDirs = Array.isArray(parsed.sampleDirections)
      ? parsed.sampleDirections.filter(
          (d): d is 'left' | 'right' | 'top' | 'bottom' | 'all' =>
            typeof d === 'string' && validDirs.has(d)
        )
      : [];

    return {
      ok: true,
      mode: 'erase',
      model: modelUsed,
      erase: {
        strategy:
          typeof parsed.strategy === 'string' && validStrategies.has(parsed.strategy)
            ? (parsed.strategy as PhotoEditEraseDirective['strategy'])
            : 'onion_texture',
        sampleDirections: rawDirs.length > 0 ? rawDirs : ['all'],
        featherRadiusPx: Math.round(clampNum(parsed.featherRadiusPx, 2, 18, 7)),
        textureGrain: clampNum(parsed.textureGrain, 0, 0.4, 0.08),
        summary
      }
    };
  }

  if (req.mode === 'recolor') {
    return {
      ok: true,
      mode: 'recolor',
      model: modelUsed,
      recolor: {
        tintOpacity: clampNum(parsed.tintOpacity, 0.12, 0.78, 0.42),
        preserveLuminance: parsed.preserveLuminance !== false,
        saturationBoost: clampNum(parsed.saturationBoost, -0.3, 0.45, 0.1),
        summary
      }
    };
  }

  const rawHex = typeof parsed.tintHex === 'string' ? parsed.tintHex.trim() : '';
  const tintHex = /^#[0-9a-f]{6}$/i.test(rawHex) ? rawHex : '';

  return {
    ok: true,
    mode: 'idea',
    model: modelUsed,
    idea: {
      brightnessDelta: clampNum(parsed.brightnessDelta, -0.45, 0.45, 0),
      contrastDelta: clampNum(parsed.contrastDelta, -0.45, 0.45, 0),
      saturationDelta: clampNum(parsed.saturationDelta, -0.8, 0.8, 0),
      hueRotateDeg: clampNum(parsed.hueRotateDeg, -180, 180, 0),
      warmthDelta: clampNum(parsed.warmthDelta, -0.45, 0.45, 0),
      vignetteStrength: clampNum(parsed.vignetteStrength, 0, 0.85, 0),
      tintHex,
      tintOpacity: tintHex ? clampNum(parsed.tintOpacity, 0, 0.65, 0.18) : 0,
      eraseMaskedArea: Boolean(parsed.eraseMaskedArea),
      overlaySvg: sanitizeSafeSvg(parsed.overlaySvg),
      summary
    }
  };
}
