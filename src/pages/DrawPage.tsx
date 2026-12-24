import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Repeat, Turtle, Volume2 } from 'lucide-react';
import { AutoDrawStage } from '../components/AutoDrawStage';
import { KHMER_CONSONANTS, getConsonantIndex } from '../data/consonants';
import { audioPlayer } from '../lib/audioPlayer';
import { preloadConsonantWindow } from '../lib/preload';
import type { KhmerConsonant, ProgressState } from '../types';

interface DrawPageProps {
  selectedId: string;
  progress: ProgressState;
  onSelectId: (id: string) => void;
  onCorrectDraw: (consonant: KhmerConsonant) => void;
  onPracticeAttempt: (consonant: KhmerConsonant) => void;
  onBack?: () => void;
}

export function DrawPage({
  selectedId,
  progress,
  onSelectId,
  onCorrectDraw,
  onBack,
}: DrawPageProps) {
  const index = getConsonantIndex(selectedId);
  const consonant = KHMER_CONSONANTS[index];
  const nextConsonant = KHMER_CONSONANTS[(index + 1) % KHMER_CONSONANTS.length];

  const [isPlayingLabel, setIsPlayingLabel] = useState<string | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState<boolean>(false);
  const [slowMode, setSlowMode] = useState<boolean>(false);
  const playSeqRef = useRef<number>(0);

  // Preload photos/audio when changing letters (AutoDrawStage owns auto-play narration)
  useEffect(() => {
    playSeqRef.current += 1;
    setIsAudioLoading(false);
    setIsPlayingLabel(null);
    preloadConsonantWindow(consonant.id, 2, true);

    return () => {
      playSeqRef.current += 1;
      audioPlayer.stopAll();
    };
  }, [consonant.id]);

  const handlePlay = async (rate = 1, label = 'play') => {
    audioPlayer.unlock();
    if (label === 'slow') {
      setSlowMode(true);
    } else if (label === 'play') {
      setSlowMode(false);
    }
    const seq = ++playSeqRef.current;
    setIsPlayingLabel(label);
    await audioPlayer.playSequenceCharThenWord(consonant.id, rate, rate < 1 ? 600 : 450, {
      onLoadingChange: (loading) => {
        if (playSeqRef.current === seq) setIsAudioLoading(loading);
      },
    });
    if (playSeqRef.current === seq) {
      setIsAudioLoading(false);
      setIsPlayingLabel(null);
    }
  };

  const handleRepeatPhrase = async () => {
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
    audioPlayer.unlock();
    playSeqRef.current += 1;
    audioPlayer.stopAll();
    onSelectId(id);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-5 md:px-6 md:py-6">
      {onBack && (
        <button
          type="button"
          onClick={() => {
            audioPlayer.stopAll();
            onBack();
          }}
          className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-2xl border border-[#EDE4D8] bg-white px-4 py-2 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#FAF4EC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D827C]"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>ត្រឡប់ទៅអក្សរទាំង ៣៣</span>
        </button>
      )}

      {/* Single Focused Stage: Auto AI Drawing -> Hides canvas & reveals Image WITH Letter on it + Voice */}
      <section className="card-warm rounded-3xl p-5 md:p-7">
        {/* Compact Header Row: Letter Title + Simple Voice Buttons */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h1 className="text-3xl font-bold text-[#2C241E]">
              {`អក្សរ ${consonant.char}`}
            </h1>
            <span className="tabular-nums text-sm font-bold text-[#7D6E62]">
              {`${consonant.order} / 33`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePlay(1, 'play')}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#1D827C] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#176B66] ${
                isPlayingLabel === 'play' ? 'ring-2 ring-[#1D827C]/35 ring-offset-1' : ''
              }`}
            >
              {isAudioLoading && isPlayingLabel === 'play' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <Volume2 className={`h-4 w-4 shrink-0 ${isPlayingLabel === 'play' ? 'animate-pulse' : ''}`} />
              )}
              <span>ស្តាប់</span>
            </button>

            <button
              type="button"
              onClick={() => void handlePlay(0.75, 'slow')}
              aria-pressed={slowMode}
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 py-2 text-sm font-bold transition-colors ${
                slowMode
                  ? 'border-[#1D827C] bg-[#1D827C]/15 text-[#145E5A]'
                  : 'border-[#C8DFDC] bg-[#EEF7F6] text-[#1D827C] hover:bg-[#DFEFED]'
              } ${isPlayingLabel === 'slow' ? 'ring-2 ring-[#1D827C]/30 ring-offset-1' : ''}`}
            >
              {isAudioLoading && isPlayingLabel === 'slow' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <Turtle className={`h-4 w-4 shrink-0 ${isPlayingLabel === 'slow' ? 'animate-pulse' : ''}`} />
              )}
              <span>យឺតៗ</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRepeatPhrase()}
              aria-label="ស្តាប់ម្ដងទៀត"
              className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#EDE4D8] bg-[#FFFBF5] px-3 py-2 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#F5EFE6] ${
                isPlayingLabel === 'repeat' ? 'ring-2 ring-[#DC5442]/25 ring-offset-1' : ''
              }`}
            >
              {isAudioLoading && isPlayingLabel === 'repeat' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              ) : (
                <Repeat className={`h-4 w-4 shrink-0 ${isPlayingLabel === 'repeat' ? 'animate-pulse' : ''}`} />
              )}
              <span className="hidden sm:inline">ម្ដងទៀត</span>
            </button>
          </div>
        </div>

        <AutoDrawStage
          consonant={consonant}
          nextConsonant={nextConsonant}
          muted={progress.muted}
          slowMode={slowMode}
          onCompleteDraw={onCorrectDraw}
          onNextLetter={() => goTo(nextConsonant.id)}
          onPlayStateChange={(label) => {
            if (label !== null || isPlayingLabel !== 'repeat') {
              setIsPlayingLabel(label);
            }
          }}
        />
      </section>
    </div>
  );
}
