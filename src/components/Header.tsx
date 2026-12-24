import { Star, Volume2, VolumeX } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  muted: boolean;
  stars: number;
  masteredCount: number;
  onToggleMute: () => void;
  onGoHome?: () => void;
}

export function Header({ muted, stars, masteredCount, onToggleMute, onGoHome }: HeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#EDE4D8] bg-[#FFFBF5]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3 md:px-6">
        {onGoHome ? (
          <button
            type="button"
            onClick={onGoHome}
            className="shrink-0 whitespace-nowrap text-left text-lg font-bold tracking-tight text-[#DC5442] transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC5442] md:text-2xl"
          >
            អក្សរខ្មែររីករាយ
          </button>
        ) : (
          <div className="shrink-0 whitespace-nowrap text-lg font-bold tracking-tight text-[#DC5442] md:text-2xl">
            អក្សរខ្មែររីករាយ
          </div>
        )}

        <div className="flex items-center gap-2">
          <PWAInstallButton />
          <div
            aria-label={`ផ្កាយ ${stars} និងគូរត្រូវ ${masteredCount} លើ 33`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#EBD6AE] bg-[#FEF9EE] px-3 py-1.5 text-sm font-bold text-[#8E5B10]"
          >
            <Star className="h-4 w-4 fill-[#CF8314] text-[#CF8314]" />
            <span className="tabular-nums">{stars}</span>
            <span className="text-[#C8B28E]">·</span>
            <span className="tabular-nums text-[#1D827C]">{`${masteredCount}/33`}</span>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'បើកសំឡេង (Unmute)' : 'បិទសំឡេង (Mute)'}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 py-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D827C] ${
              muted
                ? 'border-[#E6C3BC] bg-[#FDF1EE] text-[#B83B2A] hover:bg-[#F9E3DE]'
                : 'border-[#C8DFDC] bg-[#EEF7F6] text-[#1D827C] hover:bg-[#DFEFED]'
            }`}
          >
            {muted ? <VolumeX className="h-4 w-4 shrink-0" /> : <Volume2 className="h-4 w-4 shrink-0" />}
            <span className="hidden sm:inline">{muted ? 'បិទសំឡេង' : 'សំឡេង'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
