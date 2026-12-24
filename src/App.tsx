import { useCallback, useEffect, useState } from 'react';
import { AlphabetGridPage } from './components/AlphabetGridPage';
import { Header } from './components/Header';
import { OfflineIndicator } from './components/OfflineIndicator';
import { audioPlayer } from './lib/audioPlayer';
import { imagePack } from './lib/imagePack';
import { ensureKhmerFontLoaded } from './lib/recognition';
import {
  loadProgress,
  recordCorrectDraw,
  recordPracticeAttempt,
  saveProgress,
} from './lib/storage';
import { DrawPage } from './pages/DrawPage';
import type { KhmerConsonant, ProgressState } from './types';

export default function App() {
  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const [selectedId, setSelectedId] = useState<string>(() => loadProgress().lastSelectedId || '01');
  const [view, setView] = useState<'grid' | 'detail'>('grid');

  useEffect(() => {
    audioPlayer.setMuted(progress.muted);
  }, [progress.muted]);

  useEffect(() => {
    void ensureKhmerFontLoaded();
    void imagePack.loadImagePack();
    audioPlayer.warmAllInBackground(selectedId);
    return () => {
      audioPlayer.cancelBackgroundWarm();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleMute = useCallback(() => {
    setProgress((prev) => {
      const next = saveProgress({ ...prev, muted: !prev.muted });
      audioPlayer.setMuted(next.muted);
      return next;
    });
  }, []);

  const handleSelectId = useCallback((id: string) => {
    setSelectedId(id);
    setProgress((prev) => saveProgress({ ...prev, lastSelectedId: id }));
  }, []);

  const handleOpenLetterDetail = useCallback((id: string) => {
    audioPlayer.unlock();
    audioPlayer.stopAll();
    setSelectedId(id);
    setProgress((prev) => saveProgress({ ...prev, lastSelectedId: id }));
    setView('detail');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleBackToGrid = useCallback(() => {
    audioPlayer.stopAll();
    setView('grid');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleCorrectDraw = useCallback((consonant: KhmerConsonant) => {
    setProgress((prev) => recordCorrectDraw(prev, consonant.id));
  }, []);

  const handlePracticeAttempt = useCallback((consonant: KhmerConsonant) => {
    setProgress((prev) => recordPracticeAttempt(prev, consonant.id));
  }, []);

  return (
    <div className="min-h-screen bg-[#FFFBF5] text-[#2C241E]">
      <Header
        muted={progress.muted}
        stars={progress.stars}
        masteredCount={progress.drawnMasteredIds.length}
        onToggleMute={handleToggleMute}
        onGoHome={handleBackToGrid}
      />

      <main className="pb-10">
        {view === 'grid' ? (
          <AlphabetGridPage
            selectedId={selectedId}
            progress={progress}
            onSelectLetter={handleOpenLetterDetail}
          />
        ) : (
          <DrawPage
            selectedId={selectedId}
            progress={progress}
            onSelectId={handleSelectId}
            onCorrectDraw={handleCorrectDraw}
            onPracticeAttempt={handlePracticeAttempt}
            onBack={handleBackToGrid}
          />
        )}
      </main>
      <OfflineIndicator />
    </div>
  );
}
