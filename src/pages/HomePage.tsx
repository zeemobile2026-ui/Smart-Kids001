import { BookOpen, Check, Gamepad2, Pencil, Star } from 'lucide-react';
import { KHMER_CONSONANTS } from '../data/consonants';
import type { KhmerConsonant, PageId, ProgressState } from '../types';

interface HomePageProps {
  progress: ProgressState;
  onNavigate: (page: PageId) => void;
  onSelectConsonant: (consonant: KhmerConsonant, targetPage: PageId) => void;
}

export function HomePage({ progress, onNavigate, onSelectConsonant }: HomePageProps) {
  const learnedSet = new Set(progress.learnedIds);
  const masteredSet = new Set(progress.drawnMasteredIds);
  const learnedCount = progress.learnedIds.length;
  const pct = Math.round((learnedCount / KHMER_CONSONANTS.length) * 100);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 md:px-6 md:py-10">
      {/* Warm inviting Hero Section */}
      <section className="card-warm rounded-3xl p-6 md:p-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <h1 className="text-3xl font-bold leading-snug text-[#2C241E] [text-wrap:balance] sm:text-4xl lg:text-5xl">
              អក្សរខ្មែររីករាយ
            </h1>
            <p className="text-lg leading-relaxed text-[#665B52] sm:text-xl">
              រៀនអក្សរខ្មែរ តាមរយៈការគូរ និងស្គាល់សត្វ
            </p>

            {/* Quick Action Buttons */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('learn')}
                className="inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-2xl bg-[#DC5442] px-6 py-3 text-base font-bold text-white shadow-xs transition-colors hover:bg-[#C14535] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC5442]"
              >
                <BookOpen className="h-5 w-5" />
                ចាប់ផ្តើមរៀន
              </button>

              <button
                type="button"
                onClick={() => onNavigate('draw')}
                className="inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-2xl bg-[#1D827C] px-6 py-3 text-base font-bold text-white shadow-xs transition-colors hover:bg-[#176B66] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D827C]"
              >
                <Pencil className="h-5 w-5" />
                គូរអក្សរ
              </button>

              <button
                type="button"
                onClick={() => onNavigate('games')}
                className="inline-flex min-h-[48px] items-center gap-2 whitespace-nowrap rounded-2xl border border-[#E5D7C4] bg-[#FEF7EC] px-6 py-3 text-base font-bold text-[#8E5B10] transition-colors hover:bg-[#FBEFDC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CF8314]"
              >
                <Gamepad2 className="h-5 w-5" />
                លេងល្បែង
              </button>
            </div>
          </div>

          {/* Clean Progress Summary */}
          <div className="flex min-w-[240px] flex-col gap-3 rounded-2xl bg-[#FAF4EC] p-5">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-bold text-[#665B52]">វឌ្ឍនភាពសរុប</span>
              <span className="tabular-nums text-base font-bold text-[#1D827C]">
                {learnedCount} / 33 ({pct}%)
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E8DDD0]">
              <div
                className="h-full rounded-full bg-[#1D827C] transition-transform duration-300 origin-left"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, learnedCount / 33))})` }}
              />
            </div>
            <div className="flex items-center justify-between border-t border-[#EAE0D2] pt-3 text-sm text-[#665B52]">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#2C241E]">
                <Star className="h-4 w-4 fill-[#CF8314] text-[#CF8314]" />
                <span className="tabular-nums">{progress.stars}</span> ផ្កាយ
              </span>
              <span className="tabular-nums">
                គូរត្រូវ {progress.drawnMasteredIds.length}/33
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* All 33 Khmer Consonants Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-2xl font-bold text-[#2C241E]">ព្យញ្ជនៈខ្មែរទាំង ៣៣ តួ</h2>
          <p className="text-sm text-[#665B52]">
            ចុចលើតួអក្សរណាមួយ ដើម្បីរៀន និងស្តាប់សំឡេង
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-11">
          {KHMER_CONSONANTS.map((c) => {
            const isMastered = masteredSet.has(c.id);
            const isLearned = learnedSet.has(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectConsonant(c, 'learn')}
                className="card-warm card-warm-hover group relative flex flex-col items-center justify-between rounded-2xl px-2 py-4 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D827C]"
                style={{
                  borderColor: isMastered ? '#B5DAC1' : isLearned ? '#C7DFDC' : undefined,
                  backgroundColor: isMastered ? '#F5FBF7' : '#FFFFFF',
                }}
              >
                <span className="tabular-nums absolute left-2 top-1.5 text-[11px] font-bold text-[#9A8C7E]">
                  {c.id}
                </span>
                {isMastered && (
                  <span
                    aria-label="គូរបានត្រឹមត្រូវ"
                    className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#358357] text-white"
                  >
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                )}
                <span
                  className="mt-2 text-4xl font-normal leading-tight transition-transform group-hover:scale-110"
                  style={{ color: c.accentColor }}
                >
                  {c.char}
                </span>
                <span className="mt-1 truncate text-xs font-bold text-[#665B52]">
                  {c.word}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
