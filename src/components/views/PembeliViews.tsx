import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  Landmark,
  MapPin,
  Minus,
  Navigation,
  Package,
  PackageSearch,
  Phone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  Truck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { formatRupiah, useSimad } from '../../context/SimadContext';
import { usePortalOrders } from '../../context/PortalOrderContext';
import { useAuth } from '../../context/AuthContext';
import {
  normalizeShipmentStage,
  type PortalCartItem,
  type PortalDetailPembayaran,
  type PortalOrderPaymentMethod,
  type PortalOrderRecord,
  type PortalRekeningSnapshot,
  type PortalShipmentStage,
} from '../../types/portalOrder';
import type { NavRoute, PromoBannerItem } from '../../types/simad';
import {
  badgeClassStatusPembayaran,
  isPendingVerifyStatus,
  isVerifiedPartialStatus,
  labelStatusPembayaran,
  nomorRekeningBersih,
  resolveRekeningAdminUtama,
} from '../../utils/pembayaran';
import {
  downloadBuktiPembayaranPng,
  downloadBuktiPesananPng,
} from '../../utils/receiptGenerator';
import { getDesaCode } from '../../utils/invoiceCode';
import { evaluateBestPromoForCart } from '../../utils/promo';
import { PromoBannerSpace } from '../PromoBannerSpace';
import { BanjarnegaraMap, MapShipmentRoute } from '../BanjarnegaraMap';
import { TransferPembayaranPanel } from './TransferPembayaranPanel';

interface PembeliViewsProps {
  mode: Extract<
    NavRoute,
    'katalog-pembeli' | 'keranjang-pembeli' | 'transfer-pembayaran' | 'pesanan-saya' | 'lacak-pengiriman'
  >;
  onNavigate: (route: NavRoute) => void;
}

type CatalogFilter = 'semua' | 'layanan' | 'barang_it' | 'atk';

const PAYMENT_LABELS: Record<PortalOrderPaymentMethod, string> = {
  tunai: 'Tunai (Bayar Penuh)',
  dp_pelunasan: 'DP + Pelunasan',
  tempo: 'Tempo (Bayar Belakangan)',
};

const formatDateId = (iso: string) =>
  new Date(iso).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/* Tombol salin nomor rekening dengan feedback visual */
const SalinRekeningButton: React.FC<{ nomor: string; label?: string }> = ({
  nomor,
  label = 'Salin No. Rek',
}) => {
  const [copied, setCopied] = useState(false);

  const salin = async () => {
    const bersih = nomorRekeningBersih(nomor);
    try {
      await navigator.clipboard.writeText(bersih);
    } catch {
      const el = document.createElement('textarea');
      el.value = bersih;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={salin}
      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
        copied
          ? 'bg-emerald-600 text-white'
          : 'border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
      }`}
    >
      {copied ? <ClipboardCheck className="h-3 w-3" /> : <ClipboardList className="h-3 w-3" />}
      {copied ? 'Tersalin!' : label}
    </button>
  );
};

/* Kartu ringkas info rekening admin (dipakai di checkout & Pesanan Saya) */
const InfoRekeningAdmin: React.FC<{ rekening: PortalRekeningSnapshot }> = ({ rekening }) => (
  <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/40 p-3">
    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">
      <Landmark className="h-3.5 w-3.5" />
      Rekening Admin Utama
    </div>
    <p className="mt-1.5 text-sm font-bold text-slate-800 dark:text-slate-200">{rekening.namaBank}</p>
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <span className="font-mono text-base font-bold tracking-wider text-slate-900 dark:text-slate-100">
        {rekening.nomorRekening}
      </span>
      <SalinRekeningButton nomor={rekening.nomorRekening} />
    </div>
    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">a.n. {rekening.atasNama}</p>
  </div>
);

/* ------------------------------------------------------------------ */
/*  Katalog Produk & Layanan (khusus akun login)                      */
/* ------------------------------------------------------------------ */

const KatalogPembeliView: React.FC<{
  onNavigate: (route: NavRoute) => void;
}> = ({ onNavigate }) => {
  const { produkList, layananList, promoList } = useSimad();
  const { getCart, addToCart, updateCartQty, storageWarning, clearStorageWarning } = usePortalOrders();
  const { currentProfile } = useAuth();

  const [filter, setFilter] = useState<CatalogFilter>('semua');
  const [search, setSearch] = useState('');

  const buyerUid = currentProfile?.uid ?? '';
  const cart = getCart(buyerUid);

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

  const promoEval = useMemo(
    () => evaluateBestPromoForCart(cart, promoList, produkList, layananList),
    [cart, promoList, produkList, layananList]
  );

  const cartCount = cart.reduce((s, c) => s + c.qty, 0);

  const filteredLayanan = useMemo(() => {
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

  const filteredProduk = useMemo(() => {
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

  const filterTabs: { id: CatalogFilter; label: string }[] = [
    { id: 'semua', label: 'Semua' },
    { id: 'layanan', label: 'Paket Layanan' },
    { id: 'barang_it', label: 'Barang IT' },
    { id: 'atk', label: 'ATK' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Katalog Produk &amp; Layanan</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Pilih perangkat IT, ATK, atau paket layanan desa ke keranjang, lalu selesaikan pengajuan di halaman Keranjang.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('keranjang-pembeli')}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 shrink-0"
        >
          <ShoppingCart className="h-4 w-4" />
          <span>Keranjang ({cartCount})</span>
          {cartCount > 0 && (
            <span className="rounded-md bg-blue-500 px-2 py-0.5 text-xs font-mono-tabular">
              {formatRupiah(promoEval.totalAkhir)}
            </span>
          )}
        </button>
      </div>

      {storageWarning && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
          <span>{storageWarning}</span>
          <button
            type="button"
            onClick={clearStorageWarning}
            className="px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 text-[11px] font-semibold shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      <PromoBannerSpace onExplorePromo={handleExplorePromo} />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div className="flex flex-wrap gap-2">
          {filterTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold border transition ${
                filter === t.id
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari produk / layanan..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredLayanan.map((l) => {
          const itemKey = `layanan:${l.id}`;
          const inCart = cart.find((c) => c.key === itemKey);
          return (
            <div key={l.id} className="flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 dark:bg-violet-950/50 text-violet-600 dark:text-violet-400">
                  <Wrench className="h-4 w-4" />
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">{l.kategori}</span>
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100">{l.nama_layanan}</h3>
              <p className="mt-1 line-clamp-2 flex-1 text-xs text-slate-500 dark:text-slate-400">{l.deskripsi}</p>
              <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                <span className="font-mono">{l.kode_layanan}</span> · Durasi: {l.durasi}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                  {formatRupiah(l.harga)}
                </span>
                {inCart ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateCartQty(buyerUid, itemKey, -1)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      aria-label="Kurangi jumlah"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-6 text-center text-xs font-mono-tabular font-bold text-blue-700 dark:text-blue-400">
                      {inCart.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(buyerUid, itemKey, 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                      aria-label="Tambah jumlah"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      addToCart(buyerUid, {
                        key: itemKey,
                        sourceType: 'layanan',
                        sourceId: l.id,
                        kode: l.kode_layanan,
                        nama: l.nama_layanan,
                        satuan: 'paket',
                        harga: l.harga,
                      })
                    }
                    className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah ke Keranjang
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {filteredProduk.map((p) => {
          const itemKey = `produk:${p.id}`;
          const inCart = cart.find((c) => c.key === itemKey);
          const maxQty = p.jenis !== 'layanan' ? p.stok_tersedia : undefined;
          const habis = maxQty !== undefined && p.stok_tersedia <= 0;
          const reachedMax = maxQty !== undefined && (inCart?.qty ?? 0) >= maxQty;
          return (
            <div
              key={p.id}
              className={`flex flex-col rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden ${
                habis ? 'opacity-60' : ''
              }`}
            >
              <div className="relative h-40 w-full bg-slate-50 dark:bg-slate-800/70 border-b border-slate-100 dark:border-slate-800 overflow-hidden flex items-center justify-center">
                {p.gambar_url ? (
                  <img
                    src={p.gambar_url}
                    alt={p.nama_produk}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-slate-300 dark:text-slate-600">
                    <Package className="h-9 w-9" />
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                      {p.jenis === 'atk' ? 'ATK & Perlengkapan' : 'Perangkat IT'}
                    </span>
                  </div>
                )}
                <span
                  className={`absolute top-2.5 right-2.5 rounded-md border px-2 py-0.5 font-mono-tabular text-[11px] font-semibold bg-white/95 dark:bg-slate-900/90 backdrop-blur-xs ${
                    habis
                      ? 'border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                      : 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {p.jenis === 'layanan'
                    ? 'Layanan'
                    : habis
                      ? 'Stok habis'
                      : `Stok ${p.stok_tersedia}`}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-4">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{p.nama_produk}</h3>
                <p className="mt-1 flex-1 text-xs text-slate-400 dark:text-slate-500">
                  <span className="font-mono">{p.kode_produk}</span> · per {p.satuan}
                </p>
                <div className="mt-3 flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                    {formatRupiah(p.harga_satuan)}
                  </span>
                  {inCart && !habis ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateCartQty(buyerUid, itemKey, -1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        aria-label="Kurangi jumlah"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-mono-tabular font-bold text-blue-700 dark:text-blue-400">
                        {inCart.qty}
                      </span>
                      <button
                        type="button"
                        disabled={reachedMax}
                        onClick={() => updateCartQty(buyerUid, itemKey, 1, maxQty)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-40"
                        aria-label="Tambah jumlah"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={habis}
                      onClick={() =>
                        addToCart(
                          buyerUid,
                          {
                            key: itemKey,
                            sourceType: 'produk',
                            sourceId: p.id,
                            kode: p.kode_produk,
                            nama: p.nama_produk,
                            satuan: p.satuan,
                            harga: p.harga_satuan,
                            ...(p.gambar_url ? { gambarUrl: p.gambar_url } : {}),
                          },
                          maxQty
                        )
                      }
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        habis
                          ? 'cursor-not-allowed bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                          : 'bg-blue-600 text-white hover:bg-blue-700'
                      }`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {habis ? 'Habis' : 'Tambah ke Keranjang'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredLayanan.length === 0 && filteredProduk.length === 0 && (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-14 text-center">
          <PackageSearch className="h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-slate-500 dark:text-slate-400">Tidak ada item yang cocok</p>
          <p className="text-xs text-slate-400 dark:text-slate-500">Coba ubah kata kunci pencarian atau filter kategori.</p>
        </div>
      )}

      {cartCount > 0 && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-blue-950 dark:text-blue-200">
            <span className="font-bold">{cartCount} item</span> tersimpan di keranjang desa Anda · Estimasi total{' '}
            <span className="font-mono-tabular font-bold">{formatRupiah(promoEval.totalAkhir)}</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('keranjang-pembeli')}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 shrink-0"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            Lanjut ke Halaman Keranjang
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Halaman Keranjang & Checkout (khusus akun desa login)              */
/* ------------------------------------------------------------------ */

const KeranjangPembeliView: React.FC<{
  onNavigate: (route: NavRoute) => void;
  onOpenTransfer: (orderId: number) => void;
}> = ({ onNavigate, onOpenTransfer }) => {
  const { produkList, layananList, promoList, desaList, bankList, pengaturanPembayaran } = useSimad();
  const {
    getCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    submitPortalOrder,
    storageWarning,
    clearStorageWarning,
  } = usePortalOrders();
  const { currentProfile } = useAuth();

  const buyerUid = currentProfile?.uid ?? '';
  const cart = getCart(buyerUid);

  const isBoundDesa = currentProfile?.desaId != null;
  const [selectedDesaId, setSelectedDesaId] = useState<string>(() =>
    currentProfile?.desaId != null ? String(currentProfile.desaId) : 'none'
  );
  const [manualInstansi, setManualInstansi] = useState('');
  const [namaPemesan, setNamaPemesan] = useState(currentProfile?.namaLengkap ?? '');
  const [jabatanPemesan, setJabatanPemesan] = useState('Perwakilan Desa');
  const [noWhatsapp, setNoWhatsapp] = useState(currentProfile?.noHp ?? '');
  const [metodePembayaran, setMetodePembayaran] = useState<PortalOrderPaymentMethod>('dp_pelunasan');
  const [catatan, setCatatan] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<PortalOrderRecord | null>(null);
  const [customDpAmount, setCustomDpAmount] = useState<number | null>(null);
  const [bukaTransferSetelahSubmit, setBukaTransferSetelahSubmit] = useState(true);

  React.useEffect(() => {
    if (currentProfile?.desaId != null) {
      setSelectedDesaId(String(currentProfile.desaId));
    }
  }, [currentProfile?.desaId]);

  const rekeningAdmin = useMemo(
    () => resolveRekeningAdminUtama(bankList, pengaturanPembayaran),
    [bankList, pengaturanPembayaran]
  );

  const promoEval = useMemo(
    () => evaluateBestPromoForCart(cart, promoList, produkList, layananList),
    [cart, promoList, produkList, layananList]
  );

  const cartCount = cart.reduce((s, c) => s + c.qty, 0);
  const cartTotal = promoEval.totalAkhir;
  const pakaiTransferDp = metodePembayaran === 'dp_pelunasan' && cartTotal > 0;
  const pakaiTransferTunai = metodePembayaran === 'tunai' && cartTotal > 0;
  const pakaiTransferTempo = metodePembayaran === 'tempo' && cartTotal > 0;
  const defaultDpAmount = Math.max(1, Math.round((cartTotal * rekeningAdmin.dpPersen) / 100));
  const nominalDp = pakaiTransferDp
    ? Math.min(cartTotal, Math.max(1, Math.round(customDpAmount ?? defaultDpAmount)))
    : pakaiTransferTunai
      ? cartTotal
      : 0;
  const dpPersenEfektif = cartTotal > 0 ? Math.max(0, Math.round((nominalDp / cartTotal) * 100)) : 0;
  const sisaPelunasan = pakaiTransferDp
    ? Math.max(0, cartTotal - nominalDp)
    : pakaiTransferTempo
      ? cartTotal
      : 0;

  const getProdukStok = (item: PortalCartItem) => {
    if (item.sourceType !== 'produk') return undefined;
    const prod = produkList.find((p) => p.id === item.sourceId);
    if (!prod || prod.jenis === 'layanan') return undefined;
    return prod.stok_tersedia;
  };

  const boundDesaObj = useMemo(
    () =>
      currentProfile?.desaId != null
        ? desaList.find((d) => d.id === currentProfile.desaId) ?? null
        : null,
    [desaList, currentProfile?.desaId]
  );

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (cart.length === 0) {
      setFormError('Keranjang masih kosong. Tambahkan minimal 1 produk atau layanan.');
      return;
    }

    const matchedDesa =
      selectedDesaId !== 'none' ? desaList.find((d) => d.id === Number(selectedDesaId)) ?? null : null;

    if (!namaPemesan.trim() || !jabatanPemesan.trim() || !noWhatsapp.trim()) {
      setFormError('Nama pemesan, jabatan, dan nomor WhatsApp wajib diisi.');
      return;
    }

    if (pakaiTransferDp && (nominalDp <= 0 || nominalDp > cartTotal)) {
      setFormError('Nominal DP tidak valid. Harus lebih dari Rp 0 dan tidak melebihi total pesanan.');
      return;
    }

    const pembayaran: PortalDetailPembayaran | undefined =
      cartTotal > 0
        ? {
            jalurPembayaran: 'TRANSFER_BANK',
            dpPersen: pakaiTransferTunai ? 100 : pakaiTransferDp ? dpPersenEfektif : 0,
            nominalDp,
            sisaPelunasan,
            statusPembayaran: 'MENUNGGU_PEMBAYARAN_DP',
            rekeningAdmin: {
              rekeningId: rekeningAdmin.rekeningId,
              namaBank: rekeningAdmin.namaBank,
              nomorRekening: rekeningAdmin.nomorRekening,
              atasNama: rekeningAdmin.atasNama,
            },
          }
        : undefined;

    const created = submitPortalOrder({
      desaId: matchedDesa ? matchedDesa.id : null,
      namaDesa: matchedDesa ? matchedDesa.nama_desa : manualInstansi.trim() || 'Pesanan Pribadi',
      kecamatan: matchedDesa ? matchedDesa.kecamatan : 'Banjarnegara',
      namaPemesan: namaPemesan.trim(),
      jabatanPemesan: jabatanPemesan.trim(),
      noWhatsapp: noWhatsapp.trim(),
      metodePembayaran,
      catatan,
      items: cart,
      channel: 'pembeli_login',
      buyerUid: currentProfile?.uid,
      buyerUsername: currentProfile?.username,
      promo:
        promoEval.diskonNominal > 0
          ? {
              subtotalSebelumDiskon: promoEval.subtotal,
              diskonNominal: promoEval.diskonNominal,
              diskonPersen: promoEval.diskonPersen,
              promoJudul: promoEval.promoJudul,
            }
          : undefined,
      pembayaran,
    });

    clearCart(buyerUid);
    setCatatan('');
    setCustomDpAmount(null);

    if (bukaTransferSetelahSubmit && cartTotal > 0) {
      onOpenTransfer(created.id);
      return;
    }

    setSubmittedOrder(created);
  };

  if (submittedOrder) {
    return (
      <div className="flex justify-center py-6">
        <div className="w-full max-w-xl rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-6 sm:p-8 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600 dark:text-emerald-400" />
          <h2 className="mt-4 text-xl font-bold text-emerald-900 dark:text-emerald-200">Pesanan Berhasil Dikirim!</h2>
          <p className="mt-2 text-sm text-emerald-800 dark:text-emerald-300">
            Kode pesanan Anda{' '}
            <span className="rounded-md bg-white dark:bg-slate-900 px-2 py-0.5 font-mono font-bold text-emerald-900 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {submittedOrder.orderCode}
            </span>{' '}
            · Kode Desa{' '}
            <span className="font-mono font-semibold text-emerald-900 dark:text-emerald-200">
              {submittedOrder.kodeDesa || getDesaCode(submittedOrder.namaDesa, submittedOrder.desaId)}
            </span>
          </p>
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            Pesanan khusus untuk <strong>{submittedOrder.namaDesa}</strong> sedang menunggu verifikasi Admin SIMAD.
            Pantau statusnya secara privat di halaman <strong>Pesanan Saya</strong>.
          </p>
          {submittedOrder.rekeningAdmin && (
            <div className="mt-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-4 text-left">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                <Banknote className="h-4 w-4" />
                {submittedOrder.metodePembayaran === 'tunai'
                  ? 'Pembayaran Transfer — Bayar Penuh'
                  : submittedOrder.metodePembayaran === 'tempo'
                    ? 'Pembayaran Tempo — Cicilan Bertahap'
                    : 'Pembayaran Transfer — DP & Cicilan'}
              </p>
              <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
                {submittedOrder.metodePembayaran === 'tempo' ? (
                  <>
                    Total tagihan{' '}
                    <strong className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(submittedOrder.totalEstimasi)}
                    </strong>{' '}
                    dapat dibayar bertahap kapan saja melalui Halaman Transfer &amp; Upload Bukti.
                  </>
                ) : (
                  <>
                    Segera transfer sesuai rencana pembayaran{' '}
                    <strong className="font-mono-tabular text-emerald-700 dark:text-emerald-400">
                      {formatRupiah(submittedOrder.nominalDp ?? submittedOrder.totalEstimasi)}
                    </strong>{' '}
                    ke rekening berikut, lalu unggah bukti transfer:
                  </>
                )}
              </p>
              <div className="mt-2">
                <InfoRekeningAdmin rekening={submittedOrder.rekeningAdmin} />
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Status pembayaran:{' '}
                <strong>
                  {submittedOrder.statusPembayaran
                    ? labelStatusPembayaran(submittedOrder.statusPembayaran)
                    : 'Menunggu Pembayaran (Belum Lunas)'}
                </strong>
                . Pembayaran DP/Tempo dapat dicicil berkali-kali hingga lunas.
              </p>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-2 justify-center">
            <button
              type="button"
              onClick={() => onOpenTransfer(submittedOrder.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Landmark className="h-3.5 w-3.5" />
              Buka Halaman Transfer &amp; Upload Bukti
            </button>
            <button
              type="button"
              onClick={() => downloadBuktiPesananPng(submittedOrder)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              Bukti Pesanan
            </button>
            <button
              type="button"
              onClick={() => downloadBuktiPembayaranPng(submittedOrder, submittedOrder.rekeningAdmin)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Bukti Pembayaran
            </button>
            <button
              type="button"
              onClick={() => {
                setSubmittedOrder(null);
                onNavigate('katalog-pembeli');
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 transition hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Kembali ke Katalog
            </button>
            <button
              type="button"
              onClick={() => onNavigate('pesanan-saya')}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
            >
              Lihat Pesanan Saya
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Keranjang Pesanan Desa</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {boundDesaObj
              ? `Akun ${boundDesaObj.nama_desa} (${getDesaCode(boundDesaObj.nama_desa, boundDesaObj.id)})`
              : `Akun @${currentProfile?.username ?? 'pembeli'}`}{' '}
            · Periksa item keranjang dan ajukan pesanan resmi ke SIMAD
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('katalog-pembeli')}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 shrink-0"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Lanjut Belanja di Katalog
        </button>
      </div>

      {storageWarning && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
          <span>{storageWarning}</span>
          <button
            type="button"
            onClick={clearStorageWarning}
            className="px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 text-[11px] font-semibold shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {cart.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-16 text-center px-4">
          <ShoppingCart className="h-12 w-12 text-slate-300 dark:text-slate-600" />
          <p className="mt-4 text-base font-semibold text-slate-700 dark:text-slate-200">Keranjang Pesanan Masih Kosong</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-md">
            Tambahkan perangkat IT, ATK, atau paket layanan desa dari halaman Katalog Produk &amp; Layanan terlebih dahulu.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('katalog-pembeli')}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            <ShoppingBag className="h-4 w-4" />
            Buka Katalog Produk &amp; Layanan
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Kiri: Daftar Item Keranjang & Ringkasan Harga */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-4">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Item Pesanan ({cartCount})</h2>
                </div>
                <button
                  type="button"
                  onClick={() => clearCart(buyerUid)}
                  className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300"
                >
                  Kosongkan Keranjang
                </button>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {cart.map((c) => {
                  const stok = getProdukStok(c);
                  const thumbUrl =
                    c.gambarUrl ??
                    (c.sourceType === 'produk'
                      ? produkList.find((p) => p.id === c.sourceId)?.gambar_url
                      : undefined);
                  return (
                    <div key={c.key} className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-5 py-4">
                      <div className="h-12 w-12 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
                        {thumbUrl ? (
                          <img src={thumbUrl} alt={c.nama} className="h-full w-full object-cover" />
                        ) : (
                          <Package className="h-5 w-5 text-slate-300 dark:text-slate-600" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-blue-700 dark:text-blue-400">{c.kode}</span>
                          <span className="text-[11px] text-slate-400 dark:text-slate-500 capitalize">
                            · {c.sourceType === 'layanan' ? 'Layanan' : 'Produk'}
                          </span>
                        </div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{c.nama}</p>
                        <p className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 mt-0.5">
                          {formatRupiah(c.harga)} / {c.satuan}
                          {stok !== undefined ? ` · stok tersedia ${stok}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateCartQty(buyerUid, c.key, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                            aria-label="Kurangi jumlah"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-mono-tabular font-bold text-slate-800 dark:text-slate-200">
                            {c.qty}
                          </span>
                          <button
                            type="button"
                            disabled={stok !== undefined && c.qty >= stok}
                            onClick={() => updateCartQty(buyerUid, c.key, 1, stok)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-30"
                            aria-label="Tambah jumlah"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="w-28 text-right text-sm font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                          {formatRupiah(c.harga * c.qty)}
                        </div>

                        <button
                          type="button"
                          onClick={() => removeFromCart(buyerUid, c.key)}
                          className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
                          aria-label="Hapus item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-5 py-4 space-y-1.5">
                {promoEval.diskonNominal > 0 && (
                  <>
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Subtotal Katalog</span>
                      <span className="font-mono-tabular">{formatRupiah(promoEval.subtotal)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <span>
                        Promo Otomatis {promoEval.promoJudul ? `(${promoEval.promoJudul})` : ''} -{promoEval.diskonPersen}%
                      </span>
                      <span className="font-mono-tabular">-{formatRupiah(promoEval.diskonNominal)}</span>
                    </div>
                  </>
                )}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Total Estimasi Pembayaran</span>
                  <span className="text-lg font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                    {formatRupiah(cartTotal)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Kanan: Formulir Pengajuan & Pembayaran Desa */}
          <div className="lg:col-span-5 lg:sticky lg:top-20">
            <form
              onSubmit={handleSubmitOrder}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3.5"
            >
              <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Formulir Pengajuan Pesanan Desa</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Pesanan diverifikasi Admin SIMAD sebelum diterbitkan sebagai invoice resmi.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  {isBoundDesa ? 'Desa Terdaftar (Terkunci per Akun Desa)' : 'Desa Tujuan (opsional)'}
                </label>
                <select
                  value={selectedDesaId}
                  disabled={isBoundDesa}
                  onChange={(e) => setSelectedDesaId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40 disabled:bg-slate-100 dark:disabled:bg-slate-800/50 disabled:text-slate-700 dark:disabled:text-slate-300"
                >
                  {!isBoundDesa && <option value="none">— Pesanan Pribadi / Non-Desa —</option>}
                  {desaList.map((d) => (
                    <option key={d.id} value={d.id}>
                      {getDesaCode(d.nama_desa, d.id)} · {d.nama_desa} ({d.kecamatan})
                    </option>
                  ))}
                </select>
                {!isBoundDesa && selectedDesaId === 'none' && (
                  <input
                    type="text"
                    value={manualInstansi}
                    onChange={(e) => setManualInstansi(e.target.value)}
                    placeholder="Nama instansi / pemesan (opsional, default: Pesanan Pribadi)"
                    className="mt-2 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40"
                  />
                )}
                {isBoundDesa && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Akun Anda terisolasi khusus untuk desa ini agar nomor invoice dan riwayat pesanan tidak tercampur dengan desa lain.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Nama Pemesan</label>
                  <input
                    value={namaPemesan}
                    onChange={(e) => setNamaPemesan(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Jabatan / Instansi</label>
                  <input
                    value={jabatanPemesan}
                    onChange={(e) => setJabatanPemesan(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">No. WhatsApp</label>
                <input
                  value={noWhatsapp}
                  onChange={(e) => setNoWhatsapp(e.target.value)}
                  placeholder="08xx"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-xs font-mono-tabular outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Metode Pembayaran</label>
                <select
                  value={metodePembayaran}
                  onChange={(e) => setMetodePembayaran(e.target.value as PortalOrderPaymentMethod)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40"
                >
                  <option value="tunai">{PAYMENT_LABELS.tunai}</option>
                  <option value="dp_pelunasan">{PAYMENT_LABELS.dp_pelunasan}</option>
                  <option value="tempo">{PAYMENT_LABELS.tempo}</option>
                </select>
              </div>

              {pakaiTransferTunai && (
                <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/30 p-3 space-y-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">
                    <Landmark className="h-3.5 w-3.5" />
                    Transfer Pembayaran Penuh (100%)
                  </p>
                  <div className="rounded-lg bg-white dark:bg-slate-800/80 border border-blue-100 dark:border-blue-900 p-2.5 text-xs flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Total Transfer Penuh</span>
                    <span className="font-mono-tabular font-bold text-blue-700 dark:text-blue-400">{formatRupiah(cartTotal)}</span>
                  </div>
                  <InfoRekeningAdmin rekening={rekeningAdmin} />
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-white dark:bg-slate-800/80 border border-blue-100 dark:border-blue-900 p-2.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={bukaTransferSetelahSubmit}
                      onChange={(e) => setBukaTransferSetelahSubmit(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
                    />
                    <span>
                      <strong className="text-blue-700 dark:text-blue-400">Langsung buka Halaman Transfer &amp; Upload Bukti</strong> setelah mengirim pesanan agar bisa mengisi referensi &amp; struk transfer.
                    </span>
                  </label>
                </div>
              )}

              {pakaiTransferDp && (
                <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/30 p-3 space-y-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">
                    <Landmark className="h-3.5 w-3.5" />
                    Pembayaran Transfer — DP &amp; Cicilan Bertahap
                  </p>

                  <div className="rounded-lg bg-white dark:bg-slate-800/80 border border-blue-100 dark:border-blue-900 p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">Pilih / Atur Nominal DP Awal</span>
                      <span className="font-mono-tabular font-semibold text-blue-700 dark:text-blue-400">{dpPersenEfektif}%</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[20, 30, 50, 70].map((pct) => {
                        const presetVal = Math.max(1, Math.round((cartTotal * pct) / 100));
                        const active = nominalDp === presetVal;
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setCustomDpAmount(presetVal)}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold border transition ${
                              active
                                ? 'bg-blue-600 border-blue-600 text-white'
                                : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            {pct}%
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={cartTotal}
                      value={nominalDp}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setCustomDpAmount(Math.min(cartTotal, Math.max(0, val)));
                      }}
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-xs font-mono-tabular outline-none focus:border-blue-500"
                    />
                    <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-700">
                      <span className="text-slate-500 dark:text-slate-400">Sisa Hutang / Cicilan Berikutnya</span>
                      <span className="font-mono-tabular font-bold text-slate-800 dark:text-slate-200">
                        {formatRupiah(sisaPelunasan)}
                      </span>
                    </div>
                  </div>

                  <div>
                    <InfoRekeningAdmin rekening={rekeningAdmin} />
                    {rekeningAdmin.sumber === 'fallback' && (
                      <p className="mt-1 text-[11px] italic text-amber-600 dark:text-amber-400">
                        Rekening admin belum diatur — memakai rekening default yang aman.
                      </p>
                    )}
                  </div>

                  <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-white dark:bg-slate-800/80 border border-blue-100 dark:border-blue-900 p-2.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={bukaTransferSetelahSubmit}
                      onChange={(e) => setBukaTransferSetelahSubmit(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
                    />
                    <span>
                      <strong className="text-blue-700 dark:text-blue-400">Langsung buka Halaman Transfer &amp; Upload Bukti</strong> setelah kirim pesanan untuk mengonfirmasi transfer DP sebesar{' '}
                      <span className="font-mono-tabular font-semibold">{formatRupiah(nominalDp)}</span>.
                    </span>
                  </label>
                  <p className="flex items-start gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-blue-500 dark:text-blue-400" />
                    Pembayaran DP akan berstatus <em>Terverifikasi Sementara (Belum Lunas)</em> saat diverifikasi admin. Sisa tagihan dapat dicicil beberapa kali hingga lunas.
                  </p>
                </div>
              )}

              {pakaiTransferTempo && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50/40 dark:bg-amber-950/30 p-3 space-y-2.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                    <Clock className="h-3.5 w-3.5" />
                    Pembayaran Tempo — Piutang &amp; Cicilan Desa
                  </p>
                  <div className="rounded-lg bg-white dark:bg-slate-800/80 border border-amber-100 dark:border-amber-900 p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500 dark:text-slate-400">Total Tagihan Tempo</span>
                      <span className="font-mono-tabular font-bold text-amber-800 dark:text-amber-300">{formatRupiah(cartTotal)}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Desa dapat langsung mencicil pembayaran sebagian kapan saja atau membayar setelah pesanan disetujui (belum tercatat lunas hingga total terbayar 100%).
                    </p>
                  </div>
                  <InfoRekeningAdmin rekening={rekeningAdmin} />
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-white dark:bg-slate-800/80 border border-amber-100 dark:border-amber-900 p-2.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={bukaTransferSetelahSubmit}
                      onChange={(e) => setBukaTransferSetelahSubmit(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 accent-blue-600"
                    />
                    <span>
                      <strong className="text-amber-800 dark:text-amber-300">Langsung buka Halaman Transfer</strong> jika ingin langsung menyetor pembayaran pertama / cicilan awal setelah mengirim pesanan.
                    </span>
                  </label>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">Catatan (opsional)</label>
                <textarea
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  rows={2}
                  placeholder="Contoh: kirim hari Kamis, hubungi via WhatsApp dulu"
                  className="w-full resize-none rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2 text-xs outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40"
                />
              </div>

              {formError && (
                <p className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {formError}
                </p>
              )}

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                <Send className="h-4 w-4" />
                Kirim Pesanan Desa
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Pesanan Saya (role: pembeli)                                       */
/* ------------------------------------------------------------------ */

const STATUS_META: Record<PortalOrderRecord['status'], { label: string; cls: string; icon: React.ElementType }> = {
  menunggu: { label: 'Menunggu Verifikasi', cls: 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300', icon: Clock },
  dikonversi: { label: 'Disetujui / Invoice Dibuat', cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300', icon: CheckCircle2 },
  ditolak: { label: 'Ditolak', cls: 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300', icon: XCircle },
};

const SHIPMENT_STAGE_META: Record<
  PortalShipmentStage,
  { label: string; short: string; cls: string; pct: number }
> = {
  proses: {
    label: 'Proses',
    short: 'Proses',
    cls: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300',
    pct: 25,
  },
  kirim: {
    label: 'Kirim',
    short: 'Kirim',
    cls: 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300',
    pct: 65,
  },
  sampai: {
    label: 'Sampai',
    short: 'Sampai',
    cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
    pct: 100,
  },
};

const SHIPMENT_STEPS: { id: PortalShipmentStage; label: string }[] = [
  { id: 'proses', label: 'Proses' },
  { id: 'kirim', label: 'Kirim' },
  { id: 'sampai', label: 'Sampai' },
];

const PesananSayaView: React.FC<{
  onNavigate: (route: NavRoute) => void;
  onOpenTransfer: (orderId: number) => void;
  onOpenTracking: (orderId: number) => void;
}> = ({ onNavigate, onOpenTransfer, onOpenTracking }) => {
  const { desaList, bankList, pengaturanPembayaran } = useSimad();
  const { portalOrders } = usePortalOrders();
  const { currentProfile } = useAuth();
  const [openId, setOpenId] = useState<number | null>(null);

  const rekeningDefault = useMemo(
    () => resolveRekeningAdminUtama(bankList, pengaturanPembayaran),
    [bankList, pengaturanPembayaran]
  );

  const boundDesa = useMemo(
    () =>
      currentProfile?.desaId != null
        ? desaList.find((d) => d.id === currentProfile.desaId) ?? null
        : null,
    [desaList, currentProfile?.desaId]
  );

  const myOrders = useMemo(() => {
    if (!currentProfile) return [];
    return portalOrders
      .filter((o) => {
        if (currentProfile.desaId != null) {
          return o.desaId === currentProfile.desaId;
        }
        return o.buyerUid === currentProfile.uid;
      })
      .sort((a, b) => (a.createdAtIso < b.createdAtIso ? 1 : -1));
  }, [portalOrders, currentProfile]);

  const counts = useMemo(
    () => ({
      total: myOrders.length,
      menunggu: myOrders.filter((o) => o.status === 'menunggu').length,
      dikonversi: myOrders.filter((o) => o.status === 'dikonversi').length,
      ditolak: myOrders.filter((o) => o.status === 'ditolak').length,
    }),
    [myOrders]
  );

  const statCards = [
    { label: 'Total Pesanan', value: counts.total, icon: ShoppingBag, cls: 'text-sky-600 dark:text-sky-400 bg-sky-100 dark:bg-sky-950/60' },
    { label: 'Menunggu', value: counts.menunggu, icon: Clock, cls: 'text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-950/60' },
    { label: 'Selesai', value: counts.dikonversi, icon: CheckCircle2, cls: 'text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/60' },
    { label: 'Ditolak', value: counts.ditolak, icon: XCircle, cls: 'text-rose-600 dark:text-rose-400 bg-rose-100 dark:bg-rose-950/60' },
  ];

  const activeScopeLabel = boundDesa
    ? `${boundDesa.nama_desa} (Kode ${getDesaCode(boundDesa.nama_desa, boundDesa.id)})`
    : currentProfile?.desaName && currentProfile.desaId != null
      ? `${currentProfile.desaName} (Kode ${getDesaCode(currentProfile.desaName, currentProfile.desaId)})`
      : `akun @${currentProfile?.username ?? 'pribadi'}`;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Pesanan Saya</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Riwayat privat khusus <span className="font-semibold text-slate-800 dark:text-slate-200">{activeScopeLabel}</span> · terlindungi dari tampilan pesanan desa lain.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statCards.map((s) => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${s.cls}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xl font-mono-tabular font-bold text-slate-900 dark:text-slate-100">{s.value}</p>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{s.label}</p>
              </div>
            </div>
          );
        })}
      </div>

      {myOrders.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-16 text-center">
          <ClipboardList className="h-12 w-12 text-slate-300 dark:text-slate-600" />
          <p className="mt-4 text-sm font-semibold text-slate-600 dark:text-slate-300">Belum ada pesanan</p>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">Yuk pesan kebutuhan Anda dari katalog SIMAD.</p>
          <button
            type="button"
            onClick={() => onNavigate('katalog-pembeli')}
            className="mt-5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-700"
          >
            Buka Katalog
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {myOrders.map((o) => {
            const meta = STATUS_META[o.status];
            const StatusIcon = meta.icon;
            const isOpen = openId === o.id;
            return (
              <div key={o.id} className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : o.id)}
                  className="flex w-full flex-wrap items-center gap-3 px-5 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800">
                    <ShoppingBag className="h-5 w-5 text-slate-500 dark:text-slate-400" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">{o.orderCode}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatDateId(o.createdAtIso)} · {o.items.length} jenis item ·{' '}
                      {o.namaDesa !== 'Belum ditentukan' ? o.namaDesa : 'Pribadi'}
                    </p>
                  </div>
                  <span className="text-sm font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                    {formatRupiah(o.totalEstimasi)}
                  </span>
                  <span className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${meta.cls}`}>
                    <StatusIcon className="h-3 w-3" />
                    {meta.label}
                  </span>
                  {o.status !== 'ditolak' && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                        SHIPMENT_STAGE_META[normalizeShipmentStage(o.shipmentStage)].cls
                      }`}
                      title="Status Pengiriman"
                    >
                      <Truck className="h-3 w-3" />
                      {SHIPMENT_STAGE_META[normalizeShipmentStage(o.shipmentStage)].short}
                    </span>
                  )}
                  {o.statusPembayaran && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${badgeClassStatusPembayaran(o.statusPembayaran)}`}
                      title="Status Pembayaran"
                    >
                      <Banknote className="h-3 w-3" />
                      {labelStatusPembayaran(o.statusPembayaran)}
                    </span>
                  )}
                </button>

                {isOpen && (
                  <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 px-5 py-4">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[420px] text-left text-xs">
                        <thead>
                          <tr className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">
                            <th className="pb-2">Item</th>
                            <th className="pb-2 text-center">Qty</th>
                            <th className="pb-2 text-right">Harga</th>
                            <th className="pb-2 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {o.items.map((it) => (
                            <tr key={it.key}>
                              <td className="py-2 font-medium text-slate-700 dark:text-slate-200">
                                {it.nama}
                                <span className="ml-1 font-mono text-slate-400 dark:text-slate-500">({it.kode})</span>
                              </td>
                              <td className="py-2 text-center font-mono-tabular text-slate-600 dark:text-slate-300">
                                {it.qty} {it.satuan}
                              </td>
                              <td className="py-2 text-right font-mono-tabular text-slate-600 dark:text-slate-300">
                                {formatRupiah(it.harga)}
                              </td>
                              <td className="py-2 text-right font-mono-tabular font-semibold text-slate-800 dark:text-slate-100">
                                {formatRupiah(it.harga * it.qty)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          {o.diskonNominal != null && o.diskonNominal > 0 && (
                            <tr className="text-emerald-700 dark:text-emerald-400">
                              <td colSpan={3} className="pt-2 text-right font-medium">
                                Promo {o.promoJudul ? `(${o.promoJudul})` : ''} -{o.diskonPersen ?? 0}%
                              </td>
                              <td className="pt-2 text-right font-mono-tabular font-semibold">
                                -{formatRupiah(o.diskonNominal)}
                              </td>
                            </tr>
                          )}
                          <tr>
                            <td colSpan={3} className="pt-3 text-right font-semibold text-slate-500 dark:text-slate-400">
                              Total Estimasi
                            </td>
                            <td className="pt-3 text-right text-sm font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                              {formatRupiah(o.totalEstimasi)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                      <p>
                        <span className="font-semibold text-slate-500 dark:text-slate-400">Metode Pembayaran: </span>
                        {PAYMENT_LABELS[o.metodePembayaran]}
                      </p>
                      <p>
                        <span className="font-semibold text-slate-500 dark:text-slate-400">No. WhatsApp: </span>
                        <span className="font-mono-tabular">{o.noWhatsapp}</span>
                      </p>
                      {o.catatan && (
                        <p className="sm:col-span-2">
                          <span className="font-semibold text-slate-500 dark:text-slate-400">Catatan: </span>
                          {o.catatan}
                        </p>
                      )}
                      {o.status === 'dikonversi' && o.convertedInvoice && (
                        <p className="sm:col-span-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 font-semibold text-emerald-700 dark:text-emerald-300">
                          Pesanan dikonversi menjadi invoice {o.convertedInvoice}. Silakan lanjut ke bagian keuangan
                          untuk proses pembayaran.
                        </p>
                      )}
                      {o.status === 'ditolak' && (
                        <p className="sm:col-span-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-rose-700 dark:text-rose-300">
                          <span className="font-semibold">Alasan penolakan: </span>
                          {o.rejectionReason || '-'}
                        </p>
                      )}
                    </div>

                    {(o.jalurPembayaran === 'TRANSFER_BANK' || o.metodePembayaran === 'tempo') && o.status !== 'ditolak' && (() => {
                      const terbayar = Math.min(o.totalEstimasi, Math.max(0, o.totalTerbayar ?? 0));
                      const sisa = o.sisaPelunasan ?? Math.max(0, o.totalEstimasi - terbayar);
                      const targetRekening = o.rekeningAdmin ?? rekeningDefault;
                      const isPending = isPendingVerifyStatus(o.statusPembayaran);
                      const isPartialVerified = isVerifiedPartialStatus(o.statusPembayaran);
                      return (
                        <div className="mt-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 p-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">
                              <Landmark className="h-3.5 w-3.5" />
                              {o.metodePembayaran === 'tempo'
                                ? 'Pembayaran Tempo — Cicilan Bertahap'
                                : o.metodePembayaran === 'tunai'
                                  ? 'Pembayaran Transfer Bank'
                                  : 'Pembayaran Transfer — DP & Cicilan Bertahap'}
                            </p>
                            {o.statusPembayaran && (
                              <span
                                className={`ml-auto rounded-md px-2.5 py-1 text-[11px] font-semibold ${badgeClassStatusPembayaran(o.statusPembayaran)}`}
                              >
                                {labelStatusPembayaran(o.statusPembayaran)}
                              </span>
                            )}
                          </div>

                          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Sudah Terbayar (Terverifikasi)
                              </p>
                              <p className="mt-1 text-sm font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                                {formatRupiah(terbayar)}
                              </p>
                            </div>
                            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Sisa Tagihan / Hutang
                              </p>
                              <p className="mt-1 text-sm font-mono-tabular font-bold text-rose-700 dark:text-rose-400">
                                {formatRupiah(sisa)}
                              </p>
                            </div>
                            <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Total Pesanan
                              </p>
                              <p className="mt-1 text-sm font-mono-tabular font-bold text-slate-800 dark:text-slate-200">
                                {formatRupiah(o.totalEstimasi)}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3">
                            <InfoRekeningAdmin rekening={targetRekening} />
                          </div>

                          {o.riwayatPembayaran && o.riwayatPembayaran.length > 0 && (
                            <div className="mt-3 space-y-1.5 border-t border-slate-100 dark:border-slate-800 pt-3">
                              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Riwayat Cicilan / Pembayaran ({o.riwayatPembayaran.length})
                              </p>
                              <div className="space-y-1.5">
                                {o.riwayatPembayaran.map((rp) => (
                                  <div
                                    key={rp.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs"
                                  >
                                    <div>
                                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                                        Tahap #{rp.tahapKe} ({rp.jenis.toUpperCase()})
                                      </span>{' '}
                                      · <span className="font-mono-tabular font-bold text-blue-700 dark:text-blue-400">{formatRupiah(rp.nominal)}</span>
                                      <span className="text-slate-500 dark:text-slate-400">
                                        {' '}· {rp.pengirimBank} · Ref: {rp.referensiTransfer}
                                      </span>
                                      {rp.verifikasi?.catatan && (
                                        <span className="text-slate-500 dark:text-slate-400"> — {rp.verifikasi.catatan}</span>
                                      )}
                                    </div>
                                    <span
                                      className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                                        rp.status === 'terverifikasi_lunas'
                                          ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                          : rp.status === 'terverifikasi_sementara'
                                            ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                                            : rp.status === 'ditolak'
                                              ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                              : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                      }`}
                                    >
                                      {rp.status === 'terverifikasi_lunas'
                                        ? 'Terverifikasi Lunas'
                                        : rp.status === 'terverifikasi_sementara'
                                          ? 'Terverifikasi Sementara (Belum Lunas)'
                                          : rp.status === 'ditolak'
                                            ? 'Ditolak'
                                            : 'Menunggu Verifikasi'}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="mt-3 flex flex-wrap gap-2">
                            {o.statusPembayaran === 'LUNAS' || sisa === 0 ? (
                              <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Pembayaran sudah lunas seluruhnya. Terima kasih!
                              </p>
                            ) : isPending ? (
                              <p className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                                <Clock className="h-3.5 w-3.5" />
                                Pengajuan transfer {o.pembayaranPending ? formatRupiah(o.pembayaranPending.nominal) : ''} sedang menunggu verifikasi mutasi oleh admin.
                              </p>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onOpenTransfer(o.id)}
                                className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700"
                              >
                                {o.statusPembayaran === 'DP_DITOLAK'
                                  ? 'Upload Ulang Bukti & Konfirmasi Transfer'
                                  : isPartialVerified
                                    ? 'Bayar Cicilan / Pelunasan Berikutnya'
                                    : o.metodePembayaran === 'tempo'
                                      ? 'Bayar Cicilan Tempo Sekarang'
                                      : o.metodePembayaran === 'tunai'
                                        ? 'Konfirmasi & Upload Bukti Transfer'
                                        : 'Konfirmasi & Upload Bukti DP / Cicilan'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-700 pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => downloadBuktiPesananPng(o)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                        >
                          <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                          Unduh Bukti Pesanan
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadBuktiPembayaranPng(o, o.rekeningAdmin ?? rekeningDefault)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                        >
                          <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          Unduh Bukti Pembayaran
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {o.status !== 'ditolak' && (
                          <button
                            type="button"
                            onClick={() => onOpenTracking(o.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50"
                          >
                            <Truck className="h-3.5 w-3.5" />
                            Lacak Pengiriman
                          </button>
                        )}
                        {o.status !== 'ditolak' && o.statusPembayaran !== 'LUNAS' && (
                          <button
                            type="button"
                            onClick={() => onOpenTransfer(o.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-slate-600"
                          >
                            <span>Buka Halaman Transfer</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ */
/*  Lacak Pengiriman Desa (role: pembeli)                              */
/* ------------------------------------------------------------------ */

const LacakPengirimanView: React.FC<{
  initialOrderId: number | null;
  onNavigate: (route: NavRoute) => void;
}> = ({ initialOrderId, onNavigate }) => {
  const { desaList } = useSimad();
  const { portalOrders, confirmOrderReceived } = usePortalOrders();
  const { currentProfile } = useAuth();

  const [filterMode, setFilterMode] = useState<'semua' | 'diproses' | 'perjalanan' | 'selesai'>('semua');
  const [search, setSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(initialOrderId);
  const [confirmNotice, setConfirmNotice] = useState<string | null>(null);

  const boundDesa = useMemo(
    () =>
      currentProfile?.desaId != null
        ? desaList.find((d) => d.id === currentProfile.desaId) ?? null
        : null,
    [desaList, currentProfile?.desaId]
  );

  const myShipments = useMemo(() => {
    if (!currentProfile) return [];
    return portalOrders
      .filter((o) => {
        if (o.status === 'ditolak') return false;
        if (currentProfile.desaId != null) {
          return o.desaId === currentProfile.desaId;
        }
        return o.buyerUid === currentProfile.uid;
      })
      .sort((a, b) => (a.createdAtIso < b.createdAtIso ? 1 : -1));
  }, [portalOrders, currentProfile]);

  const getOrderStage = (o: PortalOrderRecord): PortalShipmentStage =>
    normalizeShipmentStage(o.shipmentStage);

  const getOrderPct = (o: PortalOrderRecord): number =>
    o.shipmentProgressPct ?? SHIPMENT_STAGE_META[getOrderStage(o)].pct;

  const filteredShipments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return myShipments.filter((o) => {
      const stage = getOrderStage(o);
      if (filterMode === 'diproses' && stage !== 'proses') {
        return false;
      }
      if (filterMode === 'perjalanan' && stage !== 'kirim') {
        return false;
      }
      if (filterMode === 'selesai' && stage !== 'sampai') {
        return false;
      }
      if (q) {
        const resi = (o.shipmentResi ?? '').toLowerCase();
        const code = o.orderCode.toLowerCase();
        const itemHit = o.items.some((it) => it.nama.toLowerCase().includes(q));
        if (!resi.includes(q) && !code.includes(q) && !itemHit) return false;
      }
      return true;
    });
  }, [myShipments, filterMode, search]);

  const activeOrder = useMemo(() => {
    if (selectedOrderId != null) {
      const found = filteredShipments.find((o) => o.id === selectedOrderId) ?? myShipments.find((o) => o.id === selectedOrderId);
      if (found) return found;
    }
    return filteredShipments[0] ?? myShipments[0] ?? null;
  }, [selectedOrderId, filteredShipments, myShipments]);

  const activeStage = activeOrder ? getOrderStage(activeOrder) : 'proses';
  const activePct = activeOrder ? getOrderPct(activeOrder) : 0;
  const activeStepIdx = SHIPMENT_STEPS.findIndex((s) => s.id === activeStage);
  const canConfirmReceipt = activeOrder?.status === 'dikonversi' && activeStage === 'kirim';

  const activeDestDesa = useMemo(() => {
    if (activeOrder?.desaId != null) {
      return desaList.find((d) => d.id === activeOrder.desaId) ?? boundDesa;
    }
    return boundDesa;
  }, [activeOrder, desaList, boundDesa]);

  const mapRoute: MapShipmentRoute[] = useMemo(() => {
    if (!activeOrder || !activeDestDesa) return [];
    return [
      {
        orderId: activeOrder.id,
        orderCode: activeOrder.orderCode,
        shipmentResi: activeOrder.shipmentResi,
        namaDesa: activeDestDesa.nama_desa,
        desaId: activeDestDesa.id,
        kecamatan: activeDestDesa.kecamatan,
        stage: activeStage,
        progressPct: activePct,
        kurir: activeOrder.shipmentKurir,
        currentLocation: activeOrder.shipmentCurrentLocation,
        estimasiTiba: activeOrder.shipmentEstimasiTiba,
      },
    ];
  }, [activeOrder, activeDestDesa, activeStage, activePct]);

  const countDiproses = myShipments.filter((o) => getOrderStage(o) === 'proses').length;
  const countPerjalanan = myShipments.filter((o) => getOrderStage(o) === 'kirim').length;
  const countSelesai = myShipments.filter((o) => getOrderStage(o) === 'sampai').length;

  const activeScopeLabel = boundDesa
    ? `${boundDesa.nama_desa} (Kode ${getDesaCode(boundDesa.nama_desa, boundDesa.id)})`
    : currentProfile?.desaName && currentProfile.desaId != null
      ? `${currentProfile.desaName} (Kode ${getDesaCode(currentProfile.desaName, currentProfile.desaId)})`
      : `akun @${currentProfile?.username ?? 'pribadi'}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Lacak Pengiriman Pesanan</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Pantau posisi pengiriman barang &amp; perangkat desa untuk{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">{activeScopeLabel}</span> secara terstruktur.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('pesanan-saya')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 self-start sm:self-auto"
        >
          <ClipboardList className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          Daftar Pesanan Saya
        </button>
      </div>

      {/* KPI Ringkas */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Proses</p>
            <p className="text-2xl font-mono-tabular font-bold text-indigo-700 dark:text-indigo-400 mt-1">{countDiproses}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
            <Package className="h-5 w-5" />
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Kirim</p>
            <p className="text-2xl font-mono-tabular font-bold text-blue-700 dark:text-blue-400 mt-1">{countPerjalanan}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <Truck className="h-5 w-5" />
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Sampai</p>
            <p className="text-2xl font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400 mt-1">{countSelesai}</p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Filter & Pencarian */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor resi, kode order, atau nama barang..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-blue-500"
          />
        </div>
        <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1 self-start md:self-auto">
          {(
            [
              { id: 'semua', label: 'Semua' },
              { id: 'diproses', label: 'Proses' },
              { id: 'perjalanan', label: 'Kirim' },
              { id: 'selesai', label: 'Sampai' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterMode(f.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                filterMode === f.id
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {myShipments.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-16 text-center">
          <Truck className="h-12 w-12 text-slate-300 dark:text-slate-600" />
          <p className="mt-4 text-sm font-semibold text-slate-700 dark:text-slate-200">Belum ada pengiriman untuk dilacak</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Pesanan desa yang Anda buat dari katalog akan muncul otomatis di sini.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('katalog-pembeli')}
            className="mt-5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Belanja di Katalog
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Kolom Kiri: Daftar Pengiriman Desa */}
          <div className="lg:col-span-4 space-y-2.5">
            {filteredShipments.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada pengiriman sesuai pencarian atau filter ini.
              </div>
            ) : (
              filteredShipments.map((o) => {
                const st = getOrderStage(o);
                const pct = getOrderPct(o);
                const stMeta = SHIPMENT_STAGE_META[st];
                const isActive = activeOrder?.id === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(o.id);
                      setConfirmNotice(null);
                    }}
                    className={`w-full text-left rounded-xl border p-4 transition-colors ${
                      isActive
                        ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/40 shadow-xs'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {o.shipmentResi || o.orderCode}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Order {o.orderCode} · {o.items.length} item
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${stMeta.cls}`}>
                        {stMeta.label}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center gap-2">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            st === 'sampai'
                              ? 'bg-emerald-500'
                              : st === 'kirim'
                                ? 'bg-blue-600'
                                : 'bg-indigo-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[11px] font-mono-tabular font-semibold text-slate-600 dark:text-slate-300">{pct}%</span>
                    </div>
                    {o.shipmentCurrentLocation && (
                      <p className="mt-2 text-[11px] text-slate-600 dark:text-slate-400 truncate flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-slate-400 dark:text-slate-500 shrink-0" />
                        {o.shipmentCurrentLocation}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Kolom Kanan: Detail Pelacakan & Peta Rute */}
          {activeOrder && (
            <div className="lg:col-span-8 space-y-5">
              {confirmNotice && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
                  <span>{confirmNotice}</span>
                  <button
                    type="button"
                    onClick={() => setConfirmNotice(null)}
                    className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-200"
                  >
                    ✕
                  </button>
                </div>
              )}

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-slate-900 dark:text-slate-100">
                        {activeOrder.shipmentResi || 'Menunggu Resi Gudang'}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${SHIPMENT_STAGE_META[activeStage].cls}`}
                      >
                        {SHIPMENT_STAGE_META[activeStage].label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Order <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">{activeOrder.orderCode}</span>
                      {activeOrder.convertedInvoice && (
                        <>
                          {' · '}Invoice{' '}
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">{activeOrder.convertedInvoice}</span>
                        </>
                      )}
                      {' · '}Tujuan <span className="font-semibold text-slate-700 dark:text-slate-200">{activeOrder.namaDesa}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Progres Pengiriman</p>
                    <p
                      className={`text-xl font-mono-tabular font-bold ${
                        activeStage === 'sampai'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : activeStage === 'kirim'
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-indigo-700 dark:text-indigo-400'
                      }`}
                    >
                      {activePct}%
                    </p>
                  </div>
                </div>

                {/* 3-Step Horizontal Tracker (Proses, Kirim, Sampai) */}
                <div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mb-3">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        activeStage === 'sampai'
                          ? 'bg-emerald-500'
                          : activeStage === 'kirim'
                            ? 'bg-blue-600'
                            : 'bg-indigo-500'
                      }`}
                      style={{ width: `${activePct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {SHIPMENT_STEPS.map((step, idx) => {
                      const reached = idx <= activeStepIdx;
                      const isCurrent = step.id === activeStage;
                      return (
                        <div
                          key={step.id}
                          className={`rounded-lg border px-3 py-2.5 text-center transition-colors ${
                            isCurrent
                              ? activeStage === 'sampai'
                                ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300'
                                : 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300'
                              : reached
                                ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          <div className="text-[10px] font-mono-tabular font-bold">Tahap {idx + 1}</div>
                          <div className="text-xs font-semibold mt-0.5 truncate">{step.label}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Peta Rute Gudang -> Desa Pembeli */}
                {activeDestDesa && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                      <span className="inline-flex items-center gap-1.5">
                        <Navigation className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        Peta Rute Pengiriman ke {activeDestDesa.nama_desa}
                      </span>
                      <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                        Gudang SIMAD Banjarnegara → Kec. {activeDestDesa.kecamatan}
                      </span>
                    </div>
                    <BanjarnegaraMap
                      desaList={[activeDestDesa]}
                      focusedKecamatan={null}
                      selectedDesaId={activeDestDesa.id}
                      onSelectDesa={() => {}}
                      shipments={mapRoute}
                      selectedShipmentId={activeOrder.id}
                      onSelectShipment={() => {}}
                      showActivationPins={true}
                      showShipmentRoutes={true}
                      heightClass="h-[350px]"
                    />
                  </div>
                )}

                {/* Info Kurir & Tombol Konfirmasi Diterima */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 text-xs">
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Armada / Kurir</p>
                    <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {activeOrder.shipmentKurir || 'Menunggu Penugasan Kurir'}
                    </p>
                    {activeOrder.shipmentKurirHp && (
                      <p className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 mt-0.5 font-mono-tabular">
                        <Phone className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                        {activeOrder.shipmentKurirHp}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-slate-500 dark:text-slate-400">Lokasi Terkini</p>
                    <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {activeOrder.shipmentCurrentLocation || 'Gudang SIMAD Banjarnegara'}
                    </p>
                  </div>
                  <div className="flex flex-col justify-between gap-2">
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Estimasi Tiba</p>
                      <p className="font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                        {activeOrder.shipmentEstimasiTiba || 'Menyesuaikan jadwal kirim'}
                      </p>
                    </div>
                    {activeOrder.status === 'dikonversi' && activeStage !== 'sampai' && (
                      <div className="space-y-1">
                        <button
                          type="button"
                          disabled={!canConfirmReceipt}
                          onClick={() => {
                            if (!canConfirmReceipt) return;
                            confirmOrderReceived(
                              activeOrder.id,
                              currentProfile?.namaLengkap || activeOrder.namaPemesan
                            );
                            setConfirmNotice(
                              `Pesanan ${activeOrder.orderCode} berhasil dikonfirmasi sudah sampai di ${activeOrder.namaDesa}.`
                            );
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:bg-slate-200 dark:disabled:bg-slate-700 disabled:text-slate-500 dark:disabled:text-slate-400 disabled:cursor-not-allowed transition-colors"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Konfirmasi Pesanan Diterima
                        </button>
                        {!canConfirmReceipt && (
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                            Aktif setelah pesanan berstatus Kirim.
                          </p>
                        )}
                      </div>
                    )}
                    {activeStage === 'sampai' && activeOrder.shipmentReceivedIso && (
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        ✓ Diterima oleh {activeOrder.shipmentReceivedBy ?? 'Perangkat Desa'} ({formatDateId(activeOrder.shipmentReceivedIso)})
                      </p>
                    )}
                  </div>
                </div>

                {/* Timeline Riwayat Pengiriman */}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-3">
                    Riwayat Perjalanan Paket
                  </h3>
                  <div className="space-y-3 border-l-2 border-slate-200 dark:border-slate-700 ml-2 pl-4">
                    {[...(activeOrder.shipmentHistory ?? [])]
                      .reverse()
                      .map((ev, idx) => {
                        const evStage = normalizeShipmentStage(ev.stage);
                        return (
                        <div key={`${ev.waktuIso}-${idx}`} className="relative">
                          <span
                            className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                              idx === 0
                                ? evStage === 'sampai'
                                  ? 'bg-emerald-500'
                                  : evStage === 'kirim'
                                    ? 'bg-blue-600'
                                    : 'bg-indigo-500'
                                : 'bg-slate-400 dark:bg-slate-600'
                            }`}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                              {SHIPMENT_STAGE_META[evStage].label} — {ev.lokasi}
                            </p>
                            <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                              {formatDateId(ev.waktuIso)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{ev.keterangan}</p>
                          {ev.petugas && (
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">Petugas: {ev.petugas}</p>
                          )}
                        </div>
                        );
                      })}
                  </div>
                </div>

                {/* Daftar Item dalam Pengiriman */}
                <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                    Rincian Barang ({activeOrder.items.length} jenis item)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeOrder.items.map((it) => (
                      <div
                        key={it.key}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">{it.nama}</p>
                          <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{it.kode}</p>
                        </div>
                        <span className="font-mono-tabular font-bold text-slate-700 dark:text-slate-200 shrink-0">
                          {it.qty} {it.satuan}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const PembeliViews: React.FC<PembeliViewsProps> = ({ mode, onNavigate }) => {
  const { currentProfile } = useAuth();
  const [transferOrderId, setTransferOrderId] = useState<number | null>(null);
  const [trackingOrderId, setTrackingOrderId] = useState<number | null>(null);

  const handleOpenTransfer = (orderId: number) => {
    setTransferOrderId(orderId);
    onNavigate('transfer-pembayaran');
  };

  const handleOpenTracking = (orderId: number) => {
    setTrackingOrderId(orderId);
    onNavigate('lacak-pengiriman');
  };

  if (mode === 'transfer-pembayaran') {
    return (
      <TransferPembayaranPanel
        initialOrderId={transferOrderId}
        buyerUid={currentProfile?.uid}
        buyerUsername={currentProfile?.username}
        buyerDesaId={currentProfile?.desaId ?? null}
        onBackToCatalog={() => onNavigate('katalog-pembeli')}
      />
    );
  }

  if (mode === 'lacak-pengiriman') {
    return <LacakPengirimanView initialOrderId={trackingOrderId} onNavigate={onNavigate} />;
  }

  if (mode === 'keranjang-pembeli') {
    return <KeranjangPembeliView onNavigate={onNavigate} onOpenTransfer={handleOpenTransfer} />;
  }

  if (mode === 'katalog-pembeli') {
    return <KatalogPembeliView onNavigate={onNavigate} />;
  }

  return (
    <PesananSayaView
      onNavigate={onNavigate}
      onOpenTransfer={handleOpenTransfer}
      onOpenTracking={handleOpenTracking}
    />
  );
};
