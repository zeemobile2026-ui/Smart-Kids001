import { useEffect, useRef, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { imagePack } from '../lib/imagePack';

interface PhotoCardProps {
  src: string;
  alt: string;
  fallbackChar: string;
  fallbackWord: string;
  accentColor?: string;
  className?: string;
  aspectClass?: string;
  animateFrame?: boolean;
}

export function PhotoCard({
  src,
  alt,
  fallbackChar,
  fallbackWord,
  accentColor = '#1D827C',
  className = '',
  aspectClass = 'aspect-[4/3]',
  animateFrame = true,
}: PhotoCardProps) {
  const [packVersion, setPackVersion] = useState(() => imagePack.getLoadedCount());
  const resolvedSrc = imagePack.getUrl(src);
  const isBlobReady = resolvedSrc.startsWith('blob:');
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(isBlobReady);

  useEffect(() => {
    if (imagePack.isLoaded()) return;
    return imagePack.subscribe(() => {
      setPackVersion(imagePack.getLoadedCount());
    });
  }, []);

  useEffect(() => {
    setFailed(false);
    const el = imgRef.current;
    if (isBlobReady || (el && el.complete && el.naturalWidth > 0)) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [resolvedSrc, isBlobReady, packVersion]);

  return (
    <div
      className={`${animateFrame ? 'photo-card-animated-frame ' : ''}relative overflow-hidden rounded-2xl bg-[#F5EFE6] ${aspectClass} ${className}`}
    >
      {!failed ? (
        <>
          {!loaded && (
            <div
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center bg-[#F5EFE6]"
            >
              <span
                className="text-5xl font-bold opacity-20"
                style={{ color: accentColor }}
              >
                {fallbackChar}
              </span>
            </div>
          )}
          <img
            ref={imgRef}
            src={resolvedSrc}
            alt={alt}
            referrerPolicy="no-referrer"
            loading="eager"
            decoding={isBlobReady ? 'sync' : 'async'}
            onLoad={() => setLoaded(true)}
            onError={() => setFailed(true)}
            className={`h-full w-full object-cover ${
              isBlobReady ? 'opacity-100' : `transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`
            }`}
          />
        </>
      ) : (
        <div
          className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center"
          style={{
            background: `linear-gradient(135deg, ${accentColor}14 0%, #FFFBF5 100%)`,
          }}
        >
          <span className="text-6xl font-bold" style={{ color: accentColor }}>
            {fallbackChar}
          </span>
          <span className="text-lg font-bold text-[#2C241E]">{fallbackWord}</span>
          <ImageOff className="h-4 w-4 text-[#8C7E72]" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
