import { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="ដំឡើងកម្មវិធី"
        className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#C8DFDC] bg-[#1D827C] px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-[#176B66]"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">ដំឡើង</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="ដំឡើងលើ iPhone / iPad"
          className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#EDE4D8] bg-white px-3 py-2 text-sm font-bold text-[#2C241E] transition-colors hover:bg-[#F5EFE6]"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">ដំឡើង</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-3xl border border-[#EDE4D8] bg-[#FFFBF5] p-6 shadow-xl">
              <h3 className="text-lg font-bold text-[#2C241E]">
                ដំឡើងលើ iPhone / iPad
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#574B41]">
                1. ចុចប៊ូតុង <strong>Share</strong> នៅក្នុង Safari។
                <br />
                2. អូសចុះក្រោម ហើយចុច <strong>Add to Home Screen</strong>។
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-xl bg-[#1D827C] py-2.5 text-sm font-bold text-white hover:bg-[#176B66]"
              >
                បិទ
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
