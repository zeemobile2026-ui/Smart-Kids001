import { parseAudioPack, unpackAudioPackToMap } from './audioPack';

const CACHE_NAME = 'happy-khmer-images-v2';
export const IMAGE_PACK_URL = '/images-pack.bin?v=2';

/**
 * Pure helper to resolve an image URL against an unpacked blob URL map.
 * Returns the packed blob URL when available, otherwise falls back to originalUrl.
 */
export function resolvePackedImageUrl(
  originalUrl: string,
  blobUrlMap: ReadonlyMap<string, string>,
): string {
  return blobUrlMap.get(originalUrl) ?? originalUrl;
}

/**
 * Pure helper to unpack a KHAP binary image pack buffer into raw per-URL ArrayBuffers.
 * Returns null if the pack is missing or corrupted.
 */
export function unpackImagePackBytes(buffer: ArrayBuffer): Map<string, ArrayBuffer> | null {
  const parsed = parseAudioPack(buffer);
  if (!parsed) return null;
  return unpackAudioPackToMap(parsed);
}

class KhmerImagePack {
  private blobUrlMap = new Map<string, string>();
  private loadPromise: Promise<boolean> | null = null;
  private loaded = false;
  private listeners = new Set<() => void>();

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public isLoaded(): boolean {
    return this.loaded;
  }

  public isStarted(): boolean {
    return this.loadPromise !== null || this.loaded;
  }

  public getLoadedCount(): number {
    return this.blobUrlMap.size;
  }

  public isReadyInMemory(url: string): boolean {
    return this.blobUrlMap.has(url);
  }

  public getUrl(originalUrl: string): string {
    return resolvePackedImageUrl(originalUrl, this.blobUrlMap);
  }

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
      // Ignore quota or sandboxed iframe Cache Storage errors
    }
  }

  /**
   * Downloads all 33 real consonant photos in a single HTTP request (/images-pack.bin),
   * persists the pack in Cache Storage, and creates instant in-memory Object URLs.
   */
  public loadImagePack(): Promise<boolean> {
    if (typeof window === 'undefined') return Promise.resolve(false);
    if (this.loaded) return Promise.resolve(true);
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = (async (): Promise<boolean> => {
      try {
        let packBytes = await this.readFromCache(IMAGE_PACK_URL);
        if (!packBytes) {
          const resp = await fetch(IMAGE_PACK_URL, { credentials: 'same-origin' });
          if (!resp.ok) return false;
          const respClone = resp.clone();
          packBytes = await resp.arrayBuffer();
          void this.writeToCache(IMAGE_PACK_URL, respClone);
        }

        const rawMap = unpackImagePackBytes(packBytes);
        if (!rawMap) return false;

        rawMap.forEach((bytes, url) => {
          if (!this.blobUrlMap.has(url)) {
            const objUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
            this.blobUrlMap.set(url, objUrl);
          }
        });

        this.loaded = true;
        this.notify();
        return true;
      } catch {
        return false;
      }
    })();

    return this.loadPromise;
  }
}

export const imagePack = new KhmerImagePack();
