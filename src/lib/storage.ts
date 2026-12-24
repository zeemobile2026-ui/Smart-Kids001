import type { GameMode, ProgressState } from '../types';

const STORAGE_KEY = 'happy_khmer_letters_progress_v1';

export const DEFAULT_PROGRESS: ProgressState = {
  childName: 'កុមារឆ្លាត',
  learnedIds: [],
  drawnMasteredIds: [],
  drawCounts: {},
  wrongAttempts: {},
  stars: 0,
  muted: false,
  gameHighScores: {
    'match-photo': 0,
    'listen-find': 0,
    'memory-quiz': 0,
    'mystery-draw': 0,
  },
  achievements: [],
  lastSelectedId: '01',
  certificateUnlocked: false,
};

function computeAchievements(state: ProgressState): string[] {
  const earned = new Set<string>(state.achievements);
  if (state.learnedIds.length >= 1) earned.add('first_letter');
  if (state.learnedIds.length >= 10) earned.add('explorer_10');
  if (state.learnedIds.length >= 33) earned.add('alphabet_reader');
  if (state.drawnMasteredIds.length >= 1) earned.add('first_writer');
  if (state.drawnMasteredIds.length >= 10) earned.add('writer_10');
  if (state.drawnMasteredIds.length >= 33) earned.add('master_writer');
  if (state.stars >= 15) earned.add('star_collector');
  const maxGame = Math.max(...Object.values(state.gameHighScores));
  if (maxGame >= 5) earned.add('game_champion');
  return Array.from(earned);
}

export function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROGRESS };
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    const merged: ProgressState = {
      ...DEFAULT_PROGRESS,
      ...parsed,
      learnedIds: Array.isArray(parsed.learnedIds) ? parsed.learnedIds : [],
      drawnMasteredIds: Array.isArray(parsed.drawnMasteredIds) ? parsed.drawnMasteredIds : [],
      drawCounts: parsed.drawCounts && typeof parsed.drawCounts === 'object' ? parsed.drawCounts : {},
      wrongAttempts: parsed.wrongAttempts && typeof parsed.wrongAttempts === 'object' ? parsed.wrongAttempts : {},
      gameHighScores: {
        ...DEFAULT_PROGRESS.gameHighScores,
        ...(parsed.gameHighScores ?? {}),
      },
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
    };
    return merged;
  } catch {
    return { ...DEFAULT_PROGRESS };
  }
}

export function saveProgress(state: ProgressState): ProgressState {
  const next: ProgressState = {
    ...state,
    achievements: computeAchievements(state),
    certificateUnlocked:
      state.certificateUnlocked || state.drawnMasteredIds.length >= 33 || state.drawnMasteredIds.includes('33'),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function resetProgress(): ProgressState {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return { ...DEFAULT_PROGRESS };
}

export function recordLetterLearned(prev: ProgressState, id: string): ProgressState {
  if (prev.learnedIds.includes(id)) {
    return saveProgress({ ...prev, lastSelectedId: id });
  }
  return saveProgress({
    ...prev,
    learnedIds: [...prev.learnedIds, id],
    lastSelectedId: id,
  });
}

export function recordCorrectDraw(prev: ProgressState, id: string): ProgressState {
  const learnedIds = prev.learnedIds.includes(id) ? prev.learnedIds : [...prev.learnedIds, id];
  const drawnMasteredIds = prev.drawnMasteredIds.includes(id)
    ? prev.drawnMasteredIds
    : [...prev.drawnMasteredIds, id];
  const drawCounts = {
    ...prev.drawCounts,
    [id]: (prev.drawCounts[id] ?? 0) + 1,
  };
  return saveProgress({
    ...prev,
    learnedIds,
    drawnMasteredIds,
    drawCounts,
    stars: prev.stars + 1,
    lastSelectedId: id,
    certificateUnlocked: prev.certificateUnlocked || id === '33' || drawnMasteredIds.length >= 33,
  });
}

export function recordPracticeAttempt(prev: ProgressState, id: string): ProgressState {
  return saveProgress({
    ...prev,
    wrongAttempts: {
      ...prev.wrongAttempts,
      [id]: (prev.wrongAttempts[id] ?? 0) + 1,
    },
  });
}

export function recordGameScore(prev: ProgressState, mode: GameMode, score: number, starsEarned = 0): ProgressState {
  return saveProgress({
    ...prev,
    stars: prev.stars + starsEarned,
    gameHighScores: {
      ...prev.gameHighScores,
      [mode]: Math.max(prev.gameHighScores[mode] ?? 0, score),
    },
  });
}
