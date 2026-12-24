import { Check } from 'lucide-react';
import { KHMER_CONSONANTS } from '../data/consonants';
import type { ProgressState } from '../types';

interface AlphabetGridPageProps {
  selectedId: string;
  progress: ProgressState;
  onSelectLetter: (id: string) => void;
}

export function AlphabetGridPage({
  selectedId,
  progress,
  onSelectLetter,
}: AlphabetGridPageProps) {
  const masteredSet = new Set(progress.drawnMasteredIds);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 md:px-6 md:py-10">
      <section
        aria-labelledby="consonant-grid-title"
        className="card-warm rounded-3xl p-5 sm:p-6 md:p-8"
      >
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 id="consonant-grid-title" className="text-2xl font-bold text-[#2C241E] sm:text-3xl">
              ជ្រើសរើសអក្សរ ក ដល់ អ
            </h1>
            <p className="mt-1 text-sm text-[#665B52] sm:text-base">
              ចុចលើតួអក្សរណាមួយ ដើម្បីមើលមេរៀន គំនូរ រូបភាព និងស្តាប់សំឡេង
            </p>
          </div>
          <span className="tabular-nums text-sm font-bold text-[#1D827C]">
            {`${masteredSet.size} / 33`}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-2.5 sm:grid-cols-7 md:grid-cols-9 lg:grid-cols-11 sm:gap-3">
          {KHMER_CONSONANTS.map((c) => {
            const active = c.id === selectedId;
            const mastered = masteredSet.has(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-label={`អក្សរ ${c.char} (${c.word})`}
                onClick={() => onSelectLetter(c.id)}
                className={`relative flex min-h-[64px] items-center justify-center rounded-2xl border-2 text-3xl transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D827C] sm:min-h-[70px] sm:text-4xl ${
                  mastered
                    ? 'border-[#B5DAC1] bg-[#F4FBF6] hover:bg-[#E7F5EC]'
                    : active
                      ? 'border-[#DC5442]/40 bg-[#FDF2EF] hover:bg-[#FCE8E3]'
                      : 'border-[#EDE4D8] bg-white hover:bg-[#FAF4EC]'
                }`}
                style={{ color: c.accentColor }}
              >
                {c.char}
                {mastered && (
                  <Check
                    aria-hidden="true"
                    className="absolute right-1.5 top-1.5 h-3.5 w-3.5 text-[#358357]"
                    strokeWidth={3}
                  />
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
