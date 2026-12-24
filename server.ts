import { GoogleGenAI } from '@google/genai';
import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const VALID_KHMER_CONSONANTS = [
  'ក', 'ខ', 'គ', 'ឃ', 'ង', 'ច', 'ឆ', 'ជ', 'ឈ', 'ញ',
  'ដ', 'ឋ', 'ឌ', 'ឍ', 'ណ', 'ត', 'ថ', 'ទ', 'ធ', 'ន',
  'ប', 'ផ', 'ព', 'ភ', 'ម', 'យ', 'រ', 'ល', 'វ', 'ស',
  'ហ', 'ឡ', 'អ',
];
const VALID_SET = new Set(VALID_KHMER_CONSONANTS);

const SERVER_MIN_CONFIDENCE = 0.62;
const SERVER_MIN_MARGIN = 0.035;

const geminiApiKey = process.env.GEMINI_API_KEY;
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      blindVisionAvailable: Boolean(ai),
      note: 'No bundled custom neural network trained on children handwriting; client uses deterministic Khmer OS System template matching with optional blind Gemini Vision check.',
    });
  });

  /**
   * STRICTLY BLIND Khmer consonant recognition endpoint.
   * Deliberately ignores any targetLetter field if a caller ever passes one,
   * and NEVER includes any expected/target letter in the vision model prompt.
   */
  app.post('/api/recognize-letter', async (req, res) => {
    try {
      const imageDataUrl = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
      const match = imageDataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        return res.status(400).json({ error: 'Invalid imageDataUrl payload.' });
      }
      if (!ai) {
        return res.status(503).json({
          error: 'Optional blind vision endpoint is not configured on this server.',
        });
      }

      const mimeType = `image/${match[1] === 'jpg' ? 'jpeg' : match[1]}`;
      const base64Data = match[2];

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are a strict blind Khmer consonant classifier. You MUST NOT guess a consonant for empty drawings, dots, single straight lines, circles, zig-zags, or scribbles. Identify strictly which of the 33 Khmer consonants is actually drawn: ' +
          VALID_KHMER_CONSONANTS.join(' '),
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text:
              'Classify this handwritten image strictly into ranked Khmer consonant candidates with calibrated scores in [0, 1]. If it looks like a scribble, line, dot, circle, or non-Khmer shape, set isValidConsonant to false and return low scores.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isValidConsonant: { type: 'boolean' },
              candidates: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    char: { type: 'string' },
                    score: { type: 'number' },
                  },
                  required: ['char', 'score'],
                },
              },
            },
            required: ['isValidConsonant', 'candidates'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        return res.status(502).json({ error: 'Empty response from blind vision classifier.' });
      }

      const parsed = JSON.parse(rawText) as {
        isValidConsonant?: boolean;
        candidates?: Array<{ char: string; score: number }>;
      };

      if (!parsed.isValidConsonant || !Array.isArray(parsed.candidates)) {
        return res.json({
          status: 'invalid',
          reason: 'not_a_consonant',
          top1: null,
          top2: null,
          margin: 0,
          candidates: [],
        });
      }

      const cleaned = parsed.candidates
        .filter((c) => typeof c?.char === 'string' && VALID_SET.has(c.char))
        .map((c) => {
          const score = Math.max(0, Math.min(1, Number(c.score) || 0));
          return {
            char: c.char,
            score,
            chamferScore: score,
            diceScore: score,
            hogScore: score,
            densityScore: score,
          };
        })
        .sort((a, b) => b.score - a.score);

      // Deduplicate keeping highest score per consonant
      const seen = new Set<string>();
      const unique = cleaned.filter((item) => {
        if (seen.has(item.char)) return false;
        seen.add(item.char);
        return true;
      });

      const top1 = unique[0] ?? null;
      const top2 = unique[1] ?? null;
      const margin = top1 && top2 ? top1.score - top2.score : top1 ? top1.score : 0;

      if (!top1 || top1.score < SERVER_MIN_CONFIDENCE || (top2 && margin < SERVER_MIN_MARGIN)) {
        return res.json({
          status: 'uncertain',
          reason: !top1 || top1.score < SERVER_MIN_CONFIDENCE ? 'low_confidence' : 'small_margin',
          top1,
          top2,
          margin,
          candidates: unique.slice(0, 5),
        });
      }

      return res.json({
        status: 'confident',
        top1,
        top2,
        margin,
        candidates: unique.slice(0, 5),
      });
    } catch (err) {
      console.error('Blind recognize-letter error:', err);
      return res.status(500).json({ error: 'Failed to classify drawing.' });
    }
  });

  // Serve long-term cache headers for static bundled packs, audio, images, and fonts
  // so browsers download everything once and never revalidate/re-download between visits.
  app.use(
    [
      '/src/assets/audio',
      '/src/assets/images',
      '/src/assets/fonts',
      '/audio-pack.bin',
      '/images-pack.bin',
      '/pwa-192x192.png',
      '/pwa-512x512.png',
      '/pwa-maskable-512x512.png',
      '/apple-touch-icon.png',
    ],
    (_req, res, next) => {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      next();
    },
  );

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // HMR is disabled in this environment; keep @vite/client style/context exports
    // intact while preventing dead WebSocket connection attempts on port 24678.
    app.get('/@vite/client', async (req, res, next) => {
      try {
        const result = await vite.transformRequest(req.originalUrl);
        if (!result?.code) return next();
        const code = result.code.replace(
          'transport.connect(createHMRHandler(handleMessage));',
          'transport.send = () => {}; transport.connect = () => {}; hmrClient.send = () => {};',
        );
        res.setHeader('Content-Type', 'application/javascript');
        res.send(code);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
            return;
          }
          if (
            filePath.endsWith('.mp3') ||
            filePath.endsWith('.jpg') ||
            filePath.endsWith('.ttf') ||
            filePath.endsWith('.png') ||
            filePath.endsWith('audio-pack.bin') ||
            filePath.endsWith('images-pack.bin')
          ) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Happy Khmer Letters server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
