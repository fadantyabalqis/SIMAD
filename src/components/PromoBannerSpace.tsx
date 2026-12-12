import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, Tag } from 'lucide-react';
import { useSimad } from '../context/SimadContext';
import type { PromoBannerItem } from '../types/simad';
import { PromoBannerBackdrop } from './PromoBannerBackdrop';

interface PromoBannerSpaceProps {
  /** Opsional: saat pengguna klik target promo di katalog, bantu filter/arahkan pencarian */
  onExplorePromo?: (promo: PromoBannerItem) => void;
  /** Label sumber promo untuk konteks halaman */
  subtitle?: string;
}

export const PromoBannerSpace: React.FC<PromoBannerSpaceProps> = ({
  onExplorePromo,
  subtitle = 'Promo resmi yang diterbitkan Admin SIMAD dan otomatis diterapkan pada keranjang pesanan desa.',
}) => {
  const { promoList } = useSimad();

  const activePromos = useMemo(
    () => promoList.filter((p) => p.status === 'aktif'),
    [promoList]
  );

  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (activeIndex >= activePromos.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, activePromos.length]);

  useEffect(() => {
    if (activePromos.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % activePromos.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [activePromos.length]);

  const featured = activePromos[activeIndex] ?? activePromos[0];

  return (
    <section
      aria-label="Space Promo Banner Resmi Admin"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-500 dark:text-amber-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              Promo &amp; Penawaran Resmi SIMAD
            </h2>
            <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[11px] font-semibold font-mono-tabular">
              {activePromos.length} Aktif
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        </div>

        {activePromos.length > 1 && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setActiveIndex((prev) => (prev - 1 + activePromos.length) % activePromos.length)
              }
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
              aria-label="Promo sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 text-xs font-mono-tabular font-semibold text-slate-600 dark:text-slate-300">
              {activeIndex + 1}/{activePromos.length}
            </span>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % activePromos.length)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
              aria-label="Promo berikutnya"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {activePromos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-5 py-7 text-center">
          <Tag className="h-7 w-7 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="mt-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
            Belum ada Promo Banner aktif saat ini
          </p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">
            Promo yang dibuat dan diaktifkan oleh Admin akan otomatis tampil di area ini.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Featured Promo Banner Space — full-bleed background */}
          {featured && (
            <div className="relative overflow-hidden rounded-xl border border-slate-800/80 text-white min-h-[196px] sm:min-h-[216px] lg:min-h-[236px] max-h-[320px] flex items-center">
              <PromoBannerBackdrop src={featured.gambar_url} variant="hero" />

              <div className="relative z-10 w-full p-5 sm:p-6 lg:p-7 flex flex-col md:flex-row md:items-center justify-between gap-5">
                <div className="space-y-2.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded bg-amber-400/20 border border-amber-300/40 backdrop-blur-xs px-2.5 py-0.5 font-semibold text-amber-200">
                      <Sparkles className="h-3 w-3" />
                      Promo Aktif
                    </span>
                    <span className="text-slate-100/90 font-medium">
                      Periode: <strong className="text-white">{featured.periode}</strong>
                    </span>
                    <span className="text-white/40">·</span>
                    <span className="text-sky-200 font-medium">
                      Target: {featured.target_layanan}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl lg:text-2xl font-bold text-white leading-snug drop-shadow-xs">
                    {featured.judul}
                  </h3>
                  <p className="text-sm text-slate-100/90 leading-relaxed max-w-2xl">
                    {featured.subjudul}
                  </p>
                </div>

                <div className="flex flex-row md:flex-col items-center md:items-end justify-between gap-3 shrink-0 border-t md:border-t-0 md:border-l border-white/20 pt-4 md:pt-0 md:pl-6">
                  <div className="text-left md:text-right">
                    <div className="text-[11px] uppercase tracking-wider text-slate-200/85 font-semibold">
                      Potongan Harga
                    </div>
                    <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-amber-300 drop-shadow-xs">
                      -{featured.diskon_persen}%
                    </div>
                  </div>

                  {onExplorePromo && (
                    <button
                      type="button"
                      onClick={() => onExplorePromo(featured)}
                      className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500 shadow-sm whitespace-nowrap transition-colors"
                    >
                      Lihat Produk Terkait
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Semua Promo Aktif Lainnya — kartu full-bleed background */}
          {activePromos.length > 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {activePromos.map((promo, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <button
                    key={promo.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`relative overflow-hidden text-left rounded-xl border min-h-[96px] p-3.5 transition flex items-end justify-between gap-3 ${
                      isSelected
                        ? 'border-blue-500 ring-2 ring-blue-500/40'
                        : 'border-slate-300/80 hover:border-slate-500'
                    }`}
                  >
                    <PromoBannerBackdrop src={promo.gambar_url} variant="compact" />
                    <div className="relative z-10 min-w-0 flex-1">
                      <div className="text-[11px] font-medium text-amber-200/95 truncate">
                        {promo.periode} · {promo.target_layanan}
                      </div>
                      <div className="text-xs font-bold text-white truncate mt-0.5">
                        {promo.judul}
                      </div>
                      <div className="text-[11px] text-slate-200/90 line-clamp-1 mt-0.5">
                        {promo.subjudul}
                      </div>
                    </div>
                    <span
                      className={`relative z-10 px-2 py-1 rounded-md text-xs font-bold font-mono-tabular shrink-0 ${
                        isSelected
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-white/15 border border-white/25 text-white backdrop-blur-xs'
                      }`}
                    >
                      -{promo.diskon_persen}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
