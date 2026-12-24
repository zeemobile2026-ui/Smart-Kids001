import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eraser,
  Eye,
  EyeOff,
  Loader2,
  Play,
  RotateCcw,
  Star,
  Trash2,
  Undo2,
  Volume2,
} from 'lucide-react';
import { audioPlayer } from '../lib/audioPlayer';
import { preloadConsonantWindow } from '../lib/preload';
import {
  KHMER_GUIDE_BASELINE_Y_RATIO,
  KHMER_GUIDE_FONT_FAMILY,
  KHMER_GUIDE_FONT_RATIO,
  KHMER_GUIDE_FONT_WEIGHT,
  KHMER_GUIDE_TEXT_BASELINE,
  classifyDrawingBlind,
  classifyDrawingWithBlindServer,
  ensureKhmerFontLoaded,
  evaluateAgainstTarget,
} from '../lib/recognition';
import type { EvaluationVerdict, KhmerConsonant } from '../types';
import { ConfettiBurst } from './ConfettiBurst';
import { PhotoCard } from './PhotoCard';

type DrawMode = 'trace' | 'free';

interface StrokePoint {
  x: number;
  y: number;
}

interface Stroke {
  points: StrokePoint[];
  color: string;
  size: number;
  isEraser: boolean;
}

interface DrawingBoardProps {
  consonant: KhmerConsonant;
  nextConsonant?: KhmerConsonant | null;
  defaultMode?: DrawMode;
  hidePhotoHint?: boolean; // used by Mystery Drawing game!
  hideCanvasOnSuccess?: boolean; // hides canvas and shows big photo with letter overlay
  showNextButton?: boolean;
  onSuccess?: (consonant: KhmerConsonant) => void;
  onWrongOrUncertain?: (consonant: KhmerConsonant) => void;
  onNextLetter?: () => void;
  onClearExternal?: () => void;
  successActionLabel?: string;
}

const PEN_COLORS = [
  { hex: '#2C241E', label: 'ខ្មៅ' },
  { hex: '#DC5442', label: 'ក្រហមផ្កាឈូក' },
  { hex: '#1D827C', label: 'បៃតងទឹកសមុទ្រ' },
  { hex: '#3B6FB6', label: 'ខៀវ' },
  { hex: '#CF8314', label: 'មាស' },
];

const AUTO_CHECK_DELAY_MS = 1650;
const CANVAS_INTERNAL_SIZE = 360;

export function DrawingBoard({
  consonant,
  nextConsonant = null,
  defaultMode = 'trace',
  hidePhotoHint = false,
  hideCanvasOnSuccess = false,
  showNextButton = true,
  onSuccess,
  onWrongOrUncertain,
  onNextLetter,
  successActionLabel,
}: DrawingBoardProps) {
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const guideCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [mode, setMode] = useState<DrawMode>(defaultMode);
  const [showGuide, setShowGuide] = useState<boolean>(defaultMode === 'trace');
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[0].hex);
  const [isEraser, setIsEraser] = useState<boolean>(false);
  const [fontReady, setFontReady] = useState<boolean>(false);

  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef<boolean>(false);

  const [checking, setChecking] = useState<boolean>(false);
  const [verdict, setVerdict] = useState<EvaluationVerdict | null>(null);
  const [showConfetti, setShowConfetti] = useState<boolean>(false);
  const [autoProgress, setAutoProgress] = useState<number>(0); // 0..1
  const [isReplaying, setIsReplaying] = useState<boolean>(false);
  const [replayProgress, setReplayProgress] = useState<number>(0);
  const [isAudioLoading, setIsAudioLoading] = useState<boolean>(false);

  const autoTimerRef = useRef<number | null>(null);
  const autoRafRef = useRef<number | null>(null);
  const autoStartRef = useRef<number>(0);
  const replayRafRef = useRef<number | null>(null);
  const checkSeqRef = useRef<number>(0);
  const resultAwardedForAttemptRef = useRef<boolean>(false);

  // Sync ref with strokes state
  useEffect(() => {
    strokesRef.current = strokes;
  }, [strokes]);

  // Ensure Khmer OS System font is loaded before painting guide canvas
  useEffect(() => {
    let mounted = true;
    void ensureKhmerFontLoaded().then(() => {
      if (mounted) setFontReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const cancelAutoCheck = useCallback(() => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    if (autoRafRef.current !== null) {
      window.cancelAnimationFrame(autoRafRef.current);
      autoRafRef.current = null;
    }
    setAutoProgress(0);
  }, []);

  const cancelReplay = useCallback(() => {
    if (replayRafRef.current !== null) {
      window.cancelAnimationFrame(replayRafRef.current);
      replayRafRef.current = null;
    }
    setIsReplaying(false);
    setReplayProgress(0);
  }, []);

  const clearInkCanvas = useCallback(() => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }, []);

  const redrawAllStrokes = useCallback((list: Stroke[]) => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const s of list) {
      if (s.points.length === 0) continue;
      ctx.save();
      ctx.globalCompositeOperation = s.isEraser ? 'destination-out' : 'source-over';
      ctx.strokeStyle = s.isEraser ? 'rgba(0,0,0,1)' : s.color;
      ctx.fillStyle = s.isEraser ? 'rgba(0,0,0,1)' : s.color;
      ctx.lineWidth = s.size;
      if (s.points.length === 1) {
        ctx.beginPath();
        ctx.arc(s.points[0].x, s.points[0].y, s.size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(s.points[0].x, s.points[0].y);
        for (let i = 1; i < s.points.length; i++) {
          const prev = s.points[i - 1];
          const curr = s.points[i];
          const midX = (prev.x + curr.x) / 2;
          const midY = (prev.y + curr.y) / 2;
          ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
        }
        const last = s.points[s.points.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }, []);

  const drawGuideLayer = useCallback(() => {
    const canvas = guideCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = CANVAS_INTERNAL_SIZE;
    ctx.clearRect(0, 0, size, size);

    // Ruled handwriting guidelines in Trace mode
    if (mode === 'trace') {
      ctx.save();
      ctx.strokeStyle = '#E8DFD3';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      // Top guide
      ctx.beginPath();
      ctx.moveTo(18, size * 0.28);
      ctx.lineTo(size - 18, size * 0.28);
      ctx.stroke();
      // Mid guide
      ctx.strokeStyle = '#EDE6DC';
      ctx.beginPath();
      ctx.moveTo(18, size * 0.5);
      ctx.lineTo(size - 18, size * 0.5);
      ctx.stroke();
      // Baseline guide (matches alphabetic baseline!)
      ctx.setLineDash([]);
      ctx.strokeStyle = '#D9CBB9';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(18, size * KHMER_GUIDE_BASELINE_Y_RATIO);
      ctx.lineTo(size - 18, size * KHMER_GUIDE_BASELINE_Y_RATIO);
      ctx.stroke();
      // Vertical center guide
      ctx.strokeStyle = '#F0E9DF';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(size / 2, 18);
      ctx.lineTo(size / 2, size - 18);
      ctx.stroke();
      ctx.restore();
    }

    // Light-grey Khmer OS System tracing guide (exact same metrics as recognition template!)
    if (showGuide) {
      ctx.save();
      ctx.fillStyle = '#E2DBD2';
      ctx.font = `${KHMER_GUIDE_FONT_WEIGHT} ${Math.round(size * KHMER_GUIDE_FONT_RATIO)}px ${KHMER_GUIDE_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = KHMER_GUIDE_TEXT_BASELINE;
      ctx.fillText(consonant.char, size / 2, size * KHMER_GUIDE_BASELINE_Y_RATIO);
      ctx.restore();
    }

    // Optional animated example stroke replay overlay
    if (isReplaying && consonant.tracePaths && consonant.tracePaths.length > 0) {
      const path = consonant.tracePaths[0];
      const totalSegs = Math.max(1, path.length - 1);
      const exactIdx = replayProgress * totalSegs;
      const fullSegs = Math.floor(exactIdx);
      const frac = exactIdx - fullSegs;

      ctx.save();
      ctx.strokeStyle = '#1D827C';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(path[0].x * size, path[0].y * size);
      for (let i = 1; i <= fullSegs && i < path.length; i++) {
        ctx.lineTo(path[i].x * size, path[i].y * size);
      }
      if (fullSegs + 1 < path.length) {
        const a = path[fullSegs];
        const b = path[fullSegs + 1];
        const px = (a.x + (b.x - a.x) * frac) * size;
        const py = (a.y + (b.y - a.y) * frac) * size;
        ctx.lineTo(px, py);
        ctx.stroke();

        // Moving guide dot
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#DC5442';
        ctx.beginPath();
        ctx.arc(px, py, 9, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.stroke();
      }
      ctx.restore();
    } else if (isReplaying) {
      // Smooth reveal pulse using Khmer OS System glyph for letters without explicit tracePaths
      ctx.save();
      ctx.fillStyle = `rgba(29, 130, 124, ${0.15 + Math.sin(replayProgress * Math.PI) * 0.65})`;
      ctx.font = `${KHMER_GUIDE_FONT_WEIGHT} ${Math.round(size * KHMER_GUIDE_FONT_RATIO)}px ${KHMER_GUIDE_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = KHMER_GUIDE_TEXT_BASELINE;
      ctx.fillText(consonant.char, size / 2, size * KHMER_GUIDE_BASELINE_Y_RATIO);
      ctx.restore();
    }
  }, [consonant, fontReady, isReplaying, mode, replayProgress, showGuide]);

  const isFullReveal = hideCanvasOnSuccess && verdict?.kind === 'correct';

  useEffect(() => {
    if (!isFullReveal) {
      drawGuideLayer();
    }
  }, [drawGuideLayer, isFullReveal]);

  const handleClear = useCallback(
    (stopAudio = true) => {
      cancelAutoCheck();
      cancelReplay();
      checkSeqRef.current += 1;
      resultAwardedForAttemptRef.current = false;
      if (stopAudio) audioPlayer.stopAll();
      setStrokes([]);
      strokesRef.current = [];
      activeStrokeRef.current = null;
      isDrawingRef.current = false;
      setVerdict(null);
      setShowConfetti(false);
      setChecking(false);
      clearInkCanvas();
    },
    [cancelAutoCheck, cancelReplay, clearInkCanvas],
  );

  // Reset canvas & stop audio whenever the target consonant changes or component unmounts.
  // Immediately preload current + next 2 letters' audio and photos while practicing.
  useEffect(() => {
    handleClear(true);
    setIsAudioLoading(false);
    preloadConsonantWindow(consonant.id, 2);
    return () => {
      cancelAutoCheck();
      cancelReplay();
      audioPlayer.stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consonant.id]);

  // Perform strictly blind recognition, then compare against targetChar strictly afterward
  const runCheck = useCallback(async () => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    cancelAutoCheck();

    if (strokesRef.current.length === 0) {
      setVerdict({ kind: 'empty', targetChar: consonant.char });
      return;
    }

    const mySeq = ++checkSeqRef.current;
    setChecking(true);

    // 1. Local strictly blind classification (NO targetChar passed!)
    let blind = await classifyDrawingBlind(canvas);
    if (mySeq !== checkSeqRef.current) return;

    // 2. If uncertain and user drew something non-empty, optionally consult strictly blind server endpoint
    if (blind.status === 'uncertain' && blind.pngDataUrl) {
      const serverBlind = await classifyDrawingWithBlindServer(blind.pngDataUrl);
      if (mySeq !== checkSeqRef.current) return;
      if (serverBlind && serverBlind.status === 'confident') {
        blind = serverBlind;
      }
    }

    // 3. Compare recognizedLetter === targetLetter STRICTLY AFTERWARD
    const evaluated = evaluateAgainstTarget(blind, consonant.char);
    setChecking(false);
    setVerdict(evaluated);

    if (evaluated.kind === 'correct') {
      if (!resultAwardedForAttemptRef.current) {
        resultAwardedForAttemptRef.current = true;
        setShowConfetti(true);
        audioPlayer.playChime('success');
        onSuccess?.(consonant);
        // Play pre-decoded sequential Khmer audio immediately (zero artificial delay!)
        // Animal photo and Khmer text are already rendered above synchronously.
        void audioPlayer.playSequenceCharThenWord(consonant.id, 1, 300, {
          onLoadingChange: (loading) => {
            if (mySeq === checkSeqRef.current) {
              setIsAudioLoading(loading);
            }
          },
        });
      }
    } else if (evaluated.kind === 'wrong' || evaluated.kind === 'uncertain') {
      setShowConfetti(false);
      setIsAudioLoading(false);
      audioPlayer.playChime('encourage');
      onWrongOrUncertain?.(consonant);
    }
  }, [cancelAutoCheck, consonant, onSuccess, onWrongOrUncertain]);

  const scheduleAutoCheck = useCallback(() => {
    cancelAutoCheck();
    // Don't interrupt with auto-check if canvas has no drawn ink strokes
    const nonEraserStrokes = strokesRef.current.filter((s) => !s.isEraser);
    if (nonEraserStrokes.length === 0) return;

    autoStartRef.current = performance.now();
    const tick = (now: number) => {
      const elapsed = now - autoStartRef.current;
      const pct = Math.min(1, elapsed / AUTO_CHECK_DELAY_MS);
      setAutoProgress(pct);
      if (pct < 1) {
        autoRafRef.current = window.requestAnimationFrame(tick);
      }
    };
    autoRafRef.current = window.requestAnimationFrame(tick);

    autoTimerRef.current = window.setTimeout(() => {
      autoTimerRef.current = null;
      if (autoRafRef.current !== null) {
        window.cancelAnimationFrame(autoRafRef.current);
        autoRafRef.current = null;
      }
      setAutoProgress(0);
      void runCheck();
    }, AUTO_CHECK_DELAY_MS);
  }, [cancelAutoCheck, runCheck]);

  const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Prime/unlock AudioContext & HTMLAudioElement on first gesture and ensure current audio is decoding
    audioPlayer.unlock();
    audioPlayer.preloadConsonantAudio(consonant.id);
    // Keep the celebration intact until the child explicitly clears or advances
    if (verdict?.kind === 'correct') {
      return;
    }
    cancelAutoCheck();
    cancelReplay();

    if (verdict) {
      setVerdict(null);
    }

    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture?.(e.pointerId);

    const pt = getPointerCoords(e);
    const stroke: Stroke = {
      points: [pt],
      color: penColor,
      size: isEraser ? 26 : 15,
      isEraser,
    };
    activeStrokeRef.current = stroke;
    isDrawingRef.current = true;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.save();
      ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
      ctx.fillStyle = isEraser ? 'rgba(0,0,0,1)' : penColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, stroke.size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (!isEraser) {
      audioPlayer.playChime('pop');
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getPointerCoords(e);
    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    pts.push(pt);

    ctx.save();
    ctx.globalCompositeOperation = activeStrokeRef.current.isEraser ? 'destination-out' : 'source-over';
    ctx.strokeStyle = activeStrokeRef.current.isEraser ? 'rgba(0,0,0,1)' : activeStrokeRef.current.color;
    ctx.lineWidth = activeStrokeRef.current.size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
  };

  const finishStroke = () => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    isDrawingRef.current = false;
    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    const updated = [...strokesRef.current, finished];
    strokesRef.current = updated;
    setStrokes(updated);
    scheduleAutoCheck();
  };

  const handleUndo = () => {
    cancelAutoCheck();
    checkSeqRef.current += 1;
    setVerdict(null);
    setShowConfetti(false);
    audioPlayer.stopAll();
    const updated = strokesRef.current.slice(0, -1);
    strokesRef.current = updated;
    setStrokes(updated);
    redrawAllStrokes(updated);
  };

  const handleReplayExample = () => {
    audioPlayer.unlock();
    cancelReplay();
    setIsReplaying(true);
    setReplayProgress(0);
    const start = performance.now();
    const duration = 1700;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      setReplayProgress(p);
      if (p < 1) {
        replayRafRef.current = window.requestAnimationFrame(step);
      } else {
        replayRafRef.current = null;
        window.setTimeout(() => setIsReplaying(false), 450);
      }
    };
    replayRafRef.current = window.requestAnimationFrame(step);
  };

  const handleModeChange = (nextMode: DrawMode) => {
    setMode(nextMode);
    setShowGuide(nextMode === 'trace');
  };

  const handleTurnOnGuide = () => {
    setMode('trace');
    setShowGuide(true);
    handleClear(true);
  };

  const handleNext = () => {
    audioPlayer.stopAll();
    cancelAutoCheck();
    cancelReplay();
    onNextLetter?.();
  };

  if (isFullReveal) {
    return (
      <div
        data-testid="verdict-card"
        data-verdict="correct"
        data-recognized={verdict.recognizedChar}
        data-target={verdict.targetChar}
        className="animate-celebrate-pop relative flex flex-col items-center gap-5"
      >
        <ConfettiBurst active={showConfetti} />

        {/* Big Real Photograph with Giant Khmer Letter Overlaid Directly ON the Image */}
        <div className="relative mx-auto w-full max-w-[520px] overflow-hidden rounded-3xl border-4 border-[#BBDAC6] bg-[#F5EFE6] shadow-md">
          <PhotoCard
            src={consonant.imageUrl}
            alt={consonant.imageAlt}
            fallbackChar={consonant.char}
            fallbackWord={consonant.word}
            accentColor={consonant.accentColor}
            aspectClass="aspect-[4/3]"
            className="rounded-none"
          />

          {/* Soft bottom gradient scrim for crisp contrast on any photo */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/65 via-black/25 to-transparent"
          />

          {/* Small joyful star reward badge on top-right */}
          <div className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-3.5 py-1.5 text-sm font-bold text-[#358357] shadow-sm">
            <Star className="h-4 w-4 fill-[#CF8314] text-[#CF8314]" />
            <span>+1 ផ្កាយ</span>
          </div>

          {/* Giant Khmer Letter sitting cleanly ON the image + Word beside it */}
          <button
            type="button"
            onClick={() => {
              audioPlayer.unlock();
              void audioPlayer.playSequenceCharThenWord(consonant.id, 1, 300);
            }}
            aria-label={`ស្តាប់ឈ្មោះអក្សរ ${consonant.char} និងពាក្យ ${consonant.word}`}
            className="group absolute inset-x-4 bottom-4 flex items-end gap-4 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <span
              className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl border-4 border-white bg-white/95 text-7xl font-normal leading-none shadow-lg transition-transform group-hover:scale-105 group-active:scale-95 sm:h-32 sm:w-32 sm:text-8xl"
              style={{ color: consonant.accentColor }}
            >
              {consonant.char}
            </span>
            <span className="pb-1 text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.55)]">
              <span className="block text-4xl font-bold leading-tight sm:text-5xl">
                {consonant.word}
              </span>
              <span className="block text-sm font-bold text-white/90 sm:text-base">
                {consonant.englishLabel}
              </span>
            </span>
          </button>
        </div>

        {/* Big Simple Action Buttons Below the Revealed Image */}
        <div className="flex flex-wrap items-center justify-center gap-3">
          {showNextButton && (nextConsonant || onNextLetter) && (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex min-h-[52px] items-center gap-2 whitespace-nowrap rounded-2xl bg-[#358357] px-6 py-3 text-base font-bold text-white shadow-xs transition-colors hover:bg-[#2B6B46]"
            >
              <span>
                {successActionLabel ??
                  (nextConsonant ? `អក្សរបន្ទាប់ → ${nextConsonant.char}` : 'អក្សរបន្ទាប់')}
              </span>
              <ArrowRight className="h-5 w-5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              audioPlayer.unlock();
              void audioPlayer.playSequenceCharThenWord(consonant.id, 1, 300, {
                onLoadingChange: setIsAudioLoading,
              });
            }}
            className="inline-flex min-h-[52px] items-center gap-2 whitespace-nowrap rounded-2xl border-2 border-[#C8DFDC] bg-[#EEF7F6] px-5 py-3 text-base font-bold text-[#1D827C] transition-colors hover:bg-[#DFEFED]"
          >
            {isAudioLoading ? (
              <Loader2 className="h-5 w-5 shrink-0 animate-spin" />
            ) : (
              <Volume2 className="h-5 w-5 shrink-0" />
            )}
            <span>ស្តាប់ម្ដងទៀត</span>
          </button>

          <button
            type="button"
            onClick={() => handleClear(true)}
            className="inline-flex min-h-[52px] items-center gap-2 whitespace-nowrap rounded-2xl border-2 border-[#EDE4D8] bg-white px-5 py-3 text-base font-bold text-[#2C241E] transition-colors hover:bg-[#F8F3EC]"
          >
            <RotateCcw className="h-5 w-5 shrink-0" />
            <span>គូរម្ដងទៀត</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col gap-5">
      {/* Top Toolbar: Mode Switch + Guide Toggle + Replay */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-[#EDE4D8] bg-[#F6F0E7] p-1">
          <button
            type="button"
            onClick={() => handleModeChange('trace')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-bold transition-colors ${
              mode === 'trace'
                ? 'bg-white text-[#1D827C] shadow-xs'
                : 'text-[#665B52] hover:text-[#2C241E]'
            }`}
          >
            គូរតាមជំហាន
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('free')}
            className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-bold transition-colors ${
              mode === 'free'
                ? 'bg-white text-[#1D827C] shadow-xs'
                : 'text-[#665B52] hover:text-[#2C241E]'
            }`}
          >
            គូរដោយសេរី
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#EDE4D8] bg-white px-3.5 py-2 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#F8F3EC]"
          >
            {showGuide ? <EyeOff className="h-4 w-4 text-[#665B52]" /> : <Eye className="h-4 w-4 text-[#1D827C]" />}
            {showGuide ? 'លាក់ពុម្ព' : 'បង្ហាញពុម្ព'}
          </button>

          <button
            type="button"
            onClick={handleReplayExample}
            disabled={isReplaying}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#C8DFDC] bg-[#EEF7F6] px-3.5 py-2 text-sm font-bold text-[#1D827C] transition-colors hover:bg-[#DFEFED] disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            មើលឧទាហរណ៍
          </button>
        </div>
      </div>

      {/* Interactive Canvas Stage */}
      <div className="relative mx-auto w-full max-w-[380px]">
        <ConfettiBurst active={showConfetti} />

        <div className="relative aspect-square w-full overflow-hidden rounded-3xl border-2 border-[#E4D8C8] bg-white shadow-sm">
          {/* Guide & Guidelines layer */}
          <canvas
            ref={guideCanvasRef}
            width={CANVAS_INTERNAL_SIZE}
            height={CANVAS_INTERNAL_SIZE}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          />

          {/* Drawing ink layer */}
          <canvas
            ref={inkCanvasRef}
            width={CANVAS_INTERNAL_SIZE}
            height={CANVAS_INTERNAL_SIZE}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onPointerLeave={finishStroke}
            style={{ touchAction: 'none' }}
            aria-label={`ផ្ទាំងគូរអក្សរ ${consonant.char}`}
            className={`relative z-10 h-full w-full ${
              isEraser ? 'cursor-cell' : 'cursor-crosshair'
            }`}
          />

          {/* Subtle auto-check countdown progress bar at bottom edge */}
          {autoProgress > 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-1.5 bg-[#EDE4D8]">
              <div
                className="h-full origin-left bg-[#1D827C] transition-none"
                style={{ transform: `scaleX(${autoProgress})` }}
              />
            </div>
          )}

          {checking && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/75 backdrop-blur-[1px]">
              <div className="rounded-2xl border border-[#EDE4D8] bg-white px-5 py-3 text-base font-bold text-[#1D827C] shadow-sm">
                កំពុងពិនិត្យ...
              </div>
            </div>
          )}
        </div>

        {/* Success Overlay Card (replaces canvas view cleanly) */}
        {verdict?.kind === 'correct' && (
          <div
            data-testid="verdict-card"
            data-verdict="correct"
            data-recognized={verdict.recognizedChar}
            data-target={verdict.targetChar}
            className="animate-celebrate-pop relative z-20 mt-4 overflow-hidden rounded-3xl border-2 border-[#BBDAC6] bg-[#F4FBF6] p-5 text-center shadow-sm"
          >
            <div className="mb-2 inline-flex items-center gap-1.5 text-sm font-bold text-[#358357]">
              <Star className="h-4 w-4 fill-[#CF8314] text-[#CF8314]" />
              <span>+1 ផ្កាយ</span>
            </div>

            {!hidePhotoHint && (
              <div className="mx-auto mb-3 max-w-[220px]">
                <PhotoCard
                  src={consonant.imageUrl}
                  alt={consonant.imageAlt}
                  fallbackChar={consonant.char}
                  fallbackWord={consonant.word}
                  accentColor={consonant.accentColor}
                  aspectClass="aspect-[4/3]"
                />
              </div>
            )}

            <div className="text-7xl font-normal leading-tight text-[#2C241E]">
              {consonant.char}
            </div>
            <div className="mt-1 text-2xl font-bold text-[#1D827C]">{consonant.word}</div>
            <p className="mt-2 text-lg font-bold text-[#358357]">
              អស្ចារ្យណាស់! ពូកែណាស់!
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              {showNextButton && (nextConsonant || onNextLetter) && (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-[#358357] px-5 py-2.5 text-base font-bold text-white transition-colors hover:bg-[#2B6B46]"
                >
                  <span>
                    {successActionLabel ??
                      (nextConsonant ? `អក្សរបន្ទាប់ → ${nextConsonant.char}` : 'អក្សរបន្ទាប់')}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  audioPlayer.unlock();
                  void audioPlayer.playSequenceCharThenWord(consonant.id, 1, 300, {
                    onLoadingChange: setIsAudioLoading,
                  });
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#C8DFDC] bg-white px-4 py-2.5 text-sm font-bold text-[#1D827C] transition-colors hover:bg-[#EEF7F6]"
              >
                {isAudioLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    កំពុងផ្ទុកសំឡេង...
                  </>
                ) : (
                  <>
                    <Volume2 className="h-4 w-4" />
                    ស្តាប់ម្ដងទៀត
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleClear(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#EDE4D8] bg-white px-4 py-2.5 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#F8F3EC]"
              >
                <RotateCcw className="h-4 w-4" />
                គូរម្ដងទៀត
              </button>
            </div>
          </div>
        )}

        {/* Wrong Recognition Card — STRICT: no star, no confetti, no progression */}
        {verdict?.kind === 'wrong' && (
          <div
            data-testid="verdict-card"
            data-verdict="wrong"
            data-recognized={verdict.recognizedChar}
            data-target={verdict.targetChar}
            className="animate-celebrate-pop mt-4 rounded-3xl border-2 border-[#E6C3BC] bg-[#FDF4F2] p-5 text-center"
          >
            <div className="mb-2 text-sm font-bold text-[#B83B2A]">
              មិនត្រឹមត្រូវ / ពិនិត្យឡើងវិញ
            </div>
            <div className="mx-auto mb-3 grid max-w-[260px] grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#E6C3BC] bg-white p-3">
                <div className="text-xs font-bold text-[#B83B2A]">អ្នកបានគូរ</div>
                <div className="mt-1 text-5xl font-normal text-[#B83B2A]">
                  {verdict.recognizedChar}
                </div>
              </div>
              <div className="rounded-2xl border border-[#C8DFDC] bg-white p-3">
                <div className="text-xs font-bold text-[#1D827C]">តួអក្សរគោលដៅ</div>
                <div className="mt-1 text-5xl font-normal text-[#1D827C]">
                  {verdict.targetChar}
                </div>
              </div>
            </div>

            <p className="text-base font-bold leading-relaxed text-[#8E2D20]">
              {`មិនទាន់ត្រឹមត្រូវទេ! អ្នកបានគូរអក្សរ ${verdict.recognizedChar}។ សាកល្បងអក្សរ ${verdict.targetChar} ម្តងទៀតណា។`}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => handleClear(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#DC5442] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#C14535]"
              >
                <RotateCcw className="h-4 w-4" />
                សម្អាត និងសាកល្បងម្តងទៀត
              </button>
              <button
                type="button"
                onClick={() => {
                  audioPlayer.unlock();
                  void runCheck();
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E6C3BC] bg-white px-4 py-2.5 text-sm font-bold text-[#8E2D20] transition-colors hover:bg-[#F9E6E2]"
              >
                <CheckCircle2 className="h-4 w-4" />
                ពិនិត្យឡើងវិញ
              </button>
              <button
                type="button"
                onClick={handleTurnOnGuide}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#C8DFDC] bg-white px-4 py-2.5 text-sm font-bold text-[#1D827C] transition-colors hover:bg-[#EEF7F6]"
              >
                <Eye className="h-4 w-4" />
                បើកពុម្ពណែនាំ
              </button>
            </div>
          </div>
        )}

        {/* Uncertain Recognition Card — STRICT: neutral message without guessing a letter */}
        {verdict?.kind === 'uncertain' && (
          <div
            data-testid="verdict-card"
            data-verdict="uncertain"
            data-target={verdict.targetChar}
            className="animate-celebrate-pop mt-4 rounded-3xl border-2 border-[#EBD6AE] bg-[#FEF9EE] p-5 text-center"
          >
            <p className="text-base font-bold leading-relaxed text-[#8B5A0E]">
              {`មិនទាន់ច្បាស់ទេ! សូមសាកល្បងគូរអក្សរ ${verdict.targetChar} ម្តងទៀតណា។`}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => handleClear(true)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#CF8314] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#B27010]"
              >
                <RotateCcw className="h-4 w-4" />
                គូរម្តងទៀត
              </button>
              <button
                type="button"
                onClick={() => {
                  audioPlayer.unlock();
                  void runCheck();
                }}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#EBD6AE] bg-white px-4 py-2.5 text-sm font-bold text-[#8B5A0E] transition-colors hover:bg-[#FBF1DA]"
              >
                <CheckCircle2 className="h-4 w-4" />
                ពិនិត្យឡើងវិញ
              </button>
              <button
                type="button"
                onClick={handleTurnOnGuide}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#C8DFDC] bg-white px-4 py-2.5 text-sm font-bold text-[#1D827C] transition-colors hover:bg-[#EEF7F6]"
              >
                <Eye className="h-4 w-4" />
                បើកពុម្ពណែនាំ
              </button>
            </div>
          </div>
        )}

        {verdict?.kind === 'empty' && (
          <div
            data-testid="verdict-card"
            data-verdict="empty"
            data-target={verdict.targetChar}
            className="mt-3 rounded-2xl border border-[#EDE4D8] bg-white px-4 py-3 text-center text-sm font-bold text-[#665B52]"
          >
            {`សូមគូរអក្សរ ${consonant.char} នៅលើផ្ទាំងខាងលើជាមុនសិនណា។`}
          </div>
        )}
      </div>

      {/* Pen Colors + Drawing Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EDE4D8] bg-white p-3">
        <div className="flex items-center gap-2" role="group" aria-label="ពណ៌ប៊ិច">
          {PEN_COLORS.map((c) => {
            const active = !isEraser && penColor === c.hex;
            return (
              <button
                key={c.hex}
                type="button"
                onClick={() => {
                  setIsEraser(false);
                  setPenColor(c.hex);
                }}
                aria-label={`ពណ៌ ${c.label}`}
                aria-pressed={active}
                className={`h-9 w-9 rounded-full border-2 transition-transform ${
                  active ? 'scale-110 border-[#2C241E] ring-2 ring-[#2C241E]/20' : 'border-white ring-1 ring-[#D9CEC0] hover:scale-105'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            );
          })}

          <button
            type="button"
            onClick={() => setIsEraser((v) => !v)}
            aria-pressed={isEraser}
            aria-label="ជ័រលុប"
            className={`ml-1 inline-flex h-9 items-center gap-1 rounded-xl border px-2.5 text-sm font-bold transition-colors ${
              isEraser
                ? 'border-[#DC5442] bg-[#FDF1EE] text-[#DC5442]'
                : 'border-[#EDE4D8] bg-[#FAF6F0] text-[#665B52] hover:text-[#2C241E]'
            }`}
          >
            <Eraser className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokes.length === 0}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-[#EDE4D8] bg-[#FAF6F0] px-3 py-2 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#F0E8DC] disabled:opacity-40"
          >
            <Undo2 className="h-4 w-4" />
            ថយក្រោយ
          </button>

          <button
            type="button"
            onClick={() => handleClear(true)}
            disabled={strokes.length === 0 && !verdict}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl border border-[#EDE4D8] bg-[#FAF6F0] px-3 py-2 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#F0E8DC] disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" />
            សម្អាត
          </button>

          <button
            type="button"
            onClick={() => {
              audioPlayer.unlock();
              void runCheck();
            }}
            disabled={checking || strokes.length === 0}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1D827C] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#176B66] disabled:opacity-45"
          >
            <CheckCircle2 className="h-4 w-4" />
            ពិនិត្យចម្លើយ
          </button>
        </div>
      </div>
    </div>
  );
}
