import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Loader2,
  Pencil,
  Repeat,
  Turtle,
  Volume2,
} from 'lucide-react';
import { PhotoCard } from '../components/PhotoCard';
import { getAudioEntryById } from '../data/audioManifest';
import { KHMER_CONSONANTS, getConsonantIndex } from '../data/consonants';
import { audioPlayer } from '../lib/audioPlayer';
import { preloadConsonantWindow } from '../lib/preload';
import type { KhmerConsonant } from '../types';

interface LearnPageProps {
  selectedId: string;
  muted: boolean;
  onSelectId: (id: string) => void;
  onMarkLearned: (id: string) => void;
  onPracticeDraw: (consonant: KhmerConsonant) => void;
}

function HighlightedWord({ word, highlightIndex, color }: { word: string; highlightIndex?: number; color: string }) {
  if (highlightIndex === undefined) {
    return (
      <span>
        <span style={{ color }}>{word.charAt(0)}</span>
        {word.slice(1)}
      </span>
    );
  }
  const chars = Array.from(word);
  return (
    <span>
      {chars.map((ch, idx) => (
        <span key={`${ch}-${idx}`} style={idx === highlightIndex ? { color, textDecoration: 'underline' } : undefined}>
          {ch}
        </span>
      ))}
    </span>
  );
}

export function LearnPage({ selectedId, muted, onSelectId, onMarkLearned, onPracticeDraw }: LearnPageProps) {
  const index = getConsonantIndex(selectedId);
  const consonant = KHMER_CONSONANTS[index];
  const prevConsonant = KHMER_CONSONANTS[(index - 1 + KHMER_CONSONANTS.length) % KHMER_CONSONANTS.length];
  const nextConsonant = KHMER_CONSONANTS[(index + 1) % KHMER_CONSONANTS.length];
  const audioEntry = getAudioEntryById(consonant.id);
  const [isPlayingLabel, setIsPlayingLabel] = useState<string | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState<boolean>(false);
  const playSeqRef = useRef<number>(0);

  useEffect(() => {
    const seq = ++playSeqRef.current;
    setIsAudioLoading(false);
    setIsPlayingLabel(null);
    preloadConsonantWindow(consonant.id, 2, true);
    onMarkLearned(consonant.id);

    let autoPlayTimer: number | null = null;
    if (!muted) {
      autoPlayTimer = window.setTimeout(() => {
        if (playSeqRef.current !== seq || audioPlayer.isMuted()) return;
        setIsPlayingLabel('play');
        void audioPlayer
          .playSequenceCharThenWord(consonant.id, 1, 300, {
            onLoadingChange: (loading) => {
              if (playSeqRef.current === seq) setIsAudioLoading(loading);
            },
          })
          .finally(() => {
            if (playSeqRef.current === seq) {
              setIsAudioLoading(false);
              setIsPlayingLabel(null);
            }
          });
      }, 120);
    }

    return () => {
      playSeqRef.current += 1;
      if (autoPlayTimer !== null) {
        window.clearTimeout(autoPlayTimer);
      }
      audioPlayer.stopAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consonant.id]);

  const handlePlayPhrase = async (rate = 1, label = 'play') => {
    audioPlayer.unlock();
    const seq = ++playSeqRef.current;
    setIsPlayingLabel(label);
    await audioPlayer.playSequenceCharThenWord(consonant.id, rate, rate < 1 ? 450 : 300, {
      onLoadingChange: (loading) => {
        if (playSeqRef.current === seq) setIsAudioLoading(loading);
      },
    });
    if (playSeqRef.current === seq) {
      setIsAudioLoading(false);
      setIsPlayingLabel(null);
    }
  };

  const handleRepeat = async () => {
    audioPlayer.unlock();
    const seq = ++playSeqRef.current;
    setIsPlayingLabel('repeat');
    await audioPlayer.playClip(consonant.id, 'phrase', 1, {
      onLoadingChange: (loading) => {
        if (playSeqRef.current === seq) setIsAudioLoading(loading);
      },
    });
    if (playSeqRef.current === seq) {
      setIsAudioLoading(false);
      setIsPlayingLabel(null);
    }
  };

  const goTo = (id: string) => {
    playSeqRef.current += 1;
    audioPlayer.stopAll();
    onSelectId(id);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 md:px-6 md:py-8">
      {/* Compact Letter Strip Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2" role="tablist" aria-label="ជ្រើសរើសព្យញ្ជនៈ">
        {KHMER_CONSONANTS.map((c) => {
          const active = c.id === consonant.id;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => goTo(c.id)}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-xl transition-colors ${
                active
                  ? 'border-[#1D827C] bg-[#1D827C] font-bold text-white'
                  : 'border-[#EDE4D8] bg-white text-[#2C241E] hover:bg-[#F7F1E8]'
              }`}
            >
              {c.char}
            </button>
          );
        })}
      </div>

      {/* Main Learning Card */}
      <article className="card-warm overflow-hidden rounded-3xl p-5 md:p-8">
        <div className="grid items-stretch gap-8 lg:grid-cols-2">
          {/* Left: Real Photograph */}
          <div className="flex flex-col gap-3">
            <PhotoCard
              src={consonant.imageUrl}
              alt={consonant.imageAlt}
              fallbackChar={consonant.char}
              fallbackWord={consonant.word}
              accentColor={consonant.accentColor}
              aspectClass="aspect-[4/3] lg:h-full"
              className="rounded-2xl border border-[#EDE4D8]"
            />
            <div className="flex items-center justify-between text-xs text-[#7D6E62]">
              <span>{consonant.englishLabel}</span>
              <span className="tabular-nums">លេខរៀង {consonant.order} / 33</span>
            </div>
          </div>

          {/* Right: Large Letter, Word, Audio Controls & Explanation */}
          <div className="flex flex-col justify-between gap-6">
            <div className="space-y-4">
              {/* Quiet unboxed metadata line */}
              <div className="flex flex-wrap items-center gap-2 text-sm text-[#665B52]">
                <span>ពួក {consonant.series}</span>
                <span aria-hidden="true">·</span>
                <span>{consonant.seriesNote}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{consonant.romanization}</span>
              </div>

              {/* Large Consonant + Vocabulary Word */}
              <div className="flex items-center gap-5">
                <button
                  type="button"
                  onClick={() => {
                    audioPlayer.unlock();
                    void audioPlayer.playClip(consonant.id, 'char', 1);
                  }}
                  title="ចុចដើម្បីស្តាប់សំឡេងតួអក្សរ"
                  className="flex h-28 w-28 shrink-0 items-center justify-center rounded-3xl border-2 bg-[#FFFBF5] text-7xl font-normal transition-transform hover:scale-105 active:scale-95 sm:h-32 sm:w-32 sm:text-8xl"
                  style={{ borderColor: `${consonant.accentColor}40`, color: consonant.accentColor }}
                >
                  {consonant.char}
                </button>

                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={() => {
                      audioPlayer.unlock();
                      void audioPlayer.playClip(consonant.id, 'word', 1);
                    }}
                    className="text-left text-4xl font-bold text-[#2C241E] hover:opacity-80 sm:text-5xl"
                  >
                    <HighlightedWord
                      word={consonant.word}
                      highlightIndex={consonant.wordHighlightIndex}
                      color={consonant.accentColor}
                    />
                  </button>
                  <p className="text-sm text-[#665B52]">
                    {consonant.wordRomanization} · {consonant.englishLabel}
                  </p>
                </div>
              </div>

              {/* Child-friendly explanation */}
              <p className="text-base leading-relaxed text-[#3F352E] md:text-lg">
                {consonant.explanationKh}
              </p>

              {/* Honest rare-letter note when applicable */}
              {consonant.usageNoteKh && (
                <p className="rounded-2xl border border-[#EBD6AE] bg-[#FEF9EE] px-4 py-3 text-sm font-bold leading-relaxed text-[#8B5A0E]">
                  {consonant.usageNoteKh}
                </p>
              )}

              {/* Audio Controls */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handlePlayPhrase(1, 'play')}
                  className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl bg-[#1D827C] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#176B66]"
                >
                  {isAudioLoading && isPlayingLabel === 'play' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                  {isAudioLoading && isPlayingLabel === 'play'
                    ? 'កំពុងផ្ទុក...'
                    : isPlayingLabel === 'play'
                      ? 'កំពុងចាក់...'
                      : 'ស្តាប់'}
                </button>

                <button
                  type="button"
                  onClick={() => void handlePlayPhrase(0.75, 'slow')}
                  className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl border border-[#C8DFDC] bg-[#EEF7F6] px-4 py-2.5 text-sm font-bold text-[#1D827C] transition-colors hover:bg-[#DFEFED]"
                >
                  {isAudioLoading && isPlayingLabel === 'slow' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Turtle className="h-4 w-4" />
                  )}
                  {isAudioLoading && isPlayingLabel === 'slow'
                    ? 'កំពុងផ្ទុក...'
                    : isPlayingLabel === 'slow'
                      ? 'កំពុងចាក់...'
                      : 'ស្តាប់យឺតៗ'}
                </button>

                <button
                  type="button"
                  onClick={() => void handleRepeat()}
                  className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-xl border border-[#EDE4D8] bg-white px-4 py-2.5 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#F7F1E8]"
                >
                  {isAudioLoading && isPlayingLabel === 'repeat' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Repeat className="h-4 w-4" />
                  )}
                  {isAudioLoading && isPlayingLabel === 'repeat' ? 'កំពុងផ្ទុក...' : 'ស្តាប់ម្ដងទៀត'}
                </button>
              </div>

              {audioEntry && !audioEntry.verifiedNative && (
                <p className="text-xs text-[#8C7E72]">
                  ប្រភពសំឡេង៖ ឯកសារ TTS បណ្តោះអាសន្ន (មិនទាន់បានផ្ទៀងផ្ទាត់ដោយអ្នកនិយាយខ្មែរផ្ទាល់ទេ)
                </p>
              )}
            </div>

            {/* Primary CTA to Draw this letter */}
            <div className="border-t border-[#EDE4D8] pt-5">
              <button
                type="button"
                onClick={() => {
                  audioPlayer.stopAll();
                  onPracticeDraw(consonant);
                }}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#DC5442] px-6 py-3 text-base font-bold text-white transition-colors hover:bg-[#C14535] sm:w-auto"
              >
                <Pencil className="h-5 w-5" />
                {`ហាត់គូរអក្សរ ${consonant.char}`}
              </button>
            </div>
          </div>
        </div>
      </article>

      {/* Previous / Next Consonant Navigation */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => goTo(prevConsonant.id)}
          className="inline-flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-2xl border border-[#EDE4D8] bg-white px-4 py-2.5 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#F7F1E8] sm:text-base"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{`មុន: ${prevConsonant.char}`}</span>
        </button>

        <button
          type="button"
          onClick={() => goTo(nextConsonant.id)}
          className="inline-flex min-h-[46px] items-center gap-2 whitespace-nowrap rounded-2xl border border-[#EDE4D8] bg-white px-4 py-2.5 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#F7F1E8] sm:text-base"
        >
          <span>{`បន្ទាប់: ${nextConsonant.char}`}</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
