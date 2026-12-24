import { KHMER_CONSONANTS } from '../data/consonants';
import type {
  BlindRecognitionResult,
  EvaluationVerdict,
  RecognitionCandidate,
} from '../types';

/**
 * Shared font metrics for BOTH the tracing guide canvas and reference templates.
 * Keeping these identical ensures deterministic alignment across all OSes/browsers.
 */
export const KHMER_GUIDE_FONT_FAMILY = '"Khmer OS System", "Noto Sans Khmer", sans-serif';
export const KHMER_GUIDE_FONT_WEIGHT = '400';
export const KHMER_GUIDE_FONT_RATIO = 0.68;
export const KHMER_GUIDE_BASELINE_Y_RATIO = 0.72;
export const KHMER_GUIDE_TEXT_BASELINE: CanvasTextBaseline = 'alphabetic';

export const MASK_SIZE = 48;
export const HOG_CELLS = 6;
export const HOG_BINS = 4; // 0, 45, 90, 135 deg (unsigned)
export const MIN_CONFIDENCE = 0.62;
export const MIN_MARGIN = 0.035;

interface FeatureTemplate {
  char: string;
  binary: Uint8Array;
  soft: Float32Array;
  distTransform: Float32Array;
  hog: Float32Array;
  inkCount: number;
  inkRatio: number;
  aspectRatio: number;
}

let fontLoadPromise: Promise<boolean> | null = null;
let templateBank: FeatureTemplate[] | null = null;
let templateBankPromise: Promise<FeatureTemplate[]> | null = null;

/**
 * Ensure Khmer OS System font is loaded before rendering tracing guides or building templates.
 */
export async function ensureKhmerFontLoaded(): Promise<boolean> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return false;
  }
  if (!fontLoadPromise) {
    fontLoadPromise = (async () => {
      try {
        await Promise.all([
          document.fonts.load(`${KHMER_GUIDE_FONT_WEIGHT} 180px "Khmer OS System"`),
          document.fonts.load(`${KHMER_GUIDE_FONT_WEIGHT} 48px "Khmer OS System"`),
        ]);
        await document.fonts.ready;
        return document.fonts.check(`${KHMER_GUIDE_FONT_WEIGHT} 48px "Khmer OS System"`);
      } catch {
        return false;
      }
    })();
  }
  return fontLoadPromise;
}

/**
 * Fast two-pass 2D Manhattan/Chamfer distance transform on a binary mask (1 = ink, 0 = background).
 * Produces distance in pixels from every pixel to the nearest ink pixel.
 */
function computeDistanceTransform(binary: Uint8Array, size: number): Float32Array {
  const INF = size * 4;
  const dt = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    dt[i] = binary[i] ? 0 : INF;
  }
  const diag = 1.41421356;
  // Forward pass
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      let v = dt[idx];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, dt[idx - 1] + 1);
      if (y > 0) {
        v = Math.min(v, dt[idx - size] + 1);
        if (x > 0) v = Math.min(v, dt[idx - size - 1] + diag);
        if (x < size - 1) v = Math.min(v, dt[idx - size + 1] + diag);
      }
      dt[idx] = v;
    }
  }
  // Backward pass
  for (let y = size - 1; y >= 0; y--) {
    for (let x = size - 1; x >= 0; x--) {
      const idx = y * size + x;
      let v = dt[idx];
      if (v === 0) continue;
      if (x < size - 1) v = Math.min(v, dt[idx + 1] + 1);
      if (y < size - 1) {
        v = Math.min(v, dt[idx + size] + 1);
        if (x > 0) v = Math.min(v, dt[idx + size - 1] + diag);
        if (x < size - 1) v = Math.min(v, dt[idx + size + 1] + diag);
      }
      dt[idx] = v;
    }
  }
  return dt;
}

/**
 * Gently dilate/soften a binary mask so small handwriting jitters align cleanly for Dice overlap.
 */
function computeSoftMask(binary: Uint8Array, size: number): Float32Array {
  const soft = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      if (binary[idx]) {
        soft[idx] = 1;
        continue;
      }
      let neighborMax = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= size) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= size) continue;
          if (binary[ny * size + nx]) {
            const w = dx === 0 || dy === 0 ? 0.55 : 0.35;
            if (w > neighborMax) neighborMax = w;
          }
        }
      }
      soft[idx] = neighborMax;
    }
  }
  return soft;
}

/**
 * Compute L2-normalized 6x6x4 spatial HOG (Histogram of Oriented Gradients) on the softened mask.
 */
function computeHOG(soft: Float32Array, size: number): Float32Array {
  const hist = new Float32Array(HOG_CELLS * HOG_CELLS * HOG_BINS);
  const cellSize = size / HOG_CELLS;

  for (let y = 1; y < size - 1; y++) {
    const cy = Math.min(HOG_CELLS - 1, Math.floor(y / cellSize));
    for (let x = 1; x < size - 1; x++) {
      const gx =
        -soft[(y - 1) * size + (x - 1)] +
        soft[(y - 1) * size + (x + 1)] -
        2 * soft[y * size + (x - 1)] +
        2 * soft[y * size + (x + 1)] -
        soft[(y + 1) * size + (x - 1)] +
        soft[(y + 1) * size + (x + 1)];
      const gy =
        -soft[(y - 1) * size + (x - 1)] -
        2 * soft[(y - 1) * size + x] -
        soft[(y - 1) * size + (x + 1)] +
        soft[(y + 1) * size + (x - 1)] +
        2 * soft[(y + 1) * size + x] +
        soft[(y + 1) * size + (x + 1)];

      const mag = Math.hypot(gx, gy);
      if (mag < 0.05) continue;

      let angle = Math.atan2(gy, gx);
      if (angle < 0) angle += Math.PI; // unsigned [0, PI)
      const binFloat = (angle / Math.PI) * HOG_BINS;
      const b0 = Math.floor(binFloat) % HOG_BINS;
      const b1 = (b0 + 1) % HOG_BINS;
      const frac = binFloat - Math.floor(binFloat);

      const cx = Math.min(HOG_CELLS - 1, Math.floor(x / cellSize));
      const base = (cy * HOG_CELLS + cx) * HOG_BINS;
      hist[base + b0] += mag * (1 - frac);
      hist[base + b1] += mag * frac;
    }
  }

  let normSq = 0;
  for (let i = 0; i < hist.length; i++) normSq += hist[i] * hist[i];
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < hist.length; i++) hist[i] /= norm;
  return hist;
}

/**
 * Thicken very thin child strokes slightly inside a 48x48 binary mask so stroke width matches glyph templates.
 */
function normalizeStrokeThickness(binary: Uint8Array, size: number, targetMinRatio = 0.14): Uint8Array {
  let count = 0;
  for (let i = 0; i < binary.length; i++) count += binary[i];
  const ratio = count / binary.length;
  if (ratio >= targetMinRatio || ratio === 0) return binary;

  const dilated = new Uint8Array(binary);
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const idx = y * size + x;
      if (binary[idx]) continue;
      if (binary[idx - 1] || binary[idx + 1] || binary[idx - size] || binary[idx + size]) {
        dilated[idx] = 1;
      }
    }
  }
  return dilated;
}

interface ExtractedDrawing {
  binary: Uint8Array;
  soft: Float32Array;
  distTransform: Float32Array;
  hog: Float32Array;
  inkCount: number;
  inkRatio: number;
  aspectRatio: number;
  bboxWidth: number;
  bboxHeight: number;
  rawCoverage: number;
  pngDataUrl: string;
}

function isInkPixel(r: number, g: number, b: number, a: number, transparentMode: boolean): boolean {
  if (transparentMode) {
    return a > 40;
  }
  if (a < 40) return false;
  // Detect ANY pen color against white/cream background
  const distFromWhite = Math.max(255 - r, 255 - g, 255 - b);
  return distFromWhite > 42;
}

function extractFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  transparentMode: boolean,
  isTemplate: boolean,
): ExtractedDrawing | { empty?: boolean; invalidReason?: string } {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w === 0 || h === 0) return { empty: true };

  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;

  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  let rawInk = 0;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w * 4;
    for (let x = 0; x < w; x++) {
      const i = rowOff + x * 4;
      if (isInkPixel(data[i], data[i + 1], data[i + 2], data[i + 3], transparentMode)) {
        rawInk++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || rawInk < 10) {
    return { empty: true };
  }

  const bboxW = maxX - minX + 1;
  const bboxH = maxY - minY + 1;
  const rawCoverage = rawInk / (bboxW * bboxH);
  const aspectRatio = bboxW / Math.max(1, bboxH);

  // Reject incomplete strokes, dots, single straight lines, and solid blobs when evaluating user input
  if (!isTemplate) {
    const minDim = Math.min(w, h);
    if (bboxW < minDim * 0.14 && bboxH < minDim * 0.14) {
      return { invalidReason: 'too_small' };
    }
    if (aspectRatio > 3.6 || aspectRatio < 0.28) {
      return { invalidReason: 'single_line' };
    }
    if (rawCoverage > 0.68) {
      return { invalidReason: 'solid_scribble' };
    }
    if (rawInk < 120) {
      return { invalidReason: 'too_sparse' };
    }
  }

  // Pad tight bounding box into a square preserving aspect ratio
  const side = Math.max(bboxW, bboxH);
  const pad = Math.round(side * 0.16);
  const squareSize = side + pad * 2;
  const offsetX = Math.round((squareSize - bboxW) / 2);
  const offsetY = Math.round((squareSize - bboxH) / 2);

  // High-contrast 256x256 dark-on-white PNG for optional blind vision endpoint
  const exportSize = 256;
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = exportSize;
  exportCanvas.height = exportSize;
  const eCtx = exportCanvas.getContext('2d', { willReadFrequently: true });
  if (!eCtx) return { empty: true };

  // Build clean dark-on-white square buffer first at MASK_SIZE * 2 for crisp downscaling
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = squareSize;
  tmpCanvas.height = squareSize;
  const tCtx = tmpCanvas.getContext('2d', { willReadFrequently: true });
  if (!tCtx) return { empty: true };

  const outImg = tCtx.createImageData(squareSize, squareSize);
  const od = outImg.data;
  for (let i = 0; i < od.length; i += 4) {
    od[i] = 255;
    od[i + 1] = 255;
    od[i + 2] = 255;
    od[i + 3] = 255;
  }

  for (let y = minY; y <= maxY; y++) {
    const srcRow = y * w * 4;
    const dstY = y - minY + offsetY;
    for (let x = minX; x <= maxX; x++) {
      const si = srcRow + x * 4;
      if (isInkPixel(data[si], data[si + 1], data[si + 2], data[si + 3], transparentMode)) {
        const dstX = x - minX + offsetX;
        const di = (dstY * squareSize + dstX) * 4;
        od[di] = 20;
        od[di + 1] = 20;
        od[di + 2] = 20;
        od[di + 3] = 255;
      }
    }
  }
  tCtx.putImageData(outImg, 0, 0);

  // Fill 256x256 export canvas
  eCtx.fillStyle = '#FFFFFF';
  eCtx.fillRect(0, 0, exportSize, exportSize);
  eCtx.imageSmoothingEnabled = true;
  eCtx.drawImage(tmpCanvas, 0, 0, exportSize, exportSize);

  // Resize to 48x48 normalized mask
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = MASK_SIZE;
  maskCanvas.height = MASK_SIZE;
  const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!mCtx) return { empty: true };
  mCtx.fillStyle = '#FFFFFF';
  mCtx.fillRect(0, 0, MASK_SIZE, MASK_SIZE);
  mCtx.imageSmoothingEnabled = true;
  mCtx.drawImage(tmpCanvas, 0, 0, MASK_SIZE, MASK_SIZE);

  const mData = mCtx.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
  const rawBinary = new Uint8Array(MASK_SIZE * MASK_SIZE);
  let inkCount = 0;
  for (let i = 0; i < MASK_SIZE * MASK_SIZE; i++) {
    const lum = mData[i * 4];
    if (lum < 210) {
      rawBinary[i] = 1;
      inkCount++;
    }
  }

  const binary = isTemplate ? rawBinary : normalizeStrokeThickness(rawBinary, MASK_SIZE, 0.14);
  let normCount = 0;
  for (let i = 0; i < binary.length; i++) normCount += binary[i];
  const inkRatio = normCount / binary.length;

  if (!isTemplate && (inkRatio < 0.025 || inkRatio > 0.62)) {
    return { invalidReason: inkRatio < 0.025 ? 'too_sparse' : 'solid_scribble' };
  }

  const soft = computeSoftMask(binary, MASK_SIZE);
  const distTransform = computeDistanceTransform(binary, MASK_SIZE);
  const hog = computeHOG(soft, MASK_SIZE);

  return {
    binary,
    soft,
    distTransform,
    hog,
    inkCount: normCount,
    inkRatio,
    aspectRatio,
    bboxWidth: bboxW,
    bboxHeight: bboxH,
    rawCoverage,
    pngDataUrl: isTemplate ? '' : exportCanvas.toDataURL('image/png'),
  };
}

/**
 * Render a Khmer consonant using the exact shared font constants and alphabetic baseline.
 * Also exported for verification matrix tests.
 */
export function renderConsonantToCanvas(char: string, size = 240): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#1E1A16';
  ctx.font = `${KHMER_GUIDE_FONT_WEIGHT} ${Math.round(size * KHMER_GUIDE_FONT_RATIO)}px ${KHMER_GUIDE_FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = KHMER_GUIDE_TEXT_BASELINE;
  ctx.fillText(char, size / 2, size * KHMER_GUIDE_BASELINE_Y_RATIO);
  return canvas;
}

async function getTemplateBank(): Promise<FeatureTemplate[]> {
  if (templateBank) return templateBank;
  if (!templateBankPromise) {
    templateBankPromise = (async () => {
      await ensureKhmerFontLoaded();
      const built: FeatureTemplate[] = [];
      for (const c of KHMER_CONSONANTS) {
        const canvas = renderConsonantToCanvas(c.char, 240);
        const extracted = extractFromCanvas(canvas, true, true);
        if ('binary' in extracted) {
          built.push({
            char: c.char,
            binary: extracted.binary,
            soft: extracted.soft,
            distTransform: extracted.distTransform,
            hog: extracted.hog,
            inkCount: extracted.inkCount,
            inkRatio: extracted.inkRatio,
            aspectRatio: extracted.aspectRatio,
          });
        }
      }
      templateBank = built;
      return built;
    })();
  }
  return templateBankPromise;
}

function scorePair(drawing: ExtractedDrawing, tpl: FeatureTemplate): RecognitionCandidate {
  const len = MASK_SIZE * MASK_SIZE;

  // 1. Symmetric Chamfer distance similarity
  let dSum1 = 0;
  for (let i = 0; i < len; i++) {
    if (drawing.binary[i]) dSum1 += tpl.distTransform[i];
  }
  let dSum2 = 0;
  for (let i = 0; i < len; i++) {
    if (tpl.binary[i]) dSum2 += drawing.distTransform[i];
  }
  const meanD1 = dSum1 / Math.max(1, drawing.inkCount);
  const meanD2 = dSum2 / Math.max(1, tpl.inkCount);
  const symChamfer = 0.5 * (meanD1 + meanD2);
  // Tight exponential decay distinguishes visually similar Khmer pairs (ខ/គ, ត/ថ, ប/ព, ម/យ)
  const chamferScore = Math.exp(-symChamfer / 2.6);

  // 2. Soft Dice overlap
  let inter = 0;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < len; i++) {
    const a = drawing.soft[i];
    const b = tpl.soft[i];
    inter += Math.min(a, b);
    sumA += a;
    sumB += b;
  }
  const diceScore = (2 * inter) / Math.max(1e-6, sumA + sumB);

  // 3. 6x6x4 Spatial HOG cosine similarity (both vectors already L2-normalized)
  let hogDot = 0;
  for (let i = 0; i < drawing.hog.length; i++) {
    hogDot += drawing.hog[i] * tpl.hog[i];
  }
  const hogScore = Math.max(0, Math.min(1, hogDot));

  // 4. Ink density + aspect ratio consistency
  const ratioDiff = Math.abs(Math.log(Math.max(0.2, drawing.aspectRatio) / Math.max(0.2, tpl.aspectRatio)));
  const aspectSim = Math.exp(-ratioDiff * 1.4);
  const inkDiff = Math.abs(drawing.inkRatio - tpl.inkRatio);
  const inkSim = Math.exp(-inkDiff * 4.0);
  const densityScore = 0.65 * aspectSim + 0.35 * inkSim;

  const combined =
    0.34 * chamferScore +
    0.28 * diceScore +
    0.30 * hogScore +
    0.08 * densityScore;

  return {
    char: tpl.char,
    score: Math.max(0, Math.min(1, combined)),
    chamferScore,
    diceScore,
    hogScore,
    densityScore,
  };
}

/**
 * STRICTLY BLIND (target-independent) Khmer consonant classification.
 * Notice: this function does NOT accept or reference targetLetter in any way.
 */
export async function classifyDrawingBlind(canvas: HTMLCanvasElement): Promise<BlindRecognitionResult> {
  const extracted = extractFromCanvas(canvas, true, false);
  if ('empty' in extracted && extracted.empty) {
    return {
      status: 'empty',
      top1: null,
      top2: null,
      margin: 0,
      candidates: [],
      source: 'local-blind',
    };
  }
  if ('invalidReason' in extracted && extracted.invalidReason) {
    return {
      status: 'invalid',
      reason: extracted.invalidReason,
      top1: null,
      top2: null,
      margin: 0,
      candidates: [],
      source: 'local-blind',
    };
  }

  const drawing = extracted as ExtractedDrawing;
  const templates = await getTemplateBank();

  const candidates = templates
    .map((tpl) => scorePair(drawing, tpl))
    .sort((a, b) => b.score - a.score);

  const top1 = candidates[0] ?? null;
  const top2 = candidates[1] ?? null;
  const margin = top1 && top2 ? top1.score - top2.score : 0;

  if (!top1 || top1.score < MIN_CONFIDENCE || margin < MIN_MARGIN) {
    return {
      status: 'uncertain',
      reason: !top1 || top1.score < MIN_CONFIDENCE ? 'low_confidence' : 'small_margin',
      top1,
      top2,
      margin,
      candidates: candidates.slice(0, 5),
      source: 'local-blind',
      pngDataUrl: drawing.pngDataUrl,
    };
  }

  return {
    status: 'confident',
    top1,
    top2,
    margin,
    candidates: candidates.slice(0, 5),
    source: 'local-blind',
    pngDataUrl: drawing.pngDataUrl,
  };
}

/**
 * Strictly post-hoc comparison: targetLetter is ONLY inspected AFTER blind classification finishes.
 */
export function evaluateAgainstTarget(blind: BlindRecognitionResult, targetChar: string): EvaluationVerdict {
  if (blind.status === 'empty') {
    return { kind: 'empty', targetChar };
  }
  if (blind.status !== 'confident' || !blind.top1) {
    return { kind: 'uncertain', targetChar, reason: blind.reason, blind };
  }
  if (blind.top1.char === targetChar) {
    return {
      kind: 'correct',
      recognizedChar: blind.top1.char,
      targetChar,
      confidence: blind.top1.score,
      margin: blind.margin,
      blind,
    };
  }
  return {
    kind: 'wrong',
    recognizedChar: blind.top1.char,
    targetChar,
    confidence: blind.top1.score,
    margin: blind.margin,
    blind,
  };
}

/**
 * Optional secondary blind API call.
 * NEVER sends targetChar to the backend endpoint.
 */
export async function classifyDrawingWithBlindServer(pngDataUrl: string): Promise<BlindRecognitionResult | null> {
  try {
    const resp = await fetch('/api/recognize-letter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageDataUrl: pngDataUrl }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      status: 'confident' | 'uncertain' | 'empty' | 'invalid';
      reason?: string;
      top1: RecognitionCandidate | null;
      top2: RecognitionCandidate | null;
      margin: number;
      candidates: RecognitionCandidate[];
    };
    if (!data || !Array.isArray(data.candidates)) return null;
    return {
      ...data,
      source: 'server-blind',
      pngDataUrl,
    };
  } catch {
    return null;
  }
}

export interface VerificationMatrixRow {
  target: string;
  drawn: string;
  expected: string;
  actualVerdict: string;
  detected: string | null;
  top1Score: number;
  margin: number;
  passed: boolean;
}

/**
 * Runs the required 9-row minimum verification matrix through the genuine blind recognizer
 * using rendered Khmer OS System glyphs (zero hardcoding).
 */
export async function runVerificationMatrix(): Promise<VerificationMatrixRow[]> {
  await ensureKhmerFontLoaded();
  const cases: Array<{ target: string; drawn: string; expected: string; allowUncertain?: boolean }> = [
    { target: 'ក', drawn: 'ក', expected: 'Correct' },
    { target: 'ខ', drawn: 'ក', expected: 'Wrong (ក)' },
    { target: 'ខ', drawn: 'គ', expected: 'Wrong / Uncertain', allowUncertain: true },
    { target: 'គ', drawn: 'ខ', expected: 'Wrong (ខ)' },
    { target: 'ង', drawn: 'ក', expected: 'Wrong (ក)' },
    { target: 'ច', drawn: 'ឆ', expected: 'Wrong (ឆ)' },
    { target: 'ត', drawn: 'ថ', expected: 'Wrong / Uncertain', allowUncertain: true },
    { target: 'ប', drawn: 'ព', expected: 'Wrong (ព)' },
    { target: 'ម', drawn: 'យ', expected: 'Wrong (យ)' },
  ];

  const rows: VerificationMatrixRow[] = [];
  for (const tc of cases) {
    const canvas = renderConsonantToCanvas(tc.drawn, 260);
    const blind = await classifyDrawingBlind(canvas);
    const verdict = evaluateAgainstTarget(blind, tc.target);
    let passed = false;
    if (tc.expected === 'Correct') {
      passed = verdict.kind === 'correct';
    } else if (tc.allowUncertain) {
      passed = verdict.kind === 'wrong' || verdict.kind === 'uncertain';
    } else {
      passed = verdict.kind === 'wrong' && verdict.recognizedChar === tc.drawn;
    }

    rows.push({
      target: tc.target,
      drawn: tc.drawn,
      expected: tc.expected,
      actualVerdict: verdict.kind,
      detected: blind.top1?.char ?? null,
      top1Score: Number((blind.top1?.score ?? 0).toFixed(3)),
      margin: Number(blind.margin.toFixed(3)),
      passed,
    });
  }
  return rows;
}
