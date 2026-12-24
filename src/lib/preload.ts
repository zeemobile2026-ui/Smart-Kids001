import { KHMER_CONSONANTS, getConsonantIndex } from '../data/consonants';
import { audioPlayer } from './audioPlayer';
import { imagePack } from './imagePack';

const preloadedImages = new Set<string>();

export function preloadImage(url: string): void {
  if (typeof window === 'undefined' || preloadedImages.has(url)) return;
  if (imagePack.isLoaded() || imagePack.isReadyInMemory(url)) {
    preloadedImages.add(url);
    return;
  }
  if (!imagePack.isStarted()) {
    void imagePack.loadImagePack();
  }
  if (imagePack.isStarted()) {
    preloadedImages.add(url);
    return;
  }
  preloadedImages.add(url);
  const img = new Image();
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.src = url;
}

/**
 * Ensure packed photos and audio clips (char + word prioritized)
 * are ready immediately for the current and upcoming consonants.
 */
export function preloadConsonantWindow(currentId: string, countAhead = 2, includePhrase = false): void {
  void imagePack.loadImagePack();

  const startIdx = getConsonantIndex(currentId);
  const current = KHMER_CONSONANTS[startIdx];
  if (current) {
    audioPlayer.preloadConsonantAudio(current.id, includePhrase);
  }

  for (let offset = 1; offset <= countAhead; offset++) {
    const consonant = KHMER_CONSONANTS[(startIdx + offset) % KHMER_CONSONANTS.length];
    if (consonant) {
      audioPlayer.preloadConsonantAudio(consonant.id, false);
    }
  }
}
