import React, { useEffect, useState } from 'react';

export const PROMO_BANNER_MIN_WIDTH = 800;
export const PROMO_BANNER_MIN_HEIGHT = 280;
export const PROMO_BANNER_GUIDE_TEXT =
  'Disarankan gambar landscape resolusi 1200×450 px hingga 1600×600 px (rasio 8:3 – 16:9), minimal 800×280 px, format JPG/PNG/WebP maks. 5 MB.';

export function getSafePromoImageUrl(raw?: string): string | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  if (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  ) {
    return trimmed;
  }
  return undefined;
}

export interface PromoImageQuality {
  width: number;
  height: number;
  warning: string | null;
}

export function evaluatePromoImageQuality(width: number, height: number): PromoImageQuality {
  const safeW = Math.max(0, Math.round(width));
  const safeH = Math.max(0, Math.round(height));

  if (safeW < PROMO_BANNER_MIN_WIDTH || safeH < PROMO_BANNER_MIN_HEIGHT) {
    return {
      width: safeW,
      height: safeH,
      warning: `Resolusi gambar (${safeW}×${safeH} px) terlalu kecil untuk banner lebar dan berisiko pecah atau buram. Gunakan minimal ${PROMO_BANNER_MIN_WIDTH}×${PROMO_BANNER_MIN_HEIGHT} px (ideal 1200×450 px ke atas).`,
    };
  }

  if (safeW < safeH * 1.25) {
    return {
      width: safeW,
      height: safeH,
      warning: `Proporsi gambar (${safeW}×${safeH} px) cenderung vertikal/persegi. Bagian atas dan bawah akan otomatis terpotong agar tidak terdistorsi; disarankan foto landscape (8:3 – 16:9).`,
    };
  }

  return { width: safeW, height: safeH, warning: null };
}

export function probeImageDimensions(
  src: string
): Promise<{ ok: true; width: number; height: number } | { ok: false }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        ok: true,
        width: img.naturalWidth || img.width || 0,
        height: img.naturalHeight || img.height || 0,
      });
    };
    img.onerror = () => resolve({ ok: false });
    img.src = src;
  });
}

interface PromoBannerBackdropProps {
  src?: string;
  variant?: 'hero' | 'compact';
  inactive?: boolean;
  onStatusChange?: (status: 'empty' | 'loaded' | 'error') => void;
}

/**
 * Full-bleed responsive background layer for promo banners.
 * Uses object-cover + object-center with a multi-stop dark scrim for text contrast
 * and falls back cleanly to a dark gradient when the image is missing or fails to load.
 */
export const PromoBannerBackdrop: React.FC<PromoBannerBackdropProps> = ({
  src,
  variant = 'hero',
  inactive = false,
  onStatusChange,
}) => {
  const safeSrc = getSafePromoImageUrl(src);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasVisibleImage = Boolean(safeSrc && failedSrc !== safeSrc);

  useEffect(() => {
    if (!safeSrc) {
      onStatusChange?.('empty');
    } else if (failedSrc === safeSrc) {
      onStatusChange?.('error');
    }
  }, [safeSrc, failedSrc, onStatusChange]);

  return (
    <>
      <div
        aria-hidden="true"
        className={`absolute inset-0 ${
          inactive
            ? 'bg-gradient-to-br from-slate-800 via-slate-800 to-slate-900'
            : 'bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950'
        }`}
      />
      {hasVisibleImage && safeSrc ? (
        <>
          <img
            src={safeSrc}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            onLoad={() => {
              if (failedSrc === safeSrc) setFailedSrc(null);
              onStatusChange?.('loaded');
            }}
            onError={() => {
              setFailedSrc(safeSrc);
              onStatusChange?.('error');
            }}
            className={`absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none ${
              inactive ? 'grayscale opacity-55' : ''
            }`}
          />
          {variant === 'hero' ? (
            <>
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/72 to-slate-950/82 pointer-events-none"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-slate-950/35 pointer-events-none"
              />
            </>
          ) : (
            <>
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/76 to-slate-950/72 pointer-events-none"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/78 via-transparent to-slate-950/30 pointer-events-none"
              />
            </>
          )}
        </>
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-tr from-slate-950/55 via-transparent to-blue-500/15 pointer-events-none"
        />
      )}
    </>
  );
};
