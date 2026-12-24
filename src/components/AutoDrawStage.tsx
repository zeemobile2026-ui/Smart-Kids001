import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Eye, Sparkles, Star } from 'lucide-react';
import {
  buildGlyphAutoDrawPlan,
  paintAutoDrawFrame,
  sampleHeadPoint,
  type AutoDrawPoint,
  type GlyphAutoDrawPlan,
} from '../lib/autoDraw';
import { audioPlayer } from '../lib/audioPlayer';
import { ensureKhmerFontLoaded } from '../lib/recognition';
import type { KhmerConsonant } from '../types';
import { ConfettiBurst } from './ConfettiBurst';
import { PhotoCard } from './PhotoCard';

type StagePhase = 'drawing' | 'holding' | 'revealed';

interface AutoDrawStageProps {
  consonant: KhmerConsonant;
  nextConsonant: KhmerConsonant;
  muted: boolean;
  onCompleteDraw: (consonant: KhmerConsonant) => void;
  onNextLetter: () => void;
  onPlayStateChange?: (label: string | null) => void;
  slowMode?: boolean;
}

const CANVAS_SIZE = 360;
const DRAW_DURATION_NORMAL_MS = 2200;
const DRAW_DURATION_SLOW_MS = 3800;
const HOLD_AFTER_DRAW_MS = 450;

function easeInOutQuad(x: number): number {
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function AutoDrawStage({
  consonant,
  nextConsonant,
  muted,
  onCompleteDraw,
  onNextLetter,
  onPlayStateChange,
  slowMode = false,
}: AutoDrawStageProps) {
  const [phase, setPhase] = useState<StagePhase>('drawing');
  const [progress, setProgress] = useState<number>(0);
  const [runId, setRunId] = useState<number>(0);
  const [penTip, setPenTip] = useState<AutoDrawPoint | null>(null);
  const [confettiKey, setConfettiKey] = useState<number>(0);

  const guideCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const activeRunRef = useRef<number>(0);
  const lastCompletedIdRef = useRef<string | null>(null);

  const clearTimers = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const drawGuideLayer = useCallback(() => {
    const canvas = guideCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Soft dashed Khmer writing lines
    ctx.save();
    ctx.strokeStyle = '#EFE6DA';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    [CANVAS_SIZE * 0.25, CANVAS_SIZE * 0.5, CANVAS_SIZE * 0.78].forEach((y) => {
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(CANVAS_SIZE - 20, y);
      ctx.stroke();
    });
    ctx.restore();

    // Subtle Khmer OS System tracing guide underneath the AI ink
    ctx.save();
    ctx.fillStyle = '#E6DCD0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${Math.round(CANVAS_SIZE * 0.6)}px "Khmer OS System", "Noto Sans Khmer", sans-serif`;
    ctx.fillText(consonant.char, CANVAS_SIZE / 2, CANVAS_SIZE / 2 + CANVAS_SIZE * 0.025);
    ctx.restore();
  }, [consonant.char]);

  const speakSequence = useCallback(
    async (mode: 'char' | 'char_word', rate = 1) => {
      if (muted || audioPlayer.isMuted()) return;
      onPlayStateChange?.(mode === 'char' ? 'play' : 'repeat');
      try {
        if (mode === 'char') {
          await audioPlayer.playClip(consonant.id, 'char', rate);
        } else {
          await audioPlayer.playSequenceCharThenWord(consonant.id, rate, rate < 1 ? 600 : 450);
        }
      } finally {
        onPlayStateChange?.(null);
      }
    },
    [consonant.id, muted, onPlayStateChange],
  );

  const revealPhotoNow = useCallback(
    (playVoice: boolean) => {
      clearTimers();
      setPenTip(null);
      setProgress(1);
      setPhase('revealed');
      setConfettiKey((k) => k + 1);

      if (lastCompletedIdRef.current !== consonant.id) {
        lastCompletedIdRef.current = consonant.id;
        onCompleteDraw(consonant);
      }

      if (playVoice && !muted && !audioPlayer.isMuted()) {
        audioPlayer.playChime('success');
        const revealRun = activeRunRef.current;
        holdTimerRef.current = window.setTimeout(() => {
          if (activeRunRef.current === revealRun && !muted && !audioPlayer.isMuted()) {
            void speakSequence('char_word', slowMode ? 0.78 : 1);
          }
        }, 220);
      }
    },
    [clearTimers, consonant, muted, onCompleteDraw, slowMode, speakSequence],
  );

  // Reset to drawing mode automatically when selecting a new letter
  useEffect(() => {
    lastCompletedIdRef.current = null;
    setPhase('drawing');
    setProgress(0);
    setPenTip(null);
    setRunId((r) => r + 1);
    return () => {
      clearTimers();
      activeRunRef.current += 1;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consonant.id]);

  // Run the smooth stroke-by-stroke AI auto-drawing animation
  useEffect(() => {
    const thisRun = ++activeRunRef.current;
    clearTimers();
    drawGuideLayer();

    const reduced = prefersReducedMotion();
    if (reduced) {
      revealPhotoNow(true);
      return;
    }

    let plan: GlyphAutoDrawPlan | null = null;
    let imgData: ImageData | null = null;

    const startAnimation = async () => {
      await ensureKhmerFontLoaded();
      if (activeRunRef.current !== thisRun) return;

      drawGuideLayer();
      const inkCanvas = inkCanvasRef.current;
      if (!inkCanvas) return;
      const ctx = inkCanvas.getContext('2d');
      if (!ctx) return;

      plan = buildGlyphAutoDrawPlan(consonant.char, CANVAS_SIZE, consonant.accentColor);
      if (!plan) {
        // Fallback: paint letter directly then reveal
        ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
        ctx.fillStyle = consonant.accentColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `bold ${Math.round(CANVAS_SIZE * 0.6)}px "Khmer OS System", "Noto Sans Khmer", sans-serif`;
        ctx.fillText(consonant.char, CANVAS_SIZE / 2, CANVAS_SIZE / 2 + CANVAS_SIZE * 0.025);
        holdTimerRef.current = window.setTimeout(() => {
          if (activeRunRef.current === thisRun) revealPhotoNow(true);
        }, 650);
        return;
      }

      imgData = ctx.createImageData(CANVAS_SIZE, CANVAS_SIZE);
      const durationMs = slowMode ? DRAW_DURATION_SLOW_MS : DRAW_DURATION_NORMAL_MS;
      const startTime = performance.now();

      // Speak letter name gently as auto-draw begins (unless muted)
      if (!muted && !audioPlayer.isMuted()) {
        void speakSequence('char', slowMode ? 0.8 : 1);
      }

      const tick = (now: number) => {
        if (activeRunRef.current !== thisRun || !plan || !imgData) return;

        const linear = Math.min(1, (now - startTime) / durationMs);
        const eased = easeInOutQuad(linear);

        paintAutoDrawFrame(plan, imgData, eased);
        ctx.putImageData(imgData, 0, 0);

        const tip = sampleHeadPoint(plan, eased);
        setPenTip(tip);
        setProgress(eased);

        if (linear < 1) {
          rafRef.current = window.requestAnimationFrame(tick);
        } else {
          // Ensure final crisp full glyph is rendered
          paintAutoDrawFrame(plan, imgData, 1);
          ctx.putImageData(imgData, 0, 0);
          setPenTip(null);
          setProgress(1);
          setPhase('holding');

          holdTimerRef.current = window.setTimeout(() => {
            if (activeRunRef.current === thisRun) {
              revealPhotoNow(true);
            }
          }, HOLD_AFTER_DRAW_MS);
        }
      };

      rafRef.current = window.requestAnimationFrame(tick);
    };

    void startAnimation();

    return () => {
      clearTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId, consonant.id]);

  const handleReplayAIDraw = () => {
    audioPlayer.unlock();
    audioPlayer.stopAll();
    clearTimers();
    setProgress(0);
    setPenTip(null);
    setPhase('drawing');
    setRunId((r) => r + 1);
  };

  const handleReplayAudio = () => {
    audioPlayer.unlock();
    void speakSequence('char_word', slowMode ? 0.75 : 1);
  };

  const handleSkipToPhoto = () => {
    audioPlayer.unlock();
    revealPhotoNow(true);
  };

  // REVEALED STATE: Drawing canvas hidden; giant letter overlaid directly ON the real photo!
  if (phase === 'revealed') {
    return (
      <div
        data-testid="autodraw-revealed"
        className="relative overflow-hidden rounded-3xl border-2 border-[#B5DAC1] bg-[#F4FBF6] p-4 shadow-sm animate-celebrate-pop md:p-5"
      >
        <ConfettiBurst key={confettiKey} active={true} />

        <div className="relative z-10 mx-auto max-w-[520px] space-y-4">
          <div className="photo-card-animated-frame relative overflow-hidden rounded-2xl border-2 border-white shadow-md">
            <PhotoCard
              src={consonant.imageUrl}
              alt={consonant.imageAlt}
              fallbackChar={consonant.char}
              fallbackWord={consonant.word}
              accentColor={consonant.accentColor}
              aspectClass="aspect-[4/3]"
              animateFrame={false}
              className="w-full rounded-none"
            />

            {/* Deeper bottom scrim for crisp white text readability on bright photos */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#1B1510]/85 via-[#1B1510]/40 to-transparent"
            />

            {/* Star badge */}
            <div className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-3 py-1 text-sm font-bold text-[#8E5B10] shadow-sm">
              <Star className="h-4 w-4 fill-[#CF8314] text-[#CF8314]" />
              <span>+1 ផ្កាយ</span>
            </div>

            {/* Giant Khmer letter overlaid ON the image beside word & English label */}
            <div className="absolute bottom-3.5 left-3.5 right-3.5 flex items-end gap-3.5 sm:bottom-4 sm:left-4 sm:gap-4">
              <button
                type="button"
                onClick={handleReplayAudio}
                aria-label={`ស្តាប់ ${consonant.char} ${consonant.word}`}
                className="flex h-24 w-24 shrink-0 items-center justify-center bg-transparent text-7xl font-bold leading-none transition-transform hover:scale-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-28 sm:w-28 sm:text-8xl"
                style={{
                  color: consonant.accentColor,
                  textShadow:
                    '0 0 2px #FFFFFF, 0 0 6px #FFFFFF, 0 2px 10px rgba(0, 0, 0, 0.55)',
                  WebkitTextStroke: '2px #FFFFFF',
                  paintOrder: 'stroke fill',
                }}
              >
                {consonant.char}
              </button>

              <div className="min-w-0 pb-1 text-white drop-shadow-md">
                <div className="truncate text-3xl font-bold leading-tight sm:text-4xl">
                  {consonant.word}
                </div>
                <div className="text-sm font-semibold text-white/95 sm:text-base">
                  {consonant.englishLabel}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onNextLetter}
              className="inline-flex min-h-[50px] items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#2E7D4F] px-5 py-2.5 text-base font-bold text-white transition-colors hover:bg-[#24633E]"
            >
              <span>{`អក្សរបន្ទាប់ → ${nextConsonant.char}`}</span>
              <ArrowRight className="h-5 w-5 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // DRAWING / HOLDING STATE: Animated AI stroke-by-stroke letter drawing canvas
  const tipLeftPct = penTip ? (penTip.x / CANVAS_SIZE) * 100 : 50;
  const tipTopPct = penTip ? (penTip.y / CANVAS_SIZE) * 100 : 50;

  return (
    <div data-testid="autodraw-canvas-stage" className="flex flex-col items-center gap-5">
      {/* 360x360 Auto-Drawing Canvas Stage */}
      <div className="relative aspect-square w-full max-w-[360px] overflow-hidden rounded-3xl border-2 border-[#EDE4D8] bg-white shadow-inner">
        <canvas
          ref={guideCanvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
        <canvas
          ref={inkCanvasRef}
          width={CANVAS_SIZE}
          height={CANVAS_SIZE}
          role="img"
          aria-label={`កំពុងគូរអក្សរ ${consonant.char} ដោយស្វ័យប្រវត្តិ`}
          className="relative h-full w-full"
        />

        {/* Smooth glowing animated pencil nib tracking the exact stroke head */}
        {penTip && phase === 'drawing' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{
              left: `${tipLeftPct}%`,
              top: `${tipTopPct}%`,
            }}
          >
            <span
              className="absolute inset-0 -m-3 animate-ping rounded-full opacity-35"
              style={{ backgroundColor: consonant.accentColor }}
            />
            <span
              className="relative flex h-6 w-6 items-center justify-center rounded-full border-2 border-white shadow-md"
              style={{ backgroundColor: consonant.accentColor }}
            >
              <Sparkles className="h-3.5 w-3.5 text-white" />
            </span>
          </div>
        )}
      </div>

      {/* Smooth Progress Bar */}
      <div className="w-full max-w-[360px] space-y-1.5">
        <div
          className="h-2.5 w-full overflow-hidden rounded-full bg-[#F1E8DC]"
          role="progressbar"
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="វឌ្ឍនភាពគូរអក្សរ"
        >
          <div
            className="h-full rounded-full transition-[width] duration-75"
            style={{
              width: `${Math.round(progress * 100)}%`,
              backgroundColor: consonant.accentColor,
            }}
          />
        </div>
      </div>

      {/* Primary AI Drawing Button + Skip to Image */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={handleReplayAIDraw}
          className="inline-flex min-h-[54px] items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#DC5442] px-6 py-3 text-lg font-bold text-white shadow-sm transition-colors hover:bg-[#C14535]"
        >
          <Sparkles className={`h-5 w-5 shrink-0 ${phase === 'drawing' ? 'animate-pulse' : ''}`} />
          <span>AI គូរអក្សរ</span>
        </button>

        <button
          type="button"
          onClick={handleSkipToPhoto}
          className="inline-flex min-h-[54px] items-center justify-center gap-2 whitespace-nowrap rounded-2xl border-2 border-[#C8DFDC] bg-[#EEF7F6] px-5 py-3 text-base font-bold text-[#1D827C] transition-colors hover:bg-[#DFEFED]"
        >
          <Eye className="h-5 w-5 shrink-0" />
          <span>បង្ហាញរូបភាព</span>
        </button>
      </div>
    </div>
  );
}
