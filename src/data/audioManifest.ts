import type { AudioManifestEntry } from '../types';

const BASE_AUDIO_PATH = '/src/assets/audio';

const ENTRIES: Array<{ id: string; char: string; notes?: string }> = [
  { id: '01', char: 'ក', notes: 'Phrase uses «ក — កង្កែប»' },
  { id: '02', char: 'ខ' },
  { id: '03', char: 'គ', notes: 'Phrase uses «គ — គីង្គក់»' },
  { id: '04', char: 'ឃ' },
  { id: '05', char: 'ង' },
  { id: '06', char: 'ច' },
  { id: '07', char: 'ឆ' },
  { id: '08', char: 'ជ' },
  { id: '09', char: 'ឈ' },
  { id: '10', char: 'ញ' },
  { id: '11', char: 'ដ' },
  { id: '12', char: 'ឋ' },
  { id: '13', char: 'ឌ' },
  { id: '14', char: 'ឍ', notes: 'Phrase uses «ឍ — ឍាមរ៉ា»' },
  { id: '15', char: 'ណ' },
  { id: '16', char: 'ត' },
  { id: '17', char: 'ថ' },
  { id: '18', char: 'ទ' },
  { id: '19', char: 'ធ' },
  { id: '20', char: 'ន' },
  { id: '21', char: 'ប' },
  { id: '22', char: 'ផ' },
  { id: '23', char: 'ព' },
  { id: '24', char: 'ភ' },
  { id: '25', char: 'ម' },
  { id: '26', char: 'យ' },
  { id: '27', char: 'រ' },
  { id: '28', char: 'ល' },
  { id: '29', char: 'វ' },
  { id: '30', char: 'ស' },
  { id: '31', char: 'ហ' },
  { id: '32', char: 'ឡ' },
  { id: '33', char: 'អ' },
];

/**
 * Typed audio manifest for all 33 Khmer consonants.
 * All bundled MP3 clips are currently generated via static build-time Khmer TTS
 * and honestly flagged with source: "unverified_tts" and verifiedNative: false
 * until native Cambodian Khmer speaker recordings replace them.
 */
export const AUDIO_MANIFEST: Record<string, AudioManifestEntry> = Object.fromEntries(
  ENTRIES.map(({ id, char, notes }) => [
    id,
    {
      id,
      char,
      charFile: `${BASE_AUDIO_PATH}/${id}_char.mp3`,
      wordFile: `${BASE_AUDIO_PATH}/${id}_word.mp3`,
      phraseFile: `${BASE_AUDIO_PATH}/${id}.mp3`,
      source: 'unverified_tts',
      verifiedNative: false,
      notes,
    } satisfies AudioManifestEntry,
  ]),
);

export const AUDIO_MANIFEST_LIST: AudioManifestEntry[] = ENTRIES.map(({ id }) => AUDIO_MANIFEST[id]);

export function getAudioEntryById(id: string): AudioManifestEntry | undefined {
  return AUDIO_MANIFEST[id];
}

export function getVerifiedNativeCount(): number {
  return AUDIO_MANIFEST_LIST.filter((entry) => entry.verifiedNative).length;
}
