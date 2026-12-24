import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Ear,
  Eye,
  HelpCircle,
  Image as ImageIcon,
  Pencil,
  RotateCcw,
  Star,
  Trophy,
  Volume2,
} from 'lucide-react';
import { DrawingBoard } from '../components/DrawingBoard';
import { PhotoCard } from '../components/PhotoCard';
import { CONSONANT_BY_CHAR, KHMER_CONSONANTS } from '../data/consonants';
import { audioPlayer } from '../lib/audioPlayer';
import { preloadImage } from '../lib/preload';
import type { DifficultyLevel, GameMode, KhmerConsonant, ProgressState } from '../types';

interface GamesPageProps {
  progress: ProgressState;
  onScoreUpdate: (mode: GameMode, score: number, starsEarned: number) => void;
  onCorrectDraw: (consonant: KhmerConsonant) => void;
  onPracticeAttempt: (consonant: KhmerConsonant) => void;
}

const GAME_CARDS: Array<{
  mode: GameMode;
  title: string;
  desc: string;
  accent: string;
  Icon: typeof ImageIcon;
}> = [
  {
    mode: 'match-photo',
    title: 'ផ្គូផ្គងអក្សរ និងរូបភាព',
    desc: 'មើលរូបភាពសត្វ ឬវត្ថុពិត រួចរើសអក្សរដែលត្រូវ។',
    accent: '#DC5442',
    Icon: ImageIcon,
  },
  {
    mode: 'listen-find',
    title: 'ស្តាប់សំឡេង រកអក្សរ',
    desc: 'ស្តាប់សំឡេងអក្សរខ្មែរ រួចចុចលើតួអក្សរនោះ។',
    accent: '#1D827C',
    Icon: Ear,
  },
  {
    mode: 'memory-quiz',
    title: 'ល្បែងចងចាំ និងសំណួរ',
    desc: 'ផ្គូផ្គងកាតអក្សរ និងរូបភាពឱ្យត្រូវគ្នា។',
    accent: '#3B6FB6',
    Icon: Brain,
  },
  {
    mode: 'mystery-draw',
    title: 'គូរអក្សរ បើករូបភាពអាថ៌កំបាំង',
    desc: 'គូរអក្សរឱ្យត្រូវ ដើម្បីបើករូបភាពសត្វពិត!',
    accent: '#CF8314',
    Icon: Pencil,
  },
];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickOptions(target: KhmerConsonant, difficulty: DifficultyLevel): KhmerConsonant[] {
  const count = difficulty === 'easy' ? 2 : difficulty === 'medium' ? 4 : 4;
  const chosen: KhmerConsonant[] = [target];
  const used = new Set<string>([target.id]);

  // Hard mode prioritizes visually similar confusableWith distractors
  if (difficulty === 'hard') {
    const confusables = shuffle(target.confusableWith)
      .map((ch) => CONSONANT_BY_CHAR[ch])
      .filter((c): c is KhmerConsonant => Boolean(c) && !used.has(c.id));
    for (const c of confusables) {
      if (chosen.length >= count) break;
      chosen.push(c);
      used.add(c.id);
    }
  }

  const pool = shuffle(KHMER_CONSONANTS);
  for (const c of pool) {
    if (chosen.length >= count) break;
    if (!used.has(c.id)) {
      chosen.push(c);
      used.add(c.id);
    }
  }
  return shuffle(chosen);
}

export function GamesPage({ progress, onScoreUpdate, onCorrectDraw, onPracticeAttempt }: GamesPageProps) {
  const [activeGame, setActiveGame] = useState<GameMode>('match-photo');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('easy');

  // Shared quiz state for match-photo & listen-find
  const [target, setTarget] = useState<KhmerConsonant>(() => KHMER_CONSONANTS[0]);
  const [options, setOptions] = useState<KhmerConsonant[]>(() => pickOptions(KHMER_CONSONANTS[0], 'easy'));
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [feedback, setFeedback] = useState<{ kind: 'correct' | 'wrong'; pickedChar: string } | null>(null);

  // Mystery draw state
  const [mysteryTarget, setMysteryTarget] = useState<KhmerConsonant>(() => KHMER_CONSONANTS[0]);
  const [mysteryRevealed, setMysteryRevealed] = useState(false);

  // Memory pair game state
  const pairCount = difficulty === 'easy' ? 3 : difficulty === 'medium' ? 4 : 6;
  const [memorySeed, setMemorySeed] = useState(0);
  const memoryCards = useMemo(() => {
    const picked = shuffle(KHMER_CONSONANTS).slice(0, pairCount);
    const deck = picked.flatMap((c) => [
      { uid: `${c.id}-char`, consonant: c, face: 'char' as const },
      { uid: `${c.id}-photo`, consonant: c, face: 'photo' as const },
    ]);
    return shuffle(deck);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairCount, memorySeed]);
  const [flippedUids, setFlippedUids] = useState<string[]>([]);
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [memoryMoves, setMemoryMoves] = useState(0);

  const nextQuizRound = useCallback(
    (diff: DifficultyLevel, autoSpeak: boolean, gameMode: GameMode) => {
      const next = KHMER_CONSONANTS[Math.floor(Math.random() * KHMER_CONSONANTS.length)];
      setTarget(next);
      setOptions(pickOptions(next, diff));
      setFeedback(null);
      preloadImage(next.imageUrl);
      audioPlayer.preloadConsonantAudio(next.id);
      if (autoSpeak && gameMode === 'listen-find') {
        window.setTimeout(() => {
          void audioPlayer.playClip(next.id, 'char', 1);
        }, 180);
      }
    },
    [],
  );

  const nextMysteryRound = useCallback(() => {
    const next = KHMER_CONSONANTS[Math.floor(Math.random() * KHMER_CONSONANTS.length)];
    setMysteryTarget(next);
    setMysteryRevealed(false);
    preloadImage(next.imageUrl);
    audioPlayer.preloadConsonantAudio(next.id);
  }, []);

  useEffect(() => {
    audioPlayer.stopAll();
    setScore(0);
    setStreak(0);
    setFeedback(null);
    if (activeGame === 'match-photo' || activeGame === 'listen-find') {
      nextQuizRound(difficulty, activeGame === 'listen-find', activeGame);
    } else if (activeGame === 'mystery-draw') {
      nextMysteryRound();
    } else if (activeGame === 'memory-quiz') {
      setFlippedUids([]);
      setMatchedIds([]);
      setMemoryMoves(0);
      setMemorySeed((s) => s + 1);
    }
    return () => {
      audioPlayer.stopAll();
    };
  }, [activeGame, difficulty, nextMysteryRound, nextQuizRound]);

  const handlePickOption = (picked: KhmerConsonant) => {
    if (feedback?.kind === 'correct') return;
    audioPlayer.unlock();
    if (picked.id === target.id) {
      const nextScore = score + 1;
      setScore(nextScore);
      setStreak((s) => s + 1);
      setFeedback({ kind: 'correct', pickedChar: picked.char });
      audioPlayer.playChime('success');
      void audioPlayer.playSequenceCharThenWord(target.id, 1, 300);
      onScoreUpdate(activeGame, nextScore, 1);
    } else {
      setStreak(0);
      setFeedback({ kind: 'wrong', pickedChar: picked.char });
      audioPlayer.playChime('encourage');
      onPracticeAttempt(target);
    }
  };

  const handleFlipMemory = (uid: string) => {
    audioPlayer.unlock();
    if (flippedUids.length >= 2 || flippedUids.includes(uid)) return;
    const card = memoryCards.find((c) => c.uid === uid);
    if (!card || matchedIds.includes(card.consonant.id)) return;

    audioPlayer.playChime('pop');
    const nextFlipped = [...flippedUids, uid];
    setFlippedUids(nextFlipped);

    if (nextFlipped.length === 2) {
      setMemoryMoves((m) => m + 1);
      const first = memoryCards.find((c) => c.uid === nextFlipped[0]);
      const second = memoryCards.find((c) => c.uid === nextFlipped[1]);
      if (first && second && first.consonant.id === second.consonant.id) {
        const nextMatched = [...matchedIds, first.consonant.id];
        setMatchedIds(nextMatched);
        setFlippedUids([]);
        audioPlayer.playChime('success');
        void audioPlayer.playClip(first.consonant.id, 'char', 1);
        if (nextMatched.length === pairCount) {
          const finalScore = nextMatched.length;
          setScore(finalScore);
          onScoreUpdate('memory-quiz', finalScore, 2);
          audioPlayer.playChime('complete');
        }
      } else {
        audioPlayer.playChime('encourage');
        window.setTimeout(() => {
          setFlippedUids([]);
        }, 780);
      }
    }
  };

  const diffLabel: Record<DifficultyLevel, string> = {
    easy: 'ងាយ',
    medium: 'មធ្យម',
    hard: 'លំបាក',
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-6 md:py-8">
      {/* Header + Difficulty Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#2C241E] md:text-3xl">ល្បែងអប់រំអក្សរខ្មែរ</h1>
          <p className="text-sm text-[#665B52]">
            ជ្រើសរើសល្បែង និងកម្រិតលំបាក (កម្រិតលំបាកប្រើអក្សរស្រដៀងគ្នា)
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-xl border border-[#EDE4D8] bg-[#F5EFE6] p-1">
          {(['easy', 'medium', 'hard'] as DifficultyLevel[]).map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setDifficulty(lvl)}
              className={`whitespace-nowrap rounded-lg px-4 py-2 text-sm font-bold transition-colors ${
                difficulty === lvl
                  ? 'bg-white text-[#DC5442] shadow-xs'
                  : 'text-[#665B52] hover:text-[#2C241E]'
              }`}
            >
              {diffLabel[lvl]}
            </button>
          ))}
        </div>
      </div>

      {/* 4 Game Selector Tabs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {GAME_CARDS.map(({ mode, title, desc, accent, Icon }) => {
          const active = activeGame === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => setActiveGame(mode)}
              className={`card-warm flex flex-col items-start gap-2 rounded-2xl p-4 text-left transition-all ${
                active ? 'ring-2 ring-offset-2' : 'hover:bg-[#FFFDF9]'
              }`}
              style={
                active
                  ? { borderColor: accent, ['--tw-ring-color' as string]: accent }
                  : undefined
              }
            >
              <div className="flex w-full items-center justify-between gap-2">
                <Icon className="h-5 w-5" style={{ color: accent }} />
                <span className="tabular-nums text-xs font-bold text-[#7D6E62]">
                  {`ខ្ពស់បំផុត ${progress.gameHighScores[mode] ?? 0}`}
                </span>
              </div>
              <div className="text-base font-bold text-[#2C241E]">{title}</div>
              <p className="text-xs leading-relaxed text-[#665B52]">{desc}</p>
            </button>
          );
        })}
      </div>

      {/* Active Game Area */}
      <section className="card-warm rounded-3xl p-5 md:p-8">
        {/* Game 1: Match Letter to Photo */}
        {activeGame === 'match-photo' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-[#2C241E]">
                តើរូបភាពនេះចាប់ផ្តើមដោយអក្សរណា?
              </h2>
              <div className="flex items-center gap-4 text-sm font-bold text-[#665B52]">
                <span className="inline-flex items-center gap-1 tabular-nums text-[#CF8314]">
                  <Star className="h-4 w-4 fill-[#CF8314]" /> {score}
                </span>
                <span className="tabular-nums">ជាប់ៗគ្នា: {streak}</span>
              </div>
            </div>

            <div className="mx-auto max-w-sm">
              <PhotoCard
                src={target.imageUrl}
                alt={target.imageAlt}
                fallbackChar="?"
                fallbackWord={target.englishLabel}
                accentColor={target.accentColor}
                aspectClass="aspect-[4/3]"
                className="border border-[#EDE4D8]"
              />
              {feedback?.kind === 'correct' && (
                <p className="mt-2 text-center text-xl font-bold text-[#358357]">
                  {`${target.char} — ${target.word}`}
                </p>
              )}
            </div>

            <div className={`mx-auto grid max-w-xl gap-3 ${options.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
              {options.map((opt) => {
                const isCorrectPick = feedback?.kind === 'correct' && opt.id === target.id;
                const isWrongPick = feedback?.kind === 'wrong' && feedback.pickedChar === opt.char;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handlePickOption(opt)}
                    className={`flex h-24 items-center justify-center rounded-2xl border-2 text-5xl font-normal transition-all active:scale-95 ${
                      isCorrectPick
                        ? 'border-[#358357] bg-[#EFFAF2] text-[#358357]'
                        : isWrongPick
                          ? 'border-[#DC5442] bg-[#FDF1EE] text-[#DC5442]'
                          : 'border-[#EDE4D8] bg-[#FFFBF5] text-[#2C241E] hover:border-[#1D827C]'
                    }`}
                  >
                    {opt.char}
                  </button>
                );
              })}
            </div>

            {feedback && (
              <div className="text-center">
                {feedback.kind === 'correct' ? (
                  <div className="space-y-3">
                    <p className="text-lg font-bold text-[#358357]">អស្ចារ្យណាស់! ពូកែណាស់!</p>
                    <button
                      type="button"
                      onClick={() => nextQuizRound(difficulty, false, activeGame)}
                      className="rounded-xl bg-[#358357] px-6 py-2.5 text-base font-bold text-white hover:bg-[#2B6B46]"
                    >
                      សំណួរបន្ទាប់
                    </button>
                  </div>
                ) : (
                  <p className="text-base font-bold text-[#B83B2A]">
                    មិនទាន់ត្រូវទេ! សាកល្បងរើសម្តងទៀតណា។
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Game 2: Listen & Find the Letter */}
        {activeGame === 'listen-find' && (
          <div className="space-y-6 text-center">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-[#2C241E]">ស្តាប់សំឡេង រួចរើសអក្សរឱ្យត្រូវ</h2>
              <div className="flex items-center gap-4 text-sm font-bold text-[#665B52]">
                <span className="inline-flex items-center gap-1 tabular-nums text-[#CF8314]">
                  <Star className="h-4 w-4 fill-[#CF8314]" /> {score}
                </span>
                <span className="tabular-nums">ជាប់ៗគ្នា: {streak}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                audioPlayer.unlock();
                void audioPlayer.playClip(target.id, 'char', 1);
              }}
              className="mx-auto inline-flex min-h-[56px] items-center gap-3 rounded-2xl bg-[#1D827C] px-8 py-4 text-lg font-bold text-white shadow-sm transition-colors hover:bg-[#176B66]"
            >
              <Volume2 className="h-6 w-6" />
              ចុចស្តាប់សំឡេង
            </button>

            <div className={`mx-auto grid max-w-xl gap-3 ${options.length === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
              {options.map((opt) => {
                const isCorrectPick = feedback?.kind === 'correct' && opt.id === target.id;
                const isWrongPick = feedback?.kind === 'wrong' && feedback.pickedChar === opt.char;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handlePickOption(opt)}
                    className={`flex h-24 items-center justify-center rounded-2xl border-2 text-5xl font-normal transition-all active:scale-95 ${
                      isCorrectPick
                        ? 'border-[#358357] bg-[#EFFAF2] text-[#358357]'
                        : isWrongPick
                          ? 'border-[#DC5442] bg-[#FDF1EE] text-[#DC5442]'
                          : 'border-[#EDE4D8] bg-[#FFFBF5] text-[#2C241E] hover:border-[#1D827C]'
                    }`}
                  >
                    {opt.char}
                  </button>
                );
              })}
            </div>

            {feedback?.kind === 'correct' && (
              <div className="space-y-3">
                <p className="text-lg font-bold text-[#358357]">
                  {`ត្រូវហើយ! ${target.char} — ${target.word}`}
                </p>
                <button
                  type="button"
                  onClick={() => nextQuizRound(difficulty, true, activeGame)}
                  className="rounded-xl bg-[#358357] px-6 py-2.5 text-base font-bold text-white hover:bg-[#2B6B46]"
                >
                  សំណួរបន្ទាប់
                </button>
              </div>
            )}
            {feedback?.kind === 'wrong' && (
              <p className="text-base font-bold text-[#B83B2A]">
                សាកស្តាប់ម្តងទៀត ហើយជ្រើសរើសតួអក្សរត្រូវណា!
              </p>
            )}
          </div>
        )}

        {/* Game 3: Memory Pair Matching */}
        {activeGame === 'memory-quiz' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-[#2C241E]">
                ផ្គូផ្គងកាតអក្សរ ជាមួយរូបភាពពិត
              </h2>
              <div className="flex items-center gap-4 text-sm font-bold text-[#665B52]">
                <span className="tabular-nums">{`ផ្គូផ្គងបាន: ${matchedIds.length}/${pairCount}`}</span>
                <span className="tabular-nums">{`ជំហាន: ${memoryMoves}`}</span>
                <button
                  type="button"
                  onClick={() => {
                    setFlippedUids([]);
                    setMatchedIds([]);
                    setMemoryMoves(0);
                    setMemorySeed((s) => s + 1);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#EDE4D8] bg-white px-3 py-1.5 text-xs font-bold text-[#2C241E] hover:bg-[#F7F1E8]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  លេងថ្មី
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {memoryCards.map((card) => {
                const isMatched = matchedIds.includes(card.consonant.id);
                const isOpen = isMatched || flippedUids.includes(card.uid);
                return (
                  <button
                    key={card.uid}
                    type="button"
                    onClick={() => handleFlipMemory(card.uid)}
                    className={`aspect-square overflow-hidden rounded-2xl border-2 transition-all ${
                      isMatched
                        ? 'border-[#358357] bg-[#F2FBF5]'
                        : isOpen
                          ? 'border-[#3B6FB6] bg-white'
                          : 'border-[#E5D7C4] bg-[#F7EFE3] hover:bg-[#EFE4D3]'
                    }`}
                  >
                    {!isOpen ? (
                      <div className="flex h-full w-full items-center justify-center text-[#A89278]">
                        <HelpCircle className="h-8 w-8" />
                      </div>
                    ) : card.face === 'char' ? (
                      <div className="flex h-full w-full flex-col items-center justify-center p-2">
                        <span
                          className="text-5xl font-normal sm:text-6xl"
                          style={{ color: card.consonant.accentColor }}
                        >
                          {card.consonant.char}
                        </span>
                      </div>
                    ) : (
                      <PhotoCard
                        src={card.consonant.imageUrl}
                        alt={card.consonant.imageAlt}
                        fallbackChar={card.consonant.char}
                        fallbackWord={card.consonant.word}
                        aspectClass="h-full w-full"
                        className="rounded-none"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {matchedIds.length === pairCount && (
              <div className="rounded-2xl border-2 border-[#B5DAC1] bg-[#F4FBF6] p-5 text-center">
                <Trophy className="mx-auto mb-2 h-8 w-8 text-[#CF8314]" />
                <p className="text-lg font-bold text-[#358357]">
                  {`អស្ចារ្យណាស់! កូនផ្គូផ្គងត្រូវទាំង ${pairCount} គូ! (+2 ផ្កាយ)`}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFlippedUids([]);
                    setMatchedIds([]);
                    setMemoryMoves(0);
                    setMemorySeed((s) => s + 1);
                  }}
                  className="mt-3 rounded-xl bg-[#358357] px-5 py-2 text-sm font-bold text-white hover:bg-[#2B6B46]"
                >
                  លេងជុំថ្មី
                </button>
              </div>
            )}
          </div>
        )}

        {/* Game 4: Mystery Drawing (photo stays HIDDEN until child draws target letter correctly!) */}
        {activeGame === 'mystery-draw' && (
          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-[#2C241E]">
                  {`គូរអក្សរ «${mysteryTarget.char}» ដើម្បីបើករូបភាព`}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    audioPlayer.unlock();
                    void audioPlayer.playClip(mysteryTarget.id, 'char', 1);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#C8DFDC] bg-[#EEF7F6] px-3 py-1.5 text-sm font-bold text-[#1D827C]"
                >
                  <Volume2 className="h-4 w-4" />
                  ស្តាប់
                </button>
              </div>

              <DrawingBoard
                consonant={mysteryTarget}
                defaultMode={difficulty === 'easy' ? 'trace' : 'free'}
                hidePhotoHint={!mysteryRevealed}
                showNextButton={true}
                onSuccess={(c) => {
                  setMysteryRevealed(true);
                  const nextScore = score + 1;
                  setScore(nextScore);
                  onCorrectDraw(c);
                  onScoreUpdate('mystery-draw', nextScore, 0);
                }}
                onWrongOrUncertain={onPracticeAttempt}
                onNextLetter={nextMysteryRound}
                successActionLabel="រូបភាពអាថ៌កំបាំងបន្ទាប់"
              />
            </div>

            <div className="flex flex-col justify-center gap-4">
              {mysteryRevealed ? (
                <div className="animate-celebrate-pop space-y-3 rounded-3xl border-2 border-[#B5DAC1] bg-[#F4FBF6] p-5 text-center">
                  <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#358357]">
                    <Eye className="h-4 w-4" />
                    រូបភាពអាថ៌កំបាំងត្រូវបានបើកហើយ!
                  </div>
                  <PhotoCard
                    src={mysteryTarget.imageUrl}
                    alt={mysteryTarget.imageAlt}
                    fallbackChar={mysteryTarget.char}
                    fallbackWord={mysteryTarget.word}
                    aspectClass="aspect-[4/3]"
                  />
                  <div className="text-3xl font-bold text-[#2C241E]">
                    {`${mysteryTarget.char} — ${mysteryTarget.word}`}
                  </div>
                  <p className="text-sm text-[#4E443C]">{mysteryTarget.explanationKh}</p>
                </div>
              ) : (
                <div className="flex aspect-[4/3] flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[#D9CBB9] bg-[#FAF4EC] p-6 text-center">
                  <HelpCircle className="h-14 w-14 text-[#CF8314]" />
                  <p className="text-lg font-bold text-[#2C241E]">រូបភាពអាថ៌កំបាំង</p>
                  <p className="text-sm text-[#665B52]">
                    {`គូរអក្សរ «${mysteryTarget.char}» ឱ្យត្រូវ ដើម្បីមើលថាជាសត្វ ឬវត្ថុអ្វី!`}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
