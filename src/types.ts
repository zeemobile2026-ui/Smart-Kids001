export type PageId = 'home' | 'learn' | 'draw' | 'games' | 'progress';

export type ConsonantSeries = 'អឃោសៈ' | 'ឃោសៈ';

export type AudioSourceType = 'native_recording' | 'unverified_tts' | 'missing';

export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export type GameMode = 'match-photo' | 'listen-find' | 'memory-quiz' | 'mystery-draw';

export interface TracePoint {
  x: number; // normalized 0..1 inside square glyph box
  y: number; // normalized 0..1 inside square glyph box
}

export interface KhmerConsonant {
  id: string; // "01" .. "33"
  order: number; // 1 .. 33
  char: string; // Khmer consonant character
  series: ConsonantSeries;
  seriesNote: string; // e.g., "សំឡេង អ" or "សំឡេង អ៊"
  pronunciationKh: string;
  romanization: string;
  word: string;
  wordHighlightIndex?: number; // index if target char is not at start (e.g. ឍ in វឌ្ឍនៈ)
  wordRomanization: string;
  englishLabel: string;
  imageUrl: string;
  imageAlt: string;
  imageCreditNote?: string;
  explanationKh: string;
  usageNoteKh?: string; // honest note when letter rarely starts words
  traceTipsKh: string[];
  tracePaths?: TracePoint[][]; // normalized 0..1 paths aligned to Khmer OS System glyph
  confusableWith: string[]; // visually similar consonants for Hard distractors (no self)
  accentColor: string;
}

export interface AudioManifestEntry {
  id: string;
  char: string;
  charFile: string;
  wordFile: string;
  phraseFile: string;
  source: AudioSourceType;
  verifiedNative: boolean;
  notes?: string;
}

export interface RecognitionCandidate {
  char: string;
  score: number; // normalized [0, 1]
  chamferScore: number;
  diceScore: number;
  hogScore: number;
  densityScore: number;
}

export interface BlindRecognitionResult {
  status: 'confident' | 'uncertain' | 'empty' | 'invalid';
  reason?: string;
  top1: RecognitionCandidate | null;
  top2: RecognitionCandidate | null;
  margin: number;
  candidates: RecognitionCandidate[];
  source: 'local-blind' | 'server-blind';
  pngDataUrl?: string; // 256x256 dark-on-white image
}

export type EvaluationVerdict =
  | {
      kind: 'correct';
      recognizedChar: string;
      targetChar: string;
      confidence: number;
      margin: number;
      blind: BlindRecognitionResult;
    }
  | {
      kind: 'wrong';
      recognizedChar: string;
      targetChar: string;
      confidence: number;
      margin: number;
      blind: BlindRecognitionResult;
    }
  | {
      kind: 'uncertain';
      targetChar: string;
      reason?: string;
      blind: BlindRecognitionResult;
    }
  | {
      kind: 'empty';
      targetChar: string;
    };

export interface ProgressState {
  childName: string;
  learnedIds: string[]; // letters viewed in Learn or completed in Draw
  drawnMasteredIds: string[]; // letters drawn correctly at least once
  drawCounts: Record<string, number>; // correct draw count per id
  wrongAttempts: Record<string, number>; // wrong/uncertain attempt count per id
  stars: number;
  muted: boolean;
  gameHighScores: Record<GameMode, number>;
  achievements: string[];
  lastSelectedId: string;
  certificateUnlocked: boolean;
}
