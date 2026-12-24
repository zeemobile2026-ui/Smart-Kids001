export interface AutoDrawPoint {
  x: number;
  y: number;
}

export interface StrokeOrderResult {
  order: Float32Array;
  headPoints: AutoDrawPoint[];
  totalInk: number;
  componentCount: number;
}

export interface GlyphAutoDrawPlan {
  char: string;
  size: number;
  color: string;
  order: Float32Array;
  headPoints: AutoDrawPoint[];
  inkPixels: Uint32Array;
  inkColorR: number;
  inkColorG: number;
  inkColorB: number;
  inkAlpha: Uint8Array;
  totalInk: number;
  componentCount: number;
}

const HEAD_SAMPLES = 96;

/**
 * Pure BFS-based handwriting order generator for any binary glyph mask.
 * Finds connected ink components, orders them naturally left-to-right, and assigns
 * every ink pixel a smooth continuous reveal order in [0, 1] (-1 for empty pixels).
 * Also samples smooth head coordinates along the drawing path for the animated pen nib.
 */
export function computeStrokeOrder(
  mask: Uint8Array,
  width: number,
  height: number,
): StrokeOrderResult {
  const totalPixels = width * height;
  const order = new Float32Array(totalPixels);
  order.fill(-1);

  const visited = new Uint8Array(totalPixels);
  const components: Array<{ pixels: number[]; minX: number; minY: number }> = [];

  // 8-neighborhood offsets
  const dx = [-1, 0, 1, -1, 1, -1, 0, 1];
  const dy = [-1, -1, -1, 0, 0, 1, 1, 1];

  // 1. Discover connected components
  const queue = new Int32Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    if (mask[i] === 0 || visited[i] === 1) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;

    const pixels: number[] = [];
    let minX = width;
    let minY = height;

    while (head < tail) {
      const curr = queue[head++];
      pixels.push(curr);
      const cx = curr % width;
      const cy = (curr - cx) / width;
      if (cx < minX) minX = cx;
      if (cy < minY) minY = cy;

      for (let d = 0; d < 8; d++) {
        const nx = cx + dx[d];
        const ny = cy + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const ni = ny * width + nx;
        if (mask[ni] === 1 && visited[ni] === 0) {
          visited[ni] = 1;
          queue[tail++] = ni;
        }
      }
    }

    components.push({ pixels, minX, minY });
  }

  if (components.length === 0) {
    return { order, headPoints: [], totalInk: 0, componentCount: 0 };
  }

  // Filter out stray 1-2px noise if larger components exist
  const maxSize = components.reduce((m, c) => Math.max(m, c.pixels.length), 0);
  const minKeep = Math.max(1, Math.min(4, Math.floor(maxSize * 0.005)));
  const activeComponents = components.filter((c) => c.pixels.length >= minKeep);

  // Sort components naturally: primary left-to-right, tie-break top-to-bottom
  activeComponents.sort((a, b) => {
    const xDiff = a.minX - b.minX;
    if (Math.abs(xDiff) > width * 0.08) return xDiff;
    return a.minY - b.minY;
  });

  // 2. For each component, run BFS wave from its natural Khmer starting head
  const seenInWave = new Uint8Array(totalPixels);
  const orderedAll: number[] = [];

  for (const comp of activeComponents) {
    // Pick starting pixel near the bottom-left / lower-left head loop of the component
    // (matches how Khmer consonants like ក ខ គ ច ប ព ម យ ល វ ស ហ អ begin)
    let minX = width;
    let maxY = 0;
    let minY = height;
    for (const p of comp.pixels) {
      const px = p % width;
      const py = (p - px) / width;
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const targetY = minY + (maxY - minY) * 0.72;
    let startPixel = comp.pixels[0];
    let bestScore = Number.POSITIVE_INFINITY;
    for (const p of comp.pixels) {
      const px = p % width;
      const py = (p - px) / width;
      const score = (px - minX) * 1.4 + Math.abs(py - targetY) * 0.65;
      if (score < bestScore) {
        bestScore = score;
        startPixel = p;
      }
    }

    let head = 0;
    let tail = 0;
    queue[tail++] = startPixel;
    seenInWave[startPixel] = 1;

    while (head < tail) {
      const curr = queue[head++];
      orderedAll.push(curr);
      const cx = curr % width;
      const cy = (curr - cx) / width;

      for (let d = 0; d < 8; d++) {
        const nx = cx + dx[d];
        const ny = cy + dy[d];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const ni = ny * width + nx;
        if (mask[ni] === 1 && seenInWave[ni] === 0) {
          seenInWave[ni] = 1;
          queue[tail++] = ni;
        }
      }
    }
  }

  const totalInk = orderedAll.length;
  if (totalInk === 0) {
    return { order, headPoints: [], totalInk: 0, componentCount: 0 };
  }

  const denom = Math.max(1, totalInk - 1);
  for (let idx = 0; idx < totalInk; idx++) {
    order[orderedAll[idx]] = idx / denom;
  }

  // 3. Build smooth head path points by averaging small windows along orderedAll
  const headPoints: AutoDrawPoint[] = [];
  const windowSize = Math.max(4, Math.floor(totalInk / HEAD_SAMPLES));
  for (let s = 0; s < HEAD_SAMPLES; s++) {
    const center = Math.min(totalInk - 1, Math.floor((s / Math.max(1, HEAD_SAMPLES - 1)) * (totalInk - 1)));
    const start = Math.max(0, center - Math.floor(windowSize / 2));
    const end = Math.min(totalInk, center + Math.ceil(windowSize / 2));
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    for (let k = start; k < end; k++) {
      const p = orderedAll[k];
      const px = p % width;
      const py = (p - px) / width;
      sumX += px;
      sumY += py;
      count++;
    }
    headPoints.push({
      x: count > 0 ? sumX / count : 0,
      y: count > 0 ? sumY / count : 0,
    });
  }

  // Gentle 2-pass smoothing on headPoints so the pencil glides fluidly around curves
  let smoothed = headPoints;
  for (let pass = 0; pass < 2; pass++) {
    smoothed = smoothed.map((pt, i, arr) => {
      if (i === 0 || i === arr.length - 1) return pt;
      const prev = arr[i - 1];
      const next = arr[i + 1];
      return {
        x: prev.x * 0.25 + pt.x * 0.5 + next.x * 0.25,
        y: prev.y * 0.25 + pt.y * 0.5 + next.y * 0.25,
      };
    });
  }

  return {
    order,
    headPoints: smoothed,
    totalInk,
    componentCount: activeComponents.length,
  };
}

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 44,
      parseInt(clean[1] + clean[1], 16) || 36,
      parseInt(clean[2] + clean[2], 16) || 30,
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 220,
    parseInt(clean.slice(2, 4), 16) || 84,
    parseInt(clean.slice(4, 6), 16) || 66,
  ];
}

const planCache = new Map<string, GlyphAutoDrawPlan>();

/**
 * Renders the exact Khmer OS System glyph onto an offscreen canvas and compiles a
 * fast reusable auto-draw animation plan (cached per character + size + color).
 */
export function buildGlyphAutoDrawPlan(
  char: string,
  size: number,
  color: string,
): GlyphAutoDrawPlan | null {
  if (typeof document === 'undefined') return null;

  const cacheKey = `${char}|${size}|${color}`;
  const cached = planCache.get(cacheKey);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(size * 0.6)}px "Khmer OS System", "Noto Sans Khmer", sans-serif`;
  ctx.fillText(char, size / 2, size / 2 + size * 0.025);

  const imgData = ctx.getImageData(0, 0, size, size).data;
  const totalPixels = size * size;
  const mask = new Uint8Array(totalPixels);
  const inkAlpha = new Uint8Array(totalPixels);

  for (let i = 0; i < totalPixels; i++) {
    const a = imgData[i * 4 + 3];
    inkAlpha[i] = a;
    if (a > 36) {
      mask[i] = 1;
    }
  }

  const { order, headPoints, totalInk, componentCount } = computeStrokeOrder(mask, size, size);
  if (totalInk === 0) return null;

  // Store only active ink pixel indices for blazing fast per-frame rendering
  const inkPixels = new Uint32Array(totalInk);
  let cursor = 0;
  for (let i = 0; i < totalPixels; i++) {
    if (order[i] >= 0) {
      inkPixels[cursor++] = i;
    }
  }

  const [inkColorR, inkColorG, inkColorB] = parseHexColor(color);
  const plan: GlyphAutoDrawPlan = {
    char,
    size,
    color,
    order,
    headPoints,
    inkPixels: inkPixels.subarray(0, cursor),
    inkColorR,
    inkColorG,
    inkColorB,
    inkAlpha,
    totalInk: cursor,
    componentCount,
  };

  planCache.set(cacheKey, plan);
  return plan;
}

/**
 * Sample the smooth animated pencil tip position for progress t in [0, 1].
 */
export function sampleHeadPoint(plan: GlyphAutoDrawPlan, t: number): AutoDrawPoint | null {
  const pts = plan.headPoints;
  if (pts.length === 0) return null;
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (pts.length - 1);
  const idx = Math.floor(scaled);
  const nextIdx = Math.min(pts.length - 1, idx + 1);
  const frac = scaled - idx;
  return {
    x: pts[idx].x + (pts[nextIdx].x - pts[idx].x) * frac,
    y: pts[idx].y + (pts[nextIdx].y - pts[idx].y) * frac,
  };
}

/**
 * Paint all glyph pixels with order <= progress onto an ImageData buffer in < 1ms.
 */
export function paintAutoDrawFrame(
  plan: GlyphAutoDrawPlan,
  imageData: ImageData,
  progress: number,
): void {
  const data = imageData.data;
  data.fill(0);

  const clamped = Math.max(0, Math.min(1, progress));
  const { inkPixels, order, inkAlpha, inkColorR, inkColorG, inkColorB } = plan;

  for (let i = 0; i < inkPixels.length; i++) {
    const p = inkPixels[i];
    const pOrder = order[p];
    if (pOrder <= clamped) {
      const off = p * 4;
      // Soft feather at the leading brush edge for a natural ink reveal
      const edge = Math.min(1, (clamped - pOrder) * 28 + 0.35);
      data[off] = inkColorR;
      data[off + 1] = inkColorG;
      data[off + 2] = inkColorB;
      data[off + 3] = Math.min(255, Math.round(inkAlpha[p] * edge));
    }
  }
}
