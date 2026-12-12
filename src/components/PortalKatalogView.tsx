import React, { useMemo, useState } from 'react';
import {
  LogIn,
  Package,
  Search,
  Settings,
  UserPlus,
} from 'lucide-react';
import { formatRupiah, useSimad } from '../context/SimadContext';
import { PromoBannerSpace } from './PromoBannerSpace';
import { ThemeToggleButton } from './ThemeToggleButton';
import type { PromoBannerItem } from '../types/simad';

interface PortalKatalogViewProps {
  onGoToLogin: () => void;
  onGoToRegister?: () => void;
}

type CatalogFilter = 'semua' | 'layanan' | 'barang_it' | 'atk';

export const PortalKatalogView: React.FC<PortalKatalogViewProps> = ({
  onGoToLogin,
  onGoToRegister,
}) => {
  const { produkList, layananList } = useSimad();

  const [filter, setFilter] = useState<CatalogFilter>('semua');
  const [search, setSearch] = useState('');

  const handleExplorePromo = (promo: PromoBannerItem) => {
    const t = promo.target_layanan.toLowerCase();
    if (t.includes('atk') || t.includes('kertas')) {
      setFilter('atk');
      setSearch('');
    } else if (t.includes('perangkat') || t.includes('it') || t.includes('hardware')) {
      setFilter('barang_it');
      setSearch('');
    } else if (t.includes('layanan') || t.includes('website') || t.includes('sid') || t.includes('domain')) {
      setFilter('layanan');
      setSearch('');
    } else {
      setFilter('semua');
      setSearch(promo.target_layanan);
    }
  };

  const activeLayanan = useMemo(() => {
    const q = search.trim().toLowerCase();
    return layananList.filter((l) => {
      if (l.status !== 'aktif') return false;
      if (filter !== 'semua' && filter !== 'layanan') return false;
      if (
        q &&
        !l.nama_layanan.toLowerCase().includes(q) &&
        !l.kategori.toLowerCase().includes(q) &&
        !l.kode_layanan.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [layananList, filter, search]);

  const activeProduk = useMemo(() => {
    const q = search.trim().toLowerCase();
    return produkList.filter((p) => {
      if (p.status !== 'aktif') return false;
      if (filter === 'layanan') return false;
      if (filter === 'barang_it' && p.jenis !== 'barang_it') return false;
      if (filter === 'atk' && p.jenis !== 'atk') return false;
      if (
        q &&
        !p.nama_produk.toLowerCase().includes(q) &&
        !p.kode_produk.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [produkList, filter, search]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col transition-colors duration-200">
      {/* Public Catalog Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-6">
          <span className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            SIMAD Banjarnegara
          </span>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <ThemeToggleButton variant="navbar" />
            <button
              type="button"
              onClick={onGoToRegister ?? onGoToLogin}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Buat Akun Desa</span>
            </button>
            <button
              type="button"
              onClick={onGoToLogin}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" />
              <span>Masuk / Daftar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Hero */}
        <div className="bg-slate-900 dark:bg-slate-900/90 dark:border dark:border-slate-800 text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-blue-300">
              Katalog Resmi Pemerintah Desa · SIMAD Banjarnegara
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold leading-tight">
              Katalog Perangkat IT, ATK &amp; Paket Website Desa
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Lihat daftar perangkat, ATK, dan paket layanan SID resmi untuk pemerintah desa. Buat atau masuk menggunakan Akun Desa agar dapat menambahkan produk ke halaman keranjang dan mengajukan pesanan.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onGoToRegister ?? onGoToLogin}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500 whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Buat Akun Desa
              </button>
              <button
                type="button"
                onClick={onGoToLogin}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold border border-slate-700 bg-slate-800 text-slate-100 hover:bg-slate-700 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                Masuk Akun Desa / Pengelola
              </button>
            </div>
          </div>
        </div>

        {/* Dedicated Space untuk Promo Banner dari Admin */}
        <PromoBannerSpace onExplorePromo={handleExplorePromo} />

        {/* Filter & Search Toolbar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'semua', label: 'Semua Katalog' },
                { key: 'layanan', label: 'Paket Layanan Desa' },
                { key: 'barang_it', label: 'Perangkat IT' },
                { key: 'atk', label: 'ATK & Perlengkapan' },
              ] as { key: CatalogFilter; label: string }[]
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                  filter === item.key
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari produk atau layanan..."
              className="w-full pl-9 pr-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Catalog Grid (read-only showcase for guests) */}
        <div className="space-y-8">
          {activeLayanan.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Settings className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Paket Layanan Desa ({activeLayanan.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeLayanan.map((l) => (
                  <div
                    key={`layanan-${l.id}`}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                          {l.kode_layanan}
                        </span>
                        <span>{l.durasi}</span>
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1.5">
                        {l.nama_layanan}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                        {l.deskripsi}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-slate-400 dark:text-slate-500">{l.kategori}</div>
                        <div className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono-tabular">
                          {formatRupiah(l.harga)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onGoToLogin}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        Masuk untuk Pesan
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeProduk.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Produk Perangkat IT &amp; ATK ({activeProduk.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {activeProduk.map((p) => {
                  const outOfStock = p.jenis !== 'layanan' && p.stok_tersedia <= 0;
                  return (
                    <div
                      key={`produk-${p.id}`}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
                    >
                      <div className="relative h-44 w-full bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800 overflow-hidden flex items-center justify-center">
                        {p.gambar_url ? (
                          <img
                            src={p.gambar_url}
                            alt={p.nama_produk}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 text-slate-300 dark:text-slate-600">
                            <Package className="w-10 h-10" />
                            <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 capitalize">
                              {p.jenis.replace('_', ' ')}
                            </span>
                          </div>
                        )}
                        <span
                          className={`absolute top-3 right-3 rounded-md border px-2 py-0.5 text-[11px] font-mono-tabular bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs ${
                            outOfStock
                              ? 'border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold'
                              : 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-medium'
                          }`}
                        >
                          {p.jenis === 'layanan'
                            ? 'Layanan'
                            : outOfStock
                              ? 'Stok Habis'
                              : `Stok: ${p.stok_tersedia} ${p.satuan}`}
                        </span>
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div>
                          <div className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
                            {p.kode_produk}
                          </div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                            {p.nama_produk}
                          </h3>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 capitalize">
                            Kategori: {p.jenis.replace('_', ' ')} · Satuan {p.satuan}
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-[11px] text-slate-400 dark:text-slate-500">Harga Satuan</div>
                            <div className="text-base font-bold text-slate-900 dark:text-slate-100 font-mono-tabular">
                              {formatRupiah(p.harga_satuan)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={onGoToLogin}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-40 whitespace-nowrap"
                          >
                            <LogIn className="w-3.5 h-3.5" />
                            {outOfStock ? 'Stok Habis' : 'Masuk untuk Pesan'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {activeLayanan.length === 0 && activeProduk.length === 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Tidak ada produk atau layanan yang cocok dengan pencarian saat ini.
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
