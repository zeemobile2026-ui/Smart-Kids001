import { AUDIO_MANIFEST_LIST, getAudioEntryById } from '../data/audioManifest';
import { parseAudioPack, unpackAudioPackToMap } from './audioPack';

const CACHE_NAME = 'happy-khmer-audio-v7';
const AUDIO_PACK_URL = '/audio-pack.bin?v=6';

// Minimal valid silent 1-sample WAV for unlocking iOS Safari / Android Chrome HTMLAudioElement
const SILENT_WAV_DATA_URL =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

// Only show a loading indicator if playback genuinely waits beyond this threshold.
// Packed in-memory clips play in ~0-5ms so they never flash a spinner.
const LOADING_INDICATOR_DELAY_MS = 400;

// Short timeout when attempting to resume a suspended AudioContext before falling back
const RESUME_TIMEOUT_MS = 180;

interface LoadingOptions {
  onLoadingChange?: (loading: boolean) => void;
}

class KhmerAudioPlayer {
  private audioEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private activeSource: AudioBufferSourceNode | null = null;

  // Tier 1: Decoded Web Audio buffers for near-zero-latency playback (~0-5ms)
  private decodedBufferCache = new Map<string, AudioBuffer>();
  private inflightDecodes = new Map<string, Promise<AudioBuffer | null>>();

  // Tier 2: Raw MP3 bytes in memory (populated in 1 request by audio-pack.bin)
  private rawBytesCache = new Map<string, ArrayBuffer>();
  private inflightFetches = new Map<string, Promise<ArrayBuffer | null>>();

  // Single-request pack loader promise
  private packLoadPromise: Promise<boolean> | null = null;
  private packLoaded = false;

  // Tier 3: Object URL cache strictly for HTMLAudioElement fallback
  private objectUrlCache = new Map<string, string>();

  private playbackToken = 0;
  private activeTimers = new Set<number>();
  private muted = false;
  private unlocked = false;
  private warmStarted = false;
  private warmCancelled = false;
  private decodeQueueStarted = false;

  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.preload = 'auto';
      this.audioEl.crossOrigin = 'anonymous';
    }
    return this.audioEl;
  }

  private ensureAudioContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.audioCtx = new Ctx();
      }
    }
    return this.audioCtx;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopAll();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  /**
   * Synchronously checks if the char + word clips for a consonant are already ready in memory.
   */
  public isReadyInMemory(id: string): boolean {
    const entry = getAudioEntryById(id);
    if (!entry || entry.source === 'missing') return false;
    return (
      (this.decodedBufferCache.has(entry.charFile) || this.rawBytesCache.has(entry.charFile)) &&
      (this.decodedBufferCache.has(entry.wordFile) || this.rawBytesCache.has(entry.wordFile))
    );
  }

  /**
   * Prime/unlock both Web Audio API AudioContext and fallback HTMLAudioElement
   * on the first user gesture so iOS Safari and Android Chrome allow automatic
   * playback immediately after async recognition completes.
   */
  public unlock(): void {
    const ctx = this.ensureAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }

    if (this.unlocked) {
      return;
    }
    this.unlocked = true;

    // Kick off decoding of all packed bytes now that AudioContext is primed
    this.scheduleDecodeAll();

    const el = this.ensureAudioElement();
    if (el) {
      const prevMuted = el.muted;
      el.muted = true;
      el.src = SILENT_WAV_DATA_URL;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            el.pause();
            el.muted = prevMuted;
          })
          .catch(() => {
            el.muted = prevMuted;
          });
      } else {
        el.muted = prevMuted;
      }
    }
  }

  /**
   * Stop any active audio playback (Web Audio or HTMLAudioElement) and cancel pending timers.
   */
  public stopAll(): void {
    this.playbackToken += 1;
    this.activeTimers.forEach((timerId) => window.clearTimeout(timerId));
    this.activeTimers.clear();

    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Node may already have stopped
      }
      this.activeSource = null;
    }

    if (this.audioEl) {
      try {
        this.audioEl.pause();
        this.audioEl.onended = null;
        this.audioEl.onerror = null;
      } catch {
        // Ignore media reset errors
      }
    }
  }

  /**
   * Safely read from Cache Storage without ever blocking or aborting network fetch on errors.
   */
  private async readFromCache(url: string): Promise<ArrayBuffer | null> {
    if (typeof window === 'undefined' || !('caches' in window)) return null;
    try {
      const cache = await caches.open(CACHE_NAME);
      const match = await cache.match(url);
      if (!match) return null;
      const bytes = await match.arrayBuffer();
      return bytes.byteLength > 0 ? bytes : null;
    } catch {
      return null;
    }
  }

  private async writeToCache(url: string, resp: Response): Promise<void> {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(url, resp);
    } catch {
      // Ignore quota / sandboxed iframe Cache Storage errors
    }
  }

  /**
   * Load all 99 Khmer MP3 clips in a single binary HTTP request (/audio-pack.bin).
   * Cached persistently in Browser Cache Storage and unpacked into memory in < 2ms.
   */
  private loadAudioPack(): Promise<boolean> {
    if (typeof window === 'undefined') return Promise.resolve(false);
    if (this.packLoaded) return Promise.resolve(true);
    if (this.packLoadPromise) return this.packLoadPromise;

    this.packLoadPromise = (async (): Promise<boolean> => {
      try {
        let packBytes = await this.readFromCache(AUDIO_PACK_URL);
        if (!packBytes) {
          const resp = await fetch(AUDIO_PACK_URL, { credentials: 'same-origin' });
          if (!resp.ok) return false;
          const respClone = resp.clone();
          packBytes = await resp.arrayBuffer();
          void this.writeToCache(AUDIO_PACK_URL, respClone);
        }

        const parsed = parseAudioPack(packBytes);
        if (!parsed) return false;

        const map = unpackAudioPackToMap(parsed);
        map.forEach((bytes, url) => {
          if (!this.rawBytesCache.has(url)) {
            this.rawBytesCache.set(url, bytes);
          }
        });
        this.packLoaded = true;
        return true;
      } catch {
        return false;
      }
    })();

    return this.packLoadPromise;
  }

  /**
   * Fetch raw MP3 bytes once (pack first, then isolated Cache Storage, then direct fetch).
   */
  private async fetchRawBytes(url: string): Promise<ArrayBuffer | null> {
    if (typeof window === 'undefined') return null;

    const inMem = this.rawBytesCache.get(url);
    if (inMem) return inMem;

    // Ensure the single audio pack request starts first even if a child component
    // triggers preload before the parent App effect runs.
    if (!this.packLoadPromise && !this.packLoaded) {
      void this.loadAudioPack();
    }

    // Wait for the in-flight single pack load so we don't fire duplicate per-file requests
    if (this.packLoadPromise && !this.packLoaded) {
      await this.packLoadPromise;
      const fromPack = this.rawBytesCache.get(url);
      if (fromPack) return fromPack;
    }

    const existing = this.inflightFetches.get(url);
    if (existing) return existing;

    const job = (async (): Promise<ArrayBuffer | null> => {
      try {
        let bytes = await this.readFromCache(url);
        if (!bytes) {
          const resp = await fetch(url, { credentials: 'same-origin' });
          if (!resp.ok) return null;
          const respClone = resp.clone();
          bytes = await resp.arrayBuffer();
          void this.writeToCache(url, respClone);
        }

        if (bytes && bytes.byteLength > 0) {
          this.rawBytesCache.set(url, bytes);
          return bytes;
        }
        return null;
      } catch {
        return null;
      } finally {
        this.inflightFetches.delete(url);
      }
    })();

    this.inflightFetches.set(url, job);
    return job;
  }

  /**
   * Decode MP3 bytes into an AudioBuffer for zero-delay Web Audio playback.
   * Always passes a slice(0) copy because decodeAudioData detaches the buffer.
   */
  private async decodeBytes(url: string, bytes: ArrayBuffer): Promise<AudioBuffer | null> {
    const cached = this.decodedBufferCache.get(url);
    if (cached) return cached;

    const existing = this.inflightDecodes.get(url);
    if (existing) return existing;

    const ctx = this.ensureAudioContext();
    if (!ctx) return null;

    const job = (async (): Promise<AudioBuffer | null> => {
      try {
        const buffer = await ctx.decodeAudioData(bytes.slice(0));
        this.decodedBufferCache.set(url, buffer);
        return buffer;
      } catch {
        return null;
      } finally {
        this.inflightDecodes.delete(url);
      }
    })();

    this.inflightDecodes.set(url, job);
    return job;
  }

  /**
   * Preload and decode a single MP3 clip into memory.
   */
  public async preloadUrl(url: string, decode = true): Promise<AudioBuffer | null> {
    const decoded = this.decodedBufferCache.get(url);
    if (decoded) return decoded;

    const bytes = await this.fetchRawBytes(url);
    if (!bytes) return null;

    if (!decode) return null;
    return this.decodeBytes(url, bytes);
  }

  /**
   * Ensure a consonant's char, word, and optional phrase clips are decoded and ready.
   */
  public preloadConsonantAudio(id: string, includePhrase = false): void {
    const entry = getAudioEntryById(id);
    if (!entry || entry.source === 'missing') return;
    void this.preloadUrl(entry.charFile, true);
    void this.preloadUrl(entry.wordFile, true);
    if (includePhrase) {
      void this.preloadUrl(entry.phraseFile, true);
    }
  }

  /**
   * Decode all packed clips in fast non-blocking micro-batches so every tap is instantaneous.
   */
  private scheduleDecodeAll(priorityId?: string): void {
    if (typeof window === 'undefined' || this.decodeQueueStarted || this.warmCancelled) return;
    if (this.rawBytesCache.size === 0) return;
    this.decodeQueueStarted = true;

    const orderedEntries = [...AUDIO_MANIFEST_LIST]
      .filter((e) => e.source !== 'missing')
      .sort((a, b) => {
        if (a.id === priorityId) return -1;
        if (b.id === priorityId) return 1;
        return a.id.localeCompare(b.id);
      });

    const urls: string[] = [];
    for (const entry of orderedEntries) {
      urls.push(entry.charFile, entry.wordFile, entry.phraseFile);
    }

    let cursor = 0;
    const batchSize = 6;

    const step = async () => {
      if (this.warmCancelled || cursor >= urls.length) return;
      const slice = urls.slice(cursor, cursor + batchSize);
      cursor += batchSize;
      await Promise.all(
        slice.map((url) => {
          const bytes = this.rawBytesCache.get(url);
          if (!bytes || this.decodedBufferCache.has(url)) return Promise.resolve(null);
          return this.decodeBytes(url, bytes);
        }),
      );
      if (cursor < urls.length && !this.warmCancelled) {
        window.setTimeout(() => {
          void step();
        }, 0);
      }
    };

    void step();
  }

  /**
   * Immediately download the single combined audio pack (all 99 clips: char, word, phrase)
   * on app boot, unpack into memory, and decode priority letter first.
   * Falls back to parallel individual MP3 fetches if the pack is unavailable.
   */
  public warmAllInBackground(priorityId?: string): void {
    if (typeof window === 'undefined' || this.warmStarted) return;

    this.warmStarted = true;
    this.warmCancelled = false;

    void this.loadAudioPack().then(async (ok) => {
      if (this.warmCancelled) return;

      if (ok) {
        // Immediately decode priority consonant clips first so first tap is instant
        if (priorityId) {
          this.preloadConsonantAudio(priorityId, true);
        }
        this.scheduleDecodeAll(priorityId);
        return;
      }

      // Fallback: fetch individual MP3s quickly in parallel batches of 8 (no artificial sleep)
      const queue = AUDIO_MANIFEST_LIST.filter((e) => e.source !== 'missing').sort((a, b) => {
        if (a.id === priorityId) return -1;
        if (b.id === priorityId) return 1;
        return a.id.localeCompare(b.id);
      });
      const urls: string[] = [];
      for (const entry of queue) {
        urls.push(entry.charFile, entry.wordFile, entry.phraseFile);
      }

      const concurrency = 8;
      for (let i = 0; i < urls.length; i += concurrency) {
        if (this.warmCancelled) return;
        const batch = urls.slice(i, i + concurrency);
        await Promise.all(batch.map((u) => this.fetchRawBytes(u)));
      }
      this.scheduleDecodeAll(priorityId);
    });
  }

  public cancelBackgroundWarm(): void {
    this.warmCancelled = true;
  }

  private getObjectUrlForFallback(url: string): string {
    const existing = this.objectUrlCache.get(url);
    if (existing) return existing;
    const bytes = this.rawBytesCache.get(url);
    if (!bytes) return url;
    const objUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
    this.objectUrlCache.set(url, objUrl);
    return objUrl;
  }

  private wait(ms: number, token: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (token !== this.playbackToken) {
        resolve(false);
        return;
      }
      const id = window.setTimeout(() => {
        this.activeTimers.delete(id);
        resolve(token === this.playbackToken);
      }, ms);
      this.activeTimers.add(id);
    });
  }

  private async playBuffer(buffer: AudioBuffer, token: number, playbackRate: number): Promise<boolean> {
    const ctx = this.ensureAudioContext();
    if (!ctx || token !== this.playbackToken || this.muted) {
      return false;
    }

    if (ctx.state === 'suspended') {
      try {
        await Promise.race([
          ctx.resume(),
          new Promise<void>((resolve) => {
            window.setTimeout(resolve, RESUME_TIMEOUT_MS);
          }),
        ]);
      } catch {
        return false;
      }
      if ((ctx.state as AudioContextState) !== 'running' || token !== this.playbackToken || this.muted) {
        return false;
      }
    }

    return new Promise((resolve) => {
      let settled = false;
      let source: AudioBufferSourceNode | null = null;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (source && this.activeSource === source) {
          this.activeSource.onended = null;
          this.activeSource = null;
        }
        resolve(ok);
      };

      try {
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = playbackRate;
        source.connect(ctx.destination);
        source.onended = () => finish(true);
        this.activeSource = source;
        source.start(0);
      } catch {
        finish(false);
      }
    });
  }

  private playWithHtmlAudioFallback(url: string, token: number, playbackRate: number): Promise<boolean> {
    if (this.muted || token !== this.playbackToken) return Promise.resolve(false);
    const el = this.ensureAudioElement();
    if (!el) return Promise.resolve(false);

    const srcUrl = this.getObjectUrlForFallback(url);
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        el.onended = null;
        el.onerror = null;
        resolve(ok);
      };

      try {
        el.pause();
        el.muted = false;
        el.playbackRate = playbackRate;
        if (el.src !== srcUrl) {
          el.src = srcUrl;
        } else if (el.readyState >= 2) {
          try {
            el.currentTime = 0;
          } catch {
            // Ignore seek failure
          }
        }
        el.onended = () => done(true);
        el.onerror = () => done(false);
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => done(false));
        }
      } catch {
        done(false);
      }
    });
  }

  private async playSingleFile(
    url: string,
    token: number,
    playbackRate = 1,
    opts?: LoadingOptions,
  ): Promise<boolean> {
    if (this.muted || token !== this.playbackToken) return false;

    // Fast path: already decoded in memory -> play immediately with zero loading state
    const readyBuffer = this.decodedBufferCache.get(url);
    if (readyBuffer) {
      return this.playBuffer(readyBuffer, token, playbackRate);
    }

    // Show loading indicator ONLY if fetching/decoding genuinely takes > LOADING_INDICATOR_DELAY_MS
    let shownLoading = false;
    const loadingTimer = window.setTimeout(() => {
      if (token === this.playbackToken && !this.muted) {
        shownLoading = true;
        opts?.onLoadingChange?.(true);
      }
    }, LOADING_INDICATOR_DELAY_MS);
    this.activeTimers.add(loadingTimer);

    const clearLoading = () => {
      window.clearTimeout(loadingTimer);
      this.activeTimers.delete(loadingTimer);
      if (shownLoading) {
        shownLoading = false;
        opts?.onLoadingChange?.(false);
      }
    };

    try {
      const buffer = await this.preloadUrl(url, true);
      clearLoading();
      if (this.muted || token !== this.playbackToken) return false;

      if (buffer) {
        const ok = await this.playBuffer(buffer, token, playbackRate);
        if (ok) return true;
      }

      // Fallback to HTMLAudioElement if Web Audio failed or couldn't decode
      return this.playWithHtmlAudioFallback(url, token, playbackRate);
    } catch {
      clearLoading();
      return false;
    }
  }

  public async playClip(
    id: string,
    part: 'char' | 'word' | 'phrase',
    playbackRate = 1,
    opts?: LoadingOptions,
  ): Promise<boolean> {
    if (this.muted) return false;
    this.stopAll();
    const token = this.playbackToken;
    const entry = getAudioEntryById(id);
    if (!entry || entry.source === 'missing') return false;
    const url =
      part === 'char' ? entry.charFile : part === 'word' ? entry.wordFile : entry.phraseFile;
    return this.playSingleFile(url, token, playbackRate, opts);
  }

  /**
   * Auto-play sequence on correct drawing:
   * 1. charFile (e.g. ខ) — starts immediately if decoded in memory!
   * 2. 300ms pause (while ensuring wordFile is already decoded in parallel)
   * 3. wordFile (e.g. ខ្លា)
   */
  public async playSequenceCharThenWord(
    id: string,
    playbackRate = 1,
    pauseMs = 450,
    opts?: LoadingOptions,
  ): Promise<void> {
    if (this.muted) return;
    this.stopAll();
    const token = this.playbackToken;
    const entry = getAudioEntryById(id);
    if (!entry || entry.source === 'missing') return;

    // Ensure wordFile is fetching/decoding in parallel while charFile plays!
    void this.preloadUrl(entry.wordFile, true);

    await this.playSingleFile(entry.charFile, token, playbackRate, opts);
    if (token !== this.playbackToken || this.muted) return;

    const proceed = await this.wait(pauseMs, token);
    if (!proceed || this.muted) return;

    await this.playSingleFile(entry.wordFile, token, playbackRate, opts);
  }

  /**
   * Non-verbal gentle Web Audio API chimes (never uses speechSynthesis).
   */
  public playChime(type: 'success' | 'pop' | 'encourage' | 'complete'): void {
    if (this.muted) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime;
    const playTone = (
      freq: number,
      startOffset: number,
      duration: number,
      gainPeak: number,
      wave: OscillatorType = 'sine',
    ) => {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      } catch {
        // Ignore audio scheduling errors
      }
    };

    if (type === 'pop') {
      playTone(520, 0, 0.07, 0.055, 'sine');
    } else if (type === 'success') {
      // Soft brief chime layered lightly so Khmer speech stays crisp and immediate
      playTone(523.25, 0, 0.12, 0.055, 'triangle');
      playTone(659.25, 0.06, 0.14, 0.055, 'triangle');
      playTone(783.99, 0.12, 0.18, 0.06, 'triangle');
    } else if (type === 'complete') {
      playTone(523.25, 0, 0.16, 0.1, 'triangle');
      playTone(659.25, 0.11, 0.16, 0.1, 'triangle');
      playTone(783.99, 0.22, 0.18, 0.1, 'triangle');
      playTone(1046.5, 0.34, 0.4, 0.12, 'triangle');
    } else if (type === 'encourage') {
      playTone(349.23, 0, 0.16, 0.065, 'sine');
      playTone(329.63, 0.16, 0.22, 0.055, 'sine');
    }
  }
}

export const audioPlayer = new KhmerAudioPlayer();
