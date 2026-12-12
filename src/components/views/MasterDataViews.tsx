import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Edit3,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Navigation,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Table2,
  Trash2,
  Truck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { formatRupiah, useSimad } from '../../context/SimadContext';
import { usePortalOrders } from '../../context/PortalOrderContext';
import { useAuth } from '../../context/AuthContext';
import { DesaItem, NavRoute, ProdukItem } from '../../types/simad';
import { normalizeShipmentStage, PortalShipmentStage } from '../../types/portalOrder';
import { BanjarnegaraMap, MapShipmentRoute } from '../BanjarnegaraMap';
import { compressImageFileToDataUrl, getSafeImageDataOrHttpUrl } from '../../utils/imageUpload';
import { calculateSaldoBankSummary } from '../../utils/saldoBank';
import { suggestCheckpointLocation } from '../../utils/roadRouting';
import { getTodayIso } from '../../utils/dateHelper';
import {
  BANJARNEGARA_KECAMATAN_CATALOG,
  GeoBanjarnegaraCollection,
  GeoDesaFeature,
  getKecamatanColor,
  normalizeDesaKey,
  normalizeKecamatanKey,
} from '../../utils/geojsonBanjarnegara';
import { TrackingWebsiteDesaView } from './TrackingWebsiteDesaView';

interface MasterDataViewsProps {
  mode:
    | 'produk'
    | 'kategori'
    | 'stock-opname'
    | 'vendor'
    | 'layanan'
    | 'desa'
    | 'peta-desa'
    | 'tracking-desa'
    | 'peralatan'
    | 'biaya'
    | 'website-desa';
  onNavigate: (route: NavRoute) => void;
  initialTrackOrderId?: number | null;
  onClearInitialTrackOrder?: () => void;
  onOpenWebsiteMaintenance?: (desaId: number) => void;
}

export const MasterDataViews: React.FC<MasterDataViewsProps> = ({
  mode,
  onNavigate,
  initialTrackOrderId,
  onClearInitialTrackOrder,
  onOpenWebsiteMaintenance,
}) => {
  const {
    produkList,
    kategoriList,
    vendorList,
    layananList,
    desaList,
    peralatanList,
    biayaList,
    websiteDesaList,
    opnameLogs,
    pembelianList,
    bankList,
    mutasiList,
    createPurchase,
    markPurchasePaid,
    addProduk,
    updateProduk,
    toggleProdukStatus,
    addKategori,
    toggleKategoriStatus,
    recordStockOpname,
    addVendor,
    toggleVendorStatus,
    addLayanan,
    toggleLayananStatus,
    addDesa,
    updateDesa,
    updateDesaCoords,
    addPeralatan,
    updatePeralatan,
    addBiaya,
    toggleBiayaStatus,
    addWebsiteDesa,
    updateWebsiteDesa,
  } = useSimad();
  const { portalOrders, updateOrderShipment } = usePortalOrders();
  const { currentProfile, registeredUsers, isMainAdmin, canAccessRoute } = useAuth();
  const canManageShipments =
    isMainAdmin || currentProfile?.role === 'admin' || currentProfile?.role === 'akunting';

  const physicalProducts = useMemo(
    () => produkList.filter((p) => p.jenis !== 'layanan'),
    [produkList]
  );
  const activeVendors = useMemo(
    () => vendorList.filter((v) => v.status === 'aktif'),
    [vendorList]
  );
  const activeBanks = useMemo(
    () => bankList.filter((b) => b.status === 'aktif'),
    [bankList]
  );

  // Produk state
  const [prodSearch, setProdSearch] = useState('');
  const [prodKat, setProdKat] = useState<number>(0);
  const [prodStatusFilter, setProdStatusFilter] = useState<'semua' | 'aktif' | 'menipis' | 'nonaktif'>('semua');
  const [showAddProd, setShowAddProd] = useState(false);
  const [editingProd, setEditingProd] = useState<ProdukItem | null>(null);
  const [prodImageError, setProdImageError] = useState<string | null>(null);
  const [newProd, setNewProd] = useState({
    kode_produk: '',
    nama_produk: '',
    kategori_id: kategoriList[0]?.id ?? 1,
    vendor_id: vendorList[0]?.id ?? 1,
    harga_satuan: 0,
    harga_grosir: 0,
    satuan: 'unit',
    stok_minimal: 2,
    stok_tersedia: 10,
    gambar_url: '',
  });

  const handleProductImageUpload = async (
    file: File | undefined,
    onLoaded: (dataUrl: string) => void
  ) => {
    if (!file) return;
    setProdImageError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        maxDimension: 720,
        quality: 0.8,
        maxFileSizeMb: 5,
      });
      onLoaded(compressed);
    } catch (err) {
      setProdImageError(err instanceof Error ? err.message : 'Gagal memproses gambar produk.');
    }
  };

  // Kategori state
  const [newKatName, setNewKatName] = useState('');
  const [newKatDesc, setNewKatDesc] = useState('');

  // Opname state
  const [opProdId, setOpProdId] = useState<number>(physicalProducts[0]?.id ?? 1);
  const [opFisik, setOpFisik] = useState<number>(physicalProducts[0]?.stok_tersedia ?? 0);
  const [opCatatan, setOpCatatan] = useState('');

  // Vendor state
  const [showAddVendor, setShowAddVendor] = useState(false);
  const [newVendor, setNewVendor] = useState({
    kode_vendor: '',
    nama_vendor: '',
    kota: '',
    nama_kontak: '',
    no_hp: '',
    email: '',
  });
  const [showVendorOrder, setShowVendorOrder] = useState(false);
  const [orderVendorId, setOrderVendorId] = useState<number>(
    activeVendors[0]?.id ?? vendorList[0]?.id ?? 1
  );
  const [orderItemMode, setOrderItemMode] = useState<'katalog' | 'custom'>('katalog');
  const [orderProdukId, setOrderProdukId] = useState<number>(physicalProducts[0]?.id ?? 1);
  const [orderCustomName, setOrderCustomName] = useState('');
  const [orderQty, setOrderQty] = useState<number>(5);
  const [orderUnitPrice, setOrderUnitPrice] = useState<number>(
    physicalProducts[0]?.harga_grosir ?? 0
  );
  const [orderDraftItems, setOrderDraftItems] = useState<
    { produk_id: number; nama_produk: string; qty: number; harga: number }[]
  >([]);
  const [orderPayStatus, setOrderPayStatus] = useState<'belum_lunas' | 'lunas'>('lunas');
  const [orderBankId, setOrderBankId] = useState<number>(
    activeBanks[0]?.id ?? bankList[0]?.id ?? 1
  );
  const [orderNote, setOrderNote] = useState('');
  const [vendorOrderNotice, setVendorOrderNotice] = useState<string | null>(null);
  const [vendorOrderError, setVendorOrderError] = useState<string | null>(null);
  const [payingVendorPoId, setPayingVendorPoId] = useState<number | null>(null);
  const [payVendorPoBankId, setPayVendorPoBankId] = useState<number>(
    activeBanks[0]?.id ?? bankList[0]?.id ?? 1
  );

  // Layanan state
  const [showAddLayanan, setShowAddLayanan] = useState(false);
  const [newLayanan, setNewLayanan] = useState({
    kode_layanan: '',
    nama_layanan: '',
    kategori: 'Website Desa',
    harga: 2500000,
    durasi: '1 Tahun',
    deskripsi: '',
  });

  // Desa & Edit Coords state
  const [showAddDesa, setShowAddDesa] = useState(false);
  const [newDesa, setNewDesa] = useState({
    nama_desa: '',
    kecamatan: 'Susukan',
    alamat: '',
    nama_kepala_desa: '',
    no_hp_kepala_desa: '',
    nama_admin_it: '',
    email_desa: '',
    domain: '',
    limit_kredit: 30000000,
  });
  const [editingDesaId, setEditingDesaId] = useState<number | null>(null);
  const [draftLat, setDraftLat] = useState(-7.42);
  const [draftLng, setDraftLng] = useState(109.62);
  const [coordsNotice, setCoordsNotice] = useState<string | null>(null);
  const [pendingGeoCoords, setPendingGeoCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Peta Desa & Pelacakan Pengiriman state
  const [focusedKec, setFocusedKec] = useState<string | null>(null);
  const [selectedMapDesa, setSelectedMapDesa] = useState<DesaItem | null>(desaList[0] ?? null);
  const [mapLayerMode, setMapLayerMode] = useState<'semua' | 'keaktifan' | 'pengiriman'>('semua');
  const [petaSideTab, setPetaSideTab] = useState<'pengiriman' | 'kecamatan'>('kecamatan');
  const [geoCollection, setGeoCollection] = useState<GeoBanjarnegaraCollection | null>(null);
  const [geoSearch, setGeoSearch] = useState('');
  const [focusedGeoObjectId, setFocusedGeoObjectId] = useState<number | null>(null);
  const [selectedShipmentId, setSelectedShipmentId] = useState<number | null>(null);
  const [shipFilter, setShipFilter] = useState<'aktif' | 'selesai' | 'semua'>('semua');
  const [shipStageDraft, setShipStageDraft] = useState<PortalShipmentStage>('kirim');
  const [shipLocationDraft, setShipLocationDraft] = useState('');
  const [shipKurirDraft, setShipKurirDraft] = useState('');
  const [shipKurirHpDraft, setShipKurirHpDraft] = useState('');
  const [shipEtaDraft, setShipEtaDraft] = useState('');
  const [shipProgressDraft, setShipProgressDraft] = useState<number>(65);
  const [shipNoteDraft, setShipNoteDraft] = useState('');
  const [shipNotice, setShipNotice] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== 'peta-desa' || !canManageShipments || initialTrackOrderId == null) return;
    const target = portalOrders.find((o) => o.id === initialTrackOrderId && o.desaId != null && o.status !== 'ditolak');
    if (target) {
      const desa = desaList.find((d) => d.id === target.desaId);
      const stage = normalizeShipmentStage(target.shipmentStage);
      const pct = stage === 'sampai' ? 100 : (target.shipmentProgressPct ?? (stage === 'kirim' ? 65 : 25));
      setPetaSideTab('pengiriman');
      setSelectedShipmentId(target.id);
      if (desa) {
        setSelectedMapDesa(desa);
        setFocusedKec(desa.kecamatan);
      }
      setShipStageDraft(stage);
      setShipProgressDraft(pct);
      setShipLocationDraft(
        target.shipmentCurrentLocation?.trim() ||
          suggestCheckpointLocation(desa?.kecamatan ?? '-', desa?.nama_desa ?? target.namaDesa, stage, pct)
      );
      setShipKurirDraft(target.shipmentKurir?.trim() ?? '');
      setShipKurirHpDraft(target.shipmentKurirHp ?? '');
      setShipEtaDraft(target.shipmentEstimasiTiba ?? '');
      setShipNoteDraft('');
      setShipNotice(null);
    }
    onClearInitialTrackOrder?.();
  }, [mode, canManageShipments, initialTrackOrderId, portalOrders, desaList, onClearInitialTrackOrder]);

  // Peralatan, Biaya, Website Desa forms
  const [showAddAlat, setShowAddAlat] = useState(false);
  const [newAlat, setNewAlat] = useState({
    kode: '',
    nama_peralatan: '',
    kategori: 'Jaringan',
    kondisi: 'Baik' as 'Baik' | 'Perlu Servis' | 'Rusak',
    status: 'Tersedia' as 'Tersedia' | 'Dipinjam' | 'Maintenance',
    lokasi: 'Gudang Kantor',
  });

  const [showAddBiaya, setShowAddBiaya] = useState(false);
  const [newBiaya, setNewBiaya] = useState({
    kode: '',
    nama_biaya: '',
    kategori: 'Transportasi' as 'Transportasi' | 'Operasional' | 'Hosting & Domain' | 'Lainnya',
    tarif_standar: 150000,
    satuan: 'kunjungan',
  });

  const [showAddWeb, setShowAddWeb] = useState(false);
  const [newWeb, setNewWeb] = useState({
    desa_id: desaList[0]?.id ?? 1,
    domain: '',
    paket: 'SID Pro + OpenData',
    ssl_aktif: true,
    expired_date: '2027-12-31',
  });

  const kecamatanStats = useMemo(() => {
    const map = new Map<string, number>();
    desaList.forEach((d) => map.set(d.kecamatan, (map.get(d.kecamatan) ?? 0) + 1));
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [desaList]);

  const getKatName = (id: number) => kategoriList.find((k) => k.id === id)?.nama_kategori ?? '-';
  const getDesaName = (id: number) => desaList.find((d) => d.id === id)?.nama_desa ?? '-';

  if (mode === 'produk') {
    const filtered = produkList.filter((p) => {
      if (prodKat !== 0 && p.kategori_id !== prodKat) return false;
      if (prodStatusFilter === 'aktif' && p.status !== 'aktif') return false;
      if (prodStatusFilter === 'nonaktif' && p.status !== 'nonaktif') return false;
      if (
        prodStatusFilter === 'menipis' &&
        (p.jenis === 'layanan' || p.stok_tersedia > p.stok_minimal)
      ) {
        return false;
      }
      const q = prodSearch.trim().toLowerCase();
      if (q && !p.nama_produk.toLowerCase().includes(q) && !p.kode_produk.toLowerCase().includes(q)) return false;
      return true;
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Manajemen Produk</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Katalog perangkat IT, ATK, dan layanan yang dijual ke desa</p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddProd((v) => !v)}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            {showAddProd ? 'Tutup Form' : '+ Tambah Produk'}
          </button>
        </div>

        {showAddProd && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const safeImageUrl = getSafeImageDataOrHttpUrl(newProd.gambar_url);
              if (newProd.gambar_url.trim() && !safeImageUrl) {
                setProdImageError('URL gambar produk harus diawali http://, https://, atau hasil unggah foto yang valid.');
                return;
              }
              const chosenCategory = kategoriList.find((k) => k.id === newProd.kategori_id);
              const isServiceCat =
                newProd.kategori_id === 3 ||
                Boolean(chosenCategory?.nama_kategori.toLowerCase().includes('layanan'));
              const isAtkCat =
                newProd.kategori_id === 2 ||
                Boolean(chosenCategory?.nama_kategori.toLowerCase().includes('atk'));
              addProduk({
                kode_produk: newProd.kode_produk.trim(),
                nama_produk: newProd.nama_produk.trim(),
                kategori_id: newProd.kategori_id,
                vendor_id: isServiceCat ? null : newProd.vendor_id,
                jenis: isServiceCat ? 'layanan' : isAtkCat ? 'atk' : 'barang_it',
                harga_satuan: newProd.harga_satuan,
                harga_grosir: newProd.harga_grosir > 0 ? newProd.harga_grosir : Math.round(newProd.harga_satuan * 0.95),
                satuan: newProd.satuan.trim() || 'unit',
                stok_minimal: newProd.stok_minimal,
                stok_tersedia: isServiceCat ? 999 : newProd.stok_tersedia,
                status: 'aktif',
                ...(safeImageUrl ? { gambar_url: safeImageUrl } : {}),
              });
              setShowAddProd(false);
              setProdImageError(null);
              setNewProd({
                kode_produk: '',
                nama_produk: '',
                kategori_id: kategoriList[0]?.id ?? 1,
                vendor_id: vendorList[0]?.id ?? 1,
                harga_satuan: 0,
                harga_grosir: 0,
                satuan: 'unit',
                stok_minimal: 2,
                stok_tersedia: 10,
                gambar_url: '',
              });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Produk Baru</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kode Produk</label>
                <input
                  type="text"
                  required
                  placeholder="PRD-009"
                  value={newProd.kode_produk}
                  onChange={(e) => setNewProd({ ...newProd, kode_produk: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Produk</label>
                <input
                  type="text"
                  required
                  placeholder="Nama perangkat atau barang"
                  value={newProd.nama_produk}
                  onChange={(e) => setNewProd({ ...newProd, nama_produk: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kategori</label>
                <select
                  value={newProd.kategori_id}
                  onChange={(e) => setNewProd({ ...newProd, kategori_id: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {kategoriList.map((k) => (
                    <option key={k.id} value={k.id}>{k.nama_kategori}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Vendor Supplier</label>
                <select
                  value={newProd.vendor_id}
                  onChange={(e) => setNewProd({ ...newProd, vendor_id: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {vendorList.map((v) => (
                    <option key={v.id} value={v.id}>{v.nama_vendor}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Harga Jual (Rp)</label>
                <input
                  type="number"
                  required
                  min={0}
                  placeholder="0"
                  value={newProd.harga_satuan || ''}
                  onChange={(e) => setNewProd({ ...newProd, harga_satuan: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Harga Grosir / Beli (Rp)</label>
                <input
                  type="number"
                  min={0}
                  placeholder="Otomatis 95% jika 0"
                  value={newProd.harga_grosir || ''}
                  onChange={(e) => setNewProd({ ...newProd, harga_grosir: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Satuan</label>
                <input
                  type="text"
                  required
                  placeholder="unit / rim / paket"
                  value={newProd.satuan}
                  onChange={(e) => setNewProd({ ...newProd, satuan: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Stok Awal</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={newProd.stok_tersedia}
                  onChange={(e) => setNewProd({ ...newProd, stok_tersedia: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Batas Stok Minimal</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={newProd.stok_minimal}
                  onChange={(e) => setNewProd({ ...newProd, stok_minimal: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Gambar Produk Katalog (Opsional)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Unggah foto produk (JPG/PNG/WebP) atau masukkan URL gambar agar tampil di katalog pembeli.
                    </div>
                  </div>
                  {newProd.gambar_url && (
                    <button
                      type="button"
                      onClick={() => setNewProd({ ...newProd, gambar_url: '' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus Gambar
                    </button>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden flex items-center justify-center shrink-0">
                    {newProd.gambar_url ? (
                      <img
                        src={newProd.gambar_url}
                        alt={newProd.nama_produk || 'Pratinjau produk'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-7 h-7 text-slate-300 dark:text-slate-600" />
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Pilih Foto Produk (JPG/PNG)</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleProductImageUpload(file, (url) =>
                            setNewProd((prev) => ({ ...prev, gambar_url: url }))
                          );
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="url"
                      placeholder="Atau tempel URL gambar (https://...)"
                      value={newProd.gambar_url.startsWith('data:') ? '' : newProd.gambar_url}
                      onChange={(e) => {
                        setProdImageError(null);
                        setNewProd({ ...newProd, gambar_url: e.target.value });
                      }}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>
                {prodImageError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{prodImageError}</p>
                )}
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                Simpan Produk
              </button>
            </div>
          </form>
        )}

        {editingProd && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const rawImg = editingProd.gambar_url?.trim() ?? '';
              const safeImageUrl = rawImg ? getSafeImageDataOrHttpUrl(rawImg) : undefined;
              if (rawImg && !safeImageUrl) {
                setProdImageError('URL gambar produk harus diawali http://, https://, atau hasil unggah foto yang valid.');
                return;
              }
              updateProduk(editingProd.id, {
                nama_produk: editingProd.nama_produk,
                harga_satuan: editingProd.harga_satuan,
                harga_grosir: editingProd.harga_grosir,
                stok_minimal: editingProd.stok_minimal,
                stok_tersedia: editingProd.stok_tersedia,
                gambar_url: safeImageUrl ?? undefined,
              });
              setEditingProd(null);
              setProdImageError(null);
            }}
            className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Edit Produk · {editingProd.kode_produk}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingProd(null);
                  setProdImageError(null);
                }}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                Batal
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Produk</label>
                <input
                  type="text"
                  required
                  value={editingProd.nama_produk}
                  onChange={(e) => setEditingProd({ ...editingProd, nama_produk: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Harga Jual (Rp)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={editingProd.harga_satuan}
                  onChange={(e) => setEditingProd({ ...editingProd, harga_satuan: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Stok Tersedia</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={editingProd.stok_tersedia}
                  onChange={(e) => setEditingProd({ ...editingProd, stok_tersedia: Number(e.target.value) || 0 })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">Gambar Produk Katalog</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Unggah foto baru atau tempel URL gambar untuk ditampilkan di Katalog Produk &amp; Portal Pembeli.
                    </div>
                  </div>
                  {editingProd.gambar_url && (
                    <button
                      type="button"
                      onClick={() => setEditingProd({ ...editingProd, gambar_url: '' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus Gambar
                    </button>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <div className="w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden flex items-center justify-center shrink-0">
                    {editingProd.gambar_url ? (
                      <img
                        src={editingProd.gambar_url}
                        alt={editingProd.nama_produk}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImageIcon className="w-7 h-7 text-slate-300 dark:text-slate-600" />
                    )}
                  </div>
                  <div className="flex-1 space-y-2">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      <span>Unggah / Ganti Foto</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          void handleProductImageUpload(file, (url) =>
                            setEditingProd((prev) => (prev ? { ...prev, gambar_url: url } : prev))
                          );
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="url"
                      placeholder="Atau tempel URL gambar (https://...)"
                      value={editingProd.gambar_url && !editingProd.gambar_url.startsWith('data:') ? editingProd.gambar_url : ''}
                      onChange={(e) => {
                        setProdImageError(null);
                        setEditingProd({ ...editingProd, gambar_url: e.target.value });
                      }}
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                  </div>
                </div>
                {prodImageError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{prodImageError}</p>
                )}
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                Simpan Perubahan
              </button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={prodSearch}
              onChange={(e) => setProdSearch(e.target.value)}
              placeholder="Cari kode atau nama produk..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={prodKat}
              onChange={(e) => setProdKat(Number(e.target.value))}
              className="px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            >
              <option value={0}>Semua Kategori</option>
              {kategoriList.map((k) => (
                <option key={k.id} value={k.id}>{k.nama_kategori}</option>
              ))}
            </select>
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'semua', label: 'Semua' },
                  { id: 'aktif', label: 'Aktif' },
                  { id: 'menipis', label: 'Stok Menipis' },
                  { id: 'nonaktif', label: 'Nonaktif' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setProdStatusFilter(st.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    prodStatusFilter === st.id ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl py-12 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
            Tidak ada produk yang sesuai filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((p) => {
              const low = p.jenis !== 'layanan' && p.stok_tersedia <= p.stok_minimal;
              const isInactive = p.status === 'nonaktif';
              const statusLabel = isInactive ? 'Nonaktif' : low ? 'Stok Menipis' : 'Aktif';
              const statusClass = isInactive
                ? 'text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                : low
                  ? 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800'
                  : 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800';
              const stockLabel =
                p.jenis === 'layanan'
                  ? 'Layanan'
                  : `${p.stok_tersedia} ${p.satuan}`;

              return (
                <div
                  key={p.id}
                  className={`border rounded-xl p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                    isInactive
                      ? 'bg-slate-50/80 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-85'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-blue-300 dark:hover:border-blue-700'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-16 h-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
                        {p.gambar_url ? (
                          <img
                            src={p.gambar_url}
                            alt={p.nama_produk}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Package className="w-6 h-6 text-slate-400 dark:text-slate-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                            {p.kode_produk}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${statusClass}`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 leading-snug line-clamp-2">
                          {p.nama_produk}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {getKatName(p.kategori_id)}
                        </p>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-baseline justify-between gap-2">
                      <div className="text-base font-bold text-blue-600 dark:text-blue-400 font-mono-tabular">
                        {formatRupiah(p.harga_satuan)}
                      </div>
                      <div
                        className={`text-xs font-mono-tabular font-semibold ${
                          low && !isInactive ? 'text-rose-700 dark:text-rose-400' : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {stockLabel}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProd(p);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-950/80 transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleProdukStatus(p.id)}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                        p.status === 'aktif'
                          ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                          : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/80'
                      }`}
                    >
                      {p.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'kategori') {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Kategori Produk</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Kelompokkan produk dan layanan desa berdasarkan kategori</p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newKatName.trim()) return;
            addKategori({ nama_kategori: newKatName.trim(), deskripsi: newKatDesc.trim(), status: 'aktif' });
            setNewKatName('');
            setNewKatDesc('');
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Kategori</label>
            <input type="text" required value={newKatName} onChange={(e) => setNewKatName(e.target.value)} placeholder="Contoh: Perangkat Jaringan" className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Deskripsi</label>
            <input type="text" value={newKatDesc} onChange={(e) => setNewKatDesc(e.target.value)} placeholder="Keterangan singkat..." className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">
            + Tambah Kategori
          </button>
        </form>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Nama Kategori</th>
                  <th className="py-3 px-4">Deskripsi</th>
                  <th className="py-3 px-4 text-right">Jumlah Produk</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {kategoriList.map((k) => (
                  <tr key={k.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{k.nama_kategori}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{k.deskripsi || '-'}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {produkList.filter((p) => p.kategori_id === k.id).length} item
                    </td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      <span className={k.status === 'aktif' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
                        {k.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleKategoriStatus(k.id)}
                        className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        {k.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'stock-opname') {
    const selectedProd = physicalProducts.find((p) => p.id === opProdId) ?? physicalProducts[0];
    const diffPreview = selectedProd ? opFisik - selectedProd.stok_tersedia : 0;

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Stock Opname</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Penyesuaian stok fisik gudang dengan catatan sistem</p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedProd) return;
            recordStockOpname(selectedProd.id, opFisik, opCatatan.trim() || 'Penyesuaian stock opname');
            setOpCatatan('');
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Produk</label>
              <select
                value={selectedProd?.id ?? opProdId}
                onChange={(e) => {
                  const pid = Number(e.target.value);
                  setOpProdId(pid);
                  const found = physicalProducts.find((p) => p.id === pid);
                  if (found) setOpFisik(found.stok_tersedia);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {physicalProducts.map((p) => (
                  <option key={p.id} value={p.id}>{p.nama_produk} (Sistem: {p.stok_tersedia})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Stok Fisik Aktual</label>
              <input
                type="number"
                min={0}
                value={opFisik}
                onChange={(e) => setOpFisik(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Catatan</label>
              <input
                type="text"
                value={opCatatan}
                onChange={(e) => setOpCatatan(e.target.value)}
                placeholder="Alasan selisih..."
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">
              Simpan Opname
            </button>
          </div>
          {selectedProd && (
            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-3 pt-1">
              <span>Stok Sistem Saat Ini: <strong className="font-mono-tabular text-slate-800 dark:text-slate-200">{selectedProd.stok_tersedia} {selectedProd.satuan}</strong></span>
              <span>·</span>
              <span>
                Estimasi Selisih:{' '}
                <strong className={`font-mono-tabular ${diffPreview < 0 ? 'text-rose-700 dark:text-rose-400' : diffPreview > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}`}>
                  {diffPreview > 0 ? `+${diffPreview}` : diffPreview} {selectedProd.satuan}
                </strong>
              </span>
            </div>
          )}
        </form>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Riwayat Stock Opname</h2>
          </div>
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-4 whitespace-nowrap">Produk</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Sistem</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Fisik</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Selisih</th>
                  <th className="py-3 px-4">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {opnameLogs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">{l.tanggal}</td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {produkList.find((p) => p.id === l.produk_id)?.nama_produk ?? '-'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 dark:text-slate-200">{l.stok_sistem}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-800 dark:text-slate-200">{l.stok_fisik}</td>
                    <td className={`py-3 px-4 text-right font-mono-tabular font-semibold ${l.selisih < 0 ? 'text-rose-700 dark:text-rose-400' : l.selisih > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                      {l.selisih > 0 ? `+${l.selisih}` : l.selisih}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{l.catatan}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'vendor') {
    const selectableVendors = activeVendors.length > 0 ? activeVendors : vendorList;
    const selectedOrderVendor =
      vendorList.find((v) => v.id === orderVendorId) ?? selectableVendors[0] ?? null;

    const vendorProducts = physicalProducts.filter(
      (p) => p.vendor_id === (selectedOrderVendor?.id ?? orderVendorId) && p.status === 'aktif'
    );
    const otherProducts = physicalProducts.filter(
      (p) => p.vendor_id !== (selectedOrderVendor?.id ?? orderVendorId) && p.status === 'aktif'
    );

    const openOrderForVendor = (vendorId?: number) => {
      const targetId = vendorId ?? selectableVendors[0]?.id ?? 1;
      setOrderVendorId(targetId);
      const preferredProd =
        physicalProducts.find((p) => p.vendor_id === targetId && p.status === 'aktif') ??
        physicalProducts.find((p) => p.status === 'aktif') ??
        physicalProducts[0];
      if (preferredProd) {
        setOrderItemMode('katalog');
        setOrderProdukId(preferredProd.id);
        setOrderUnitPrice(preferredProd.harga_grosir);
      } else {
        setOrderItemMode('custom');
        setOrderUnitPrice(0);
      }
      setOrderQty(5);
      setOrderCustomName('');
      setOrderDraftItems([]);
      setOrderPayStatus('lunas');
      setOrderBankId(activeBanks[0]?.id ?? bankList[0]?.id ?? 1);
      setVendorOrderError(null);
      setShowAddVendor(false);
      setShowVendorOrder(true);
    };

    const handleAddOrderDraftItem = () => {
      setVendorOrderError(null);
      if (orderQty <= 0) {
        setVendorOrderError('Jumlah barang minimal 1.');
        return;
      }
      if (orderItemMode === 'custom') {
        const customTitle = orderCustomName.trim();
        if (!customTitle) {
          setVendorOrderError('Masukkan nama barang custom yang ingin dipesan.');
          return;
        }
        setOrderDraftItems((prev) => [
          ...prev,
          {
            produk_id: -(Date.now() + prev.length + 1),
            nama_produk: customTitle,
            qty: orderQty,
            harga: Math.max(0, orderUnitPrice),
          },
        ]);
        setOrderCustomName('');
        return;
      }

      const prod = physicalProducts.find((p) => p.id === orderProdukId);
      if (!prod) {
        setVendorOrderError('Pilih produk yang valid terlebih dahulu.');
        return;
      }
      setOrderDraftItems((prev) => {
        const existing = prev.find((i) => i.produk_id === prod.id);
        if (existing) {
          return prev.map((i) =>
            i.produk_id === prod.id
              ? { ...i, qty: i.qty + orderQty, harga: Math.max(0, orderUnitPrice) }
              : i
          );
        }
        return [
          ...prev,
          {
            produk_id: prod.id,
            nama_produk: prod.nama_produk,
            qty: orderQty,
            harga: Math.max(0, orderUnitPrice),
          },
        ];
      });
    };

    const handleSubmitVendorOrder = (e: React.FormEvent) => {
      e.preventDefault();
      setVendorOrderError(null);
      if (!selectedOrderVendor) {
        setVendorOrderError('Pilih vendor tujuan terlebih dahulu.');
        return;
      }

      let finalItems = orderDraftItems;
      if (finalItems.length === 0) {
        if (orderItemMode === 'custom') {
          if (!orderCustomName.trim()) {
            setVendorOrderError('Tambahkan minimal 1 barang ke daftar pesanan.');
            return;
          }
          finalItems = [
            {
              produk_id: -Date.now(),
              nama_produk: orderCustomName.trim(),
              qty: Math.max(1, orderQty),
              harga: Math.max(0, orderUnitPrice),
            },
          ];
        } else {
          const prod = physicalProducts.find((p) => p.id === orderProdukId);
          if (!prod) {
            setVendorOrderError('Tambahkan minimal 1 barang ke daftar pesanan.');
            return;
          }
          finalItems = [
            {
              produk_id: prod.id,
              nama_produk: prod.nama_produk,
              qty: Math.max(1, orderQty),
              harga: Math.max(0, orderUnitPrice),
            },
          ];
        }
      }

      const validBankId =
        activeBanks.find((b) => b.id === orderBankId)?.id ??
        activeBanks[0]?.id ??
        bankList[0]?.id;

      const actorName = currentProfile?.namaLengkap ?? 'Admin';
      const createdPo = createPurchase({
        vendor_id: selectedOrderVendor.id,
        status_pembayaran: orderPayStatus,
        catatan:
          orderNote.trim() ||
          `Pesanan ke ${selectedOrderVendor.nama_vendor} oleh ${actorName}`,
        bank_id: orderPayStatus === 'lunas' ? validBankId : undefined,
        items: finalItems,
      });

      setVendorOrderNotice(
        `Pesanan ${createdPo.nomor_po} ke ${selectedOrderVendor.nama_vendor} sebesar ${formatRupiah(
          createdPo.total_amount
        )} berhasil dibuat (${
          orderPayStatus === 'lunas'
            ? `Lunas — Saldo Saat Ini otomatis berkurang ${formatRupiah(createdPo.total_amount)}`
            : 'Belum Lunas (Tempo/Hutang) — saldo akan berkurang saat pelunasan'
        }).`
      );
      setShowVendorOrder(false);
      setOrderDraftItems([]);
      setOrderNote('');
      setOrderCustomName('');
      setOrderQty(5);
      setOrderPayStatus('lunas');
    };

    const orderDraftTotal = orderDraftItems.reduce((s, it) => s + it.qty * it.harga, 0);
    const previewOrderTotal =
      orderDraftItems.length > 0
        ? orderDraftTotal
        : Math.max(1, orderQty) * Math.max(0, orderUnitPrice);
    const {
      totalPemasukan: totalMasuk,
      totalPengeluaran: totalKeluar,
      totalSaldoBank: saldoSaatIni,
    } = calculateSaldoBankSummary(bankList, mutasiList);
    const saldoSetelahBeli =
      orderPayStatus === 'lunas' ? saldoSaatIni - previewOrderTotal : saldoSaatIni;

    const totalPoLunas = pembelianList
      .filter((p) => p.status_pembayaran === 'lunas')
      .reduce((s, p) => s + p.total_amount, 0);
    const totalPoBelumLunas = pembelianList
      .filter((p) => p.status_pembayaran === 'belum_lunas')
      .reduce((s, p) => s + p.total_amount, 0);
    const poMenungguTerima = pembelianList.filter((p) => p.status_penerimaan !== 'diterima').length;
    const canGoPembelian = canAccessRoute('pembelian');
    const canGoPenerimaan = canAccessRoute('penerimaan');
    const validOrderBankId =
      activeBanks.find((b) => b.id === orderBankId)?.id ??
      activeBanks[0]?.id ??
      bankList[0]?.id ??
      1;

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Manajemen Vendor &amp; Pemesanan Barang</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Kelola supplier dan pesan pengadaan barang langsung ke vendor oleh Admin maupun Pengelola Website
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (showVendorOrder) {
                  setShowVendorOrder(false);
                } else {
                  openOrderForVendor(orderVendorId);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4" />
              {showVendorOrder ? 'Tutup Form Pesanan' : '+ Pesan Barang ke Vendor'}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAddVendor((v) => !v);
                setShowVendorOrder(false);
              }}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
            >
              {showAddVendor ? 'Tutup Form' : '+ Tambah Vendor'}
            </button>
          </div>
        </div>

        {/* Ringkasan Saldo & Pengadaan Vendor */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Saldo Saat Ini</div>
            <div
              className={`text-xl font-bold mt-1 font-mono-tabular ${
                saldoSaatIni < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {formatRupiah(saldoSaatIni)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
              Masuk {formatRupiah(totalMasuk)} · Keluar {formatRupiah(totalKeluar)}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Pengeluaran Beli Vendor</div>
            <div className="text-xl font-bold text-rose-700 dark:text-rose-400 mt-1 font-mono-tabular">
              {totalPoLunas > 0 ? `-${formatRupiah(totalPoLunas)}` : formatRupiah(0)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
              {totalPoBelumLunas > 0
                ? `Belum lunas: ${formatRupiah(totalPoBelumLunas)}`
                : 'Otomatis mengurangi Saldo Saat Ini'}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Pesanan ke Vendor</div>
            <div className="text-xl font-bold text-blue-700 dark:text-blue-400 mt-1 tabular-nums">
              {pembelianList.length} PO
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {activeVendors.length} supplier aktif
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Menunggu Pengiriman Vendor</div>
            <div className="text-xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
              {poMenungguTerima} PO
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              Lanjutkan ke Penerimaan Barang
            </div>
          </div>
        </div>

        {vendorOrderNotice && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-xl px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span>{vendorOrderNotice}</span>
            </div>
            <div className="flex items-center gap-2">
              {canGoPenerimaan && (
                <button
                  type="button"
                  onClick={() => onNavigate('penerimaan')}
                  className="px-3 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                >
                  Buka Penerimaan Barang
                </button>
              )}
              <button
                type="button"
                onClick={() => setVendorOrderNotice(null)}
                className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-200"
                aria-label="Tutup notifikasi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Form Pesan Barang ke Vendor */}
        {showVendorOrder && (
          <form
            onSubmit={handleSubmitVendorOrder}
            className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 rounded-xl p-5 space-y-4 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Form Pemesanan Barang ke Vendor (Purchase Order)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Pemesan: <strong className="text-slate-700 dark:text-slate-300">{currentProfile?.namaLengkap ?? 'Admin'}</strong> ({currentProfile?.role ?? 'admin'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowVendorOrder(false)}
                className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {vendorOrderError && (
              <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 rounded-lg px-3 py-2 text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {vendorOrderError}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Vendor Tujuan</label>
                <select
                  value={orderVendorId}
                  onChange={(e) => {
                    const nextV = Number(e.target.value);
                    setOrderVendorId(nextV);
                    const firstVendorProd = physicalProducts.find(
                      (p) => p.vendor_id === nextV && p.status === 'aktif'
                    );
                    if (firstVendorProd) {
                      setOrderProdukId(firstVendorProd.id);
                      setOrderUnitPrice(firstVendorProd.harga_grosir);
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {selectableVendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.kode_vendor} · {v.nama_vendor} ({v.kota})
                    </option>
                  ))}
                </select>
                {selectedOrderVendor && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    PIC: <strong>{selectedOrderVendor.nama_kontak}</strong> · Telp {selectedOrderVendor.no_hp}
                    {selectedOrderVendor.email ? ` · ${selectedOrderVendor.email}` : ''}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Metode Pembayaran PO</label>
                  <select
                    value={orderPayStatus}
                    onChange={(e) => setOrderPayStatus(e.target.value as 'belum_lunas' | 'lunas')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="lunas">Bayar Lunas Sekarang (Potong Saldo)</option>
                    <option value="belum_lunas">Belum Lunas (Tempo / Tagihan Vendor)</option>
                  </select>
                </div>
                {orderPayStatus === 'lunas' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Rekening Sumber Dana</label>
                    <select
                      value={validOrderBankId}
                      onChange={(e) => setOrderBankId(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.nama_bank} ({b.jenis})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Mode Pilih Barang</label>
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setOrderItemMode('katalog')}
                        className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          orderItemMode === 'katalog'
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        Katalog Produk
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderItemMode('custom')}
                        className={`px-2 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                          orderItemMode === 'custom'
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        Barang Custom
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {orderPayStatus === 'lunas' && (
              <div className="flex items-center justify-between flex-wrap gap-3 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-lg px-3.5 py-2.5 text-xs">
                <div className="text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1.5 font-medium text-rose-800 dark:text-rose-300">
                    <Wallet className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400" />
                    Pembelian vendor memotong Saldo Saat Ini:
                  </span>
                  <span className="font-mono-tabular">
                    Saldo: <strong>{formatRupiah(saldoSaatIni)}</strong>
                  </span>
                  <span className="font-mono-tabular text-rose-700 dark:text-rose-400 font-semibold">
                    − {formatRupiah(previewOrderTotal)}
                  </span>
                  <span className="font-mono-tabular">
                    → Sisa:{' '}
                    <strong className={saldoSetelahBeli < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                      {formatRupiah(saldoSetelahBeli)}
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOrderItemMode('katalog')}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      orderItemMode === 'katalog' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Katalog Produk
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderItemMode('custom')}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      orderItemMode === 'custom' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Barang Custom
                  </button>
                </div>
              </div>
            )}

            {/* Baris Input Barang */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5">
              <div className="sm:col-span-5">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {orderItemMode === 'katalog' ? 'Pilih Produk Gudang / Vendor' : 'Nama Barang Custom'}
                </label>
                {orderItemMode === 'katalog' ? (
                  <select
                    value={orderProdukId}
                    onChange={(e) => {
                      const nextId = Number(e.target.value);
                      setOrderProdukId(nextId);
                      const prod = physicalProducts.find((p) => p.id === nextId);
                      if (prod) setOrderUnitPrice(prod.harga_grosir);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {vendorProducts.length > 0 && (
                      <optgroup label={`Produk dari ${selectedOrderVendor?.nama_vendor ?? 'Vendor Ini'}`}>
                        {vendorProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nama_produk} (Stok: {p.stok_tersedia} {p.satuan})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {otherProducts.length > 0 && (
                      <optgroup label="Produk Lainnya">
                        {otherProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.nama_produk} (Stok: {p.stok_tersedia} {p.satuan})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={orderCustomName}
                    onChange={(e) => setOrderCustomName(e.target.value)}
                    placeholder="Contoh: Kabel Fiber Optik 500m / Rack Server"
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Jumlah (Qty)</label>
                <input
                  type="number"
                  min={1}
                  value={orderQty}
                  onChange={(e) => setOrderQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Harga Beli Satuan (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={orderUnitPrice}
                  onChange={(e) => setOrderUnitPrice(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={handleAddOrderDraftItem}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Item
                </button>
              </div>
            </div>

            {orderDraftItems.length > 0 && (
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                <div className="bg-slate-50 dark:bg-slate-800/70 px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <span>Daftar Barang yang Dipesan ({orderDraftItems.length} item)</span>
                  <span className="font-mono-tabular text-slate-900 dark:text-slate-100">
                    Total Estimasi PO: {formatRupiah(orderDraftTotal)}
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {orderDraftItems.map((it) => (
                    <div
                      key={it.produk_id}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs bg-white dark:bg-slate-900"
                    >
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {it.nama_produk}
                        <span className="text-slate-500 dark:text-slate-400 font-normal ml-2 font-mono-tabular">
                          @ {formatRupiah(it.harga)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-md">
                          <button
                            type="button"
                            onClick={() =>
                              setOrderDraftItems((prev) =>
                                prev.map((x) =>
                                  x.produk_id === it.produk_id
                                    ? { ...x, qty: Math.max(1, x.qty - 1) }
                                    : x
                                )
                              )
                            }
                            className="px-2 py-0.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            -
                          </button>
                          <span className="px-2.5 font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">{it.qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setOrderDraftItems((prev) =>
                                prev.map((x) =>
                                  x.produk_id === it.produk_id ? { ...x, qty: x.qty + 1 } : x
                                )
                              )
                            }
                            className="px-2 py-0.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            +
                          </button>
                        </div>
                        <span className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 w-24 text-right">
                          {formatRupiah(it.qty * it.harga)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setOrderDraftItems((prev) =>
                              prev.filter((x) => x.produk_id !== it.produk_id)
                            )
                          }
                          className="text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300"
                          aria-label="Hapus item pesanan"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Catatan Pesanan untuk Vendor (Opsional)
                </label>
                <input
                  type="text"
                  value={orderNote}
                  onChange={(e) => setOrderNote(e.target.value)}
                  placeholder="Contoh: Kirim ke Gudang SIMAD sebelum hari Jumat, sertakan faktur"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap"
              >
                <Check className="w-4 h-4" />
                Kirim Pesanan Barang (Buat PO)
              </button>
            </div>
          </form>
        )}

        {showAddVendor && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addVendor({ ...newVendor, status: 'aktif' });
              setShowAddVendor(false);
              setNewVendor({ kode_vendor: '', nama_vendor: '', kota: '', nama_kontak: '', no_hp: '', email: '' });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Vendor Baru</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kode Vendor</label>
                <input type="text" required placeholder="VND-004" value={newVendor.kode_vendor} onChange={(e) => setNewVendor({ ...newVendor, kode_vendor: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Vendor</label>
                <input type="text" required placeholder="PT / CV Supplier" value={newVendor.nama_vendor} onChange={(e) => setNewVendor({ ...newVendor, nama_vendor: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kota</label>
                <input type="text" required placeholder="Semarang / Purwokerto" value={newVendor.kota} onChange={(e) => setNewVendor({ ...newVendor, kota: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Kontak (PIC)</label>
                <input type="text" required placeholder="Nama PIC" value={newVendor.nama_kontak} onChange={(e) => setNewVendor({ ...newVendor, nama_kontak: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">No. HP / Telepon</label>
                <input type="text" required placeholder="0812..." value={newVendor.no_hp} onChange={(e) => setNewVendor({ ...newVendor, no_hp: e.target.value })} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Email</label>
                <input type="email" placeholder="sales@vendor.co.id" value={newVendor.email} onChange={(e) => setNewVendor({ ...newVendor, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Simpan Vendor</button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Daftar Vendor / Supplier</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">Klik &ldquo;Pesan Barang&rdquo; untuk langsung membuat pesanan ke vendor</span>
          </div>
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Kode</th>
                  <th className="py-3 px-4 whitespace-nowrap">Nama Vendor</th>
                  <th className="py-3 px-4 whitespace-nowrap">Kota</th>
                  <th className="py-3 px-4 whitespace-nowrap">PIC</th>
                  <th className="py-3 px-4 whitespace-nowrap">Kontak</th>
                  <th className="py-3 px-4 whitespace-nowrap text-center">Produk</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {vendorList.map((v) => {
                  const linkedCount = physicalProducts.filter((p) => p.vendor_id === v.id).length;
                  return (
                    <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{v.kode_vendor}</td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{v.nama_vendor}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{v.kota}</td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">{v.nama_kontak}</td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {v.no_hp}{v.email ? ` · ${v.email}` : ''}
                      </td>
                      <td className="py-3 px-4 text-center text-xs font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {linkedCount} item
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span className={v.status === 'aktif' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
                          {v.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={v.status !== 'aktif'}
                            onClick={() => openOrderForVendor(v.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 disabled:cursor-not-allowed"
                          >
                            <ShoppingCart className="w-3 h-3" />
                            Pesan Barang
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleVendorStatus(v.id)}
                            className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                          >
                            {v.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Riwayat Pesanan ke Vendor (Purchase Order) */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Riwayat Pesanan Barang ke Vendor</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Daftar Purchase Order (PO) yang diajukan ke vendor beserta status pembayaran &amp; penerimaannya
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canGoPembelian && (
                <button
                  type="button"
                  onClick={() => onNavigate('pembelian')}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Menu Pembelian PO
                </button>
              )}
              {canGoPenerimaan && (
                <button
                  type="button"
                  onClick={() => onNavigate('penerimaan')}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Menu Penerimaan Barang
                </button>
              )}
            </div>
          </div>
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Nomor PO</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-4 whitespace-nowrap">Vendor</th>
                  <th className="py-3 px-4 whitespace-nowrap">Barang Dipesan</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Total</th>
                  <th className="py-3 px-4 whitespace-nowrap">Pembayaran</th>
                  <th className="py-3 px-4 whitespace-nowrap">Penerimaan</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {pembelianList.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-400 dark:text-slate-500">
                      Belum ada pesanan barang ke vendor. Klik &ldquo;Pesan Barang&rdquo; pada salah satu vendor di atas untuk memulai pemesanan.
                    </td>
                  </tr>
                ) : (
                  pembelianList.map((po) => {
                    const vendorName =
                      vendorList.find((v) => v.id === po.vendor_id)?.nama_vendor ?? '-';
                    return (
                      <tr key={po.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {po.nomor_po}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {po.tanggal_po}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {vendorName}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                          <div>{po.items.map((i) => `${i.nama_produk} (${i.qty})`).join(', ')}</div>
                          {po.catatan && (
                            <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{po.catatan}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {formatRupiah(po.total_amount)}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              po.status_pembayaran === 'lunas'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {po.status_pembayaran === 'lunas' ? 'Lunas' : 'Belum Lunas'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                          <span
                            className={
                              po.status_penerimaan === 'diterima'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : po.status_penerimaan === 'sebagian'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-blue-700 dark:text-blue-400'
                            }
                          >
                            {po.status_penerimaan === 'diterima'
                              ? 'Sudah Diterima'
                              : po.status_penerimaan === 'sebagian'
                                ? 'Diterima Sebagian'
                                : 'Menunggu Pengiriman'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {po.status_pembayaran === 'belum_lunas' &&
                              (payingVendorPoId === po.id ? (
                                <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                  <select
                                    value={
                                      (activeBanks.length > 0 ? activeBanks : bankList).find(
                                        (b) => b.id === payVendorPoBankId
                                      )?.id ?? validOrderBankId
                                    }
                                    onChange={(e) => setPayVendorPoBankId(Number(e.target.value))}
                                    className="px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 max-w-[180px]"
                                    aria-label={`Pilih rekening pelunasan ${po.nomor_po}`}
                                  >
                                    {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                                      <option key={b.id} value={b.id}>
                                        {b.nama_bank} ({b.nomor_rekening})
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const pool = activeBanks.length > 0 ? activeBanks : bankList;
                                      const chosenBank =
                                        pool.find((b) => b.id === payVendorPoBankId) ??
                                        pool.find((b) => b.id === validOrderBankId) ??
                                        pool[0];
                                      const chosenBankId = chosenBank?.id ?? validOrderBankId;
                                      markPurchasePaid(po.id, chosenBankId);
                                      setVendorOrderNotice(
                                        `Pelunasan ${po.nomor_po} via ${chosenBank?.nama_bank ?? 'Rekening SIMAD'} dicatat — Saldo Saat Ini otomatis berkurang ${formatRupiah(po.total_amount)}.`
                                      );
                                      setPayingVendorPoId(null);
                                    }}
                                    className="px-2.5 py-1 text-xs font-semibold bg-emerald-600 text-white rounded-md hover:bg-emerald-700"
                                  >
                                    Konfirmasi
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPayingVendorPoId(null)}
                                    className="px-2 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPayVendorPoBankId(validOrderBankId);
                                    setPayingVendorPoId(po.id);
                                  }}
                                  className="px-2.5 py-1 text-xs font-semibold bg-blue-600 text-white rounded-md hover:bg-blue-700"
                                >
                                  Bayar Lunas
                                </button>
                              ))}
                            {canGoPenerimaan && po.status_penerimaan !== 'diterima' && (
                              <button
                                type="button"
                                onClick={() => onNavigate('penerimaan')}
                                className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                              >
                                Terima Barang
                              </button>
                            )}
                            {po.status_pembayaran === 'lunas' &&
                              (!canGoPenerimaan || po.status_penerimaan === 'diterima') && (
                                <span className="text-xs text-slate-400 dark:text-slate-500">Selesai</span>
                              )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'layanan') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Layanan Desa</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Paket instalasi website SID, maintenance bulanan, dan pelatihan</p>
          </div>
          <button type="button" onClick={() => setShowAddLayanan((v) => !v)} className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0">
            {showAddLayanan ? 'Tutup Form' : '+ Tambah Layanan'}
          </button>
        </div>

        {showAddLayanan && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addLayanan({ ...newLayanan, status: 'aktif' });
              setShowAddLayanan(false);
              setNewLayanan({ kode_layanan: '', nama_layanan: '', kategori: 'Website Desa', harga: 2500000, durasi: '1 Tahun', deskripsi: '' });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Layanan Desa</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kode Layanan</label>
                <input type="text" required placeholder="LYN-005" value={newLayanan.kode_layanan} onChange={(e) => setNewLayanan({ ...newLayanan, kode_layanan: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Layanan</label>
                <input type="text" required placeholder="Nama paket layanan" value={newLayanan.nama_layanan} onChange={(e) => setNewLayanan({ ...newLayanan, nama_layanan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kategori</label>
                <select value={newLayanan.kategori} onChange={(e) => setNewLayanan({ ...newLayanan, kategori: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                  <option value="Website Desa">Website Desa</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Pelatihan">Pelatihan</option>
                  <option value="Infrastruktur IT">Infrastruktur IT</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Tarif Paket (Rp)</label>
                <input type="number" required min={0} value={newLayanan.harga} onChange={(e) => setNewLayanan({ ...newLayanan, harga: Number(e.target.value) || 0 })} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Durasi</label>
                <input type="text" required placeholder="1 Tahun / Per Kunjungan" value={newLayanan.durasi} onChange={(e) => setNewLayanan({ ...newLayanan, durasi: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Deskripsi Singkat</label>
                <input type="text" placeholder="Cakupan layanan..." value={newLayanan.deskripsi} onChange={(e) => setNewLayanan({ ...newLayanan, deskripsi: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Simpan Layanan</button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {layananList.map((l) => (
            <div key={l.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono">{l.kode_layanan} · {l.kategori}</span>
                  <span>{l.durasi}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">{l.nama_layanan}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{l.deskripsi || 'Layanan implementasi dan pendampingan desa.'}</p>
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-base font-bold text-blue-600 dark:text-blue-400 font-mono-tabular">{formatRupiah(l.harga)}</span>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-medium ${l.status === 'aktif' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`}>
                    {l.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleLayananStatus(l.id)}
                    className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    {l.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (mode === 'desa') {
    const editingDesa = desaList.find((d) => d.id === editingDesaId) ?? null;

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Manajemen Data Desa</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Kelola data desa, limit kredit, kontak kepala desa, dan titik koordinat peta</p>
          </div>
          <button type="button" onClick={() => setShowAddDesa((v) => !v)} className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0">
            {showAddDesa ? 'Tutup Form' : '+ Tambah Desa'}
          </button>
        </div>

        {coordsNotice && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 flex items-center justify-between text-sm text-emerald-800 dark:text-emerald-200">
            <span className="inline-flex items-center gap-2 font-medium">
              <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {coordsNotice}
            </span>
            <button type="button" onClick={() => setCoordsNotice(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {showAddDesa && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addDesa({
                ...newDesa,
                kabupaten: 'Banjarnegara',
                provinsi: 'Jawa Tengah',
                latitude: pendingGeoCoords?.lat ?? -7.39,
                longitude: pendingGeoCoords?.lng ?? 109.65,
                status: 'aktif',
                opendata_sync: 'belum',
                last_sync: 'Belum Sinkron',
              });
              setPendingGeoCoords(null);
              setShowAddDesa(false);
              setNewDesa({
                nama_desa: '',
                kecamatan: 'Susukan',
                alamat: '',
                nama_kepala_desa: '',
                no_hp_kepala_desa: '',
                nama_admin_it: '',
                email_desa: '',
                domain: '',
                limit_kredit: 30000000,
              });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Data Desa Baru</h2>
              {pendingGeoCoords && (
                <span className="text-xs font-mono-tabular text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 px-2.5 py-1 rounded-md">
                  Koordinat GeoJSON: {pendingGeoCoords.lat.toFixed(4)}, {pendingGeoCoords.lng.toFixed(4)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Desa</label>
                <input type="text" required placeholder="Desa ..." value={newDesa.nama_desa} onChange={(e) => setNewDesa({ ...newDesa, nama_desa: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kecamatan</label>
                <input type="text" required placeholder="Kecamatan" value={newDesa.kecamatan} onChange={(e) => setNewDesa({ ...newDesa, kecamatan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Alamat Balai Desa</label>
                <input type="text" placeholder="Jl. Raya Desa No. 1" value={newDesa.alamat} onChange={(e) => setNewDesa({ ...newDesa, alamat: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Kepala Desa</label>
                <input type="text" required placeholder="Kepala Desa" value={newDesa.nama_kepala_desa} onChange={(e) => setNewDesa({ ...newDesa, nama_kepala_desa: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">No. HP Kepala Desa</label>
                <input type="text" required placeholder="0812..." value={newDesa.no_hp_kepala_desa} onChange={(e) => setNewDesa({ ...newDesa, no_hp_kepala_desa: e.target.value })} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Admin IT Desa</label>
                <input type="text" placeholder="Operator SID" value={newDesa.nama_admin_it} onChange={(e) => setNewDesa({ ...newDesa, nama_admin_it: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Email Resmi Desa</label>
                <input type="email" placeholder="pemdes@desa.id" value={newDesa.email_desa} onChange={(e) => setNewDesa({ ...newDesa, email_desa: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Domain Website</label>
                <input type="text" placeholder="namadesa.desa.id" value={newDesa.domain} onChange={(e) => setNewDesa({ ...newDesa, domain: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Limit Kredit (Rp)</label>
                <input type="number" min={0} value={newDesa.limit_kredit} onChange={(e) => setNewDesa({ ...newDesa, limit_kredit: Number(e.target.value) || 0 })} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Simpan Desa</button>
            </div>
          </form>
        )}

        {/* Inline Edit Koordinat Peta */}
        {editingDesa && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateDesaCoords(editingDesa.id, draftLat, draftLng);
              setCoordsNotice(`Koordinat ${editingDesa.nama_desa} berhasil diperbarui.`);
              setEditingDesaId(null);
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Edit Koordinat · {editingDesa.nama_desa}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Klik peta di bawah untuk memindahkan pin kantor desa</p>
              </div>
              <button type="button" onClick={() => setEditingDesaId(null)} className="px-3 py-1.5 text-xs border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800">Tutup</button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Latitude</label>
                <input type="number" step="0.000001" value={draftLat} onChange={(e) => setDraftLat(parseFloat(e.target.value) || 0)} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Longitude</label>
                <input type="number" step="0.000001" value={draftLng} onChange={(e) => setDraftLng(parseFloat(e.target.value) || 0)} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100" />
              </div>
            </div>
            <BanjarnegaraMap
              desaList={[editingDesa]}
              focusedKecamatan={editingDesa.kecamatan}
              selectedDesaId={editingDesa.id}
              onSelectDesa={() => {}}
              heightClass="h-[340px]"
              pickerMode={true}
              pickedCoords={{ lat: draftLat, lng: draftLng }}
              onPickCoords={(lat, lng) => {
                setDraftLat(lat);
                setDraftLng(lng);
              }}
            />
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700">Simpan Koordinat</button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                  <th className="py-3 px-4 whitespace-nowrap">Kecamatan</th>
                  <th className="py-3 px-4 whitespace-nowrap">Kepala Desa</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Limit Kredit</th>
                  <th className="py-3 px-4 whitespace-nowrap">Koordinat</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {desaList.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{d.nama_desa}</div>
                      {d.domain && <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{d.domain}</div>}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">{d.kecamatan}</td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">{d.nama_kepala_desa}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-900 dark:text-slate-100 whitespace-nowrap">{formatRupiah(d.limit_kredit)}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {d.latitude.toFixed(4)}, {d.longitude.toFixed(4)}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      <span className={d.status === 'aktif' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
                        {d.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDesaId(d.id);
                          setDraftLat(d.latitude);
                          setDraftLng(d.longitude);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-950/80 rounded-lg"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Koordinat
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDesa(d.id, { status: d.status === 'aktif' ? 'nonaktif' : 'aktif' })}
                        className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        {d.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'peta-desa') {
    const STAGE_LABELS: Record<PortalShipmentStage, { label: string; cls: string }> = {
      proses: { label: 'Proses', cls: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300' },
      kirim: { label: 'Kirim', cls: 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300' },
      sampai: { label: 'Sampai', cls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' },
    };

    const STAGE_DEFAULT_PCT: Record<PortalShipmentStage, number> = {
      proses: 25,
      kirim: 65,
      sampai: 100,
    };

    const PROGRESS_PRESETS: Array<{ stage: PortalShipmentStage; pct: number; label: string }> = [
      { stage: 'proses', pct: 25, label: '25% Proses' },
      { stage: 'kirim', pct: 65, label: '65% Kirim' },
      { stage: 'sampai', pct: 100, label: '100% Sampai' },
    ];

    const courierSuggestions = Array.from(
      new Set([
        ...registeredUsers
          .filter((u) => u.status === 'aktif' && u.role === 'teknisi' && u.namaLengkap.trim())
          .map((u) => u.namaLengkap.trim()),
        ...portalOrders
          .map((o) => o.shipmentKurir?.trim())
          .filter((v): v is string => Boolean(v)),
      ])
    );

    const formatTrackTime = (iso: string) => {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    };

    const trackableOrders = canManageShipments
      ? portalOrders
          .filter((o) => o.desaId != null && o.status !== 'ditolak')
          .map((o) => {
            const desa = desaList.find((d) => d.id === o.desaId);
            const stage = normalizeShipmentStage(o.shipmentStage);
            const progressPct = stage === 'sampai' ? 100 : (o.shipmentProgressPct ?? STAGE_DEFAULT_PCT[stage]);
            return {
              order: o,
              desa,
              route: {
                orderId: o.id,
                orderCode: o.orderCode,
                shipmentResi: o.shipmentResi,
                namaDesa: desa?.nama_desa ?? o.namaDesa,
                desaId: o.desaId!,
                kecamatan: desa?.kecamatan ?? '-',
                stage,
                progressPct,
                kurir: o.shipmentKurir,
                currentLocation: o.shipmentCurrentLocation,
                estimasiTiba: o.shipmentEstimasiTiba,
              } satisfies MapShipmentRoute,
            };
          })
          .sort((a, b) => {
            const rank = (st: PortalShipmentStage) => (st === 'kirim' ? 0 : st === 'proses' ? 1 : 2);
            return rank(a.route.stage) - rank(b.route.stage);
          })
      : [];

    const filteredShipments = trackableOrders.filter(({ route }) => {
      if (shipFilter === 'aktif') {
        return route.stage !== 'sampai';
      }
      if (shipFilter === 'selesai') {
        return route.stage === 'sampai';
      }
      return true;
    });

    const activeRouteCount = trackableOrders.filter(({ route }) => route.stage !== 'sampai').length;
    const deliveredCount = trackableOrders.filter(({ route }) => route.stage === 'sampai').length;

    const selectedTrack =
      canManageShipments ? trackableOrders.find((t) => t.order.id === selectedShipmentId) ?? null : null;

    const hasUnsavedTrackDraft = selectedTrack
      ? shipStageDraft !== selectedTrack.route.stage ||
        shipProgressDraft !== selectedTrack.route.progressPct ||
        shipLocationDraft.trim() !== (selectedTrack.order.shipmentCurrentLocation ?? '').trim() ||
        shipKurirDraft.trim() !== (selectedTrack.order.shipmentKurir ?? '').trim() ||
        shipKurirHpDraft.trim() !== (selectedTrack.order.shipmentKurirHp ?? '').trim() ||
        shipEtaDraft.trim() !== (selectedTrack.order.shipmentEstimasiTiba ?? '').trim() ||
        shipNoteDraft.trim().length > 0
      : false;

    const previewMapShipments: MapShipmentRoute[] = canManageShipments
      ? filteredShipments.map(({ route }) => {
          if (selectedShipmentId !== route.orderId) return route;
          return {
            ...route,
            stage: shipStageDraft,
            progressPct: shipProgressDraft,
            currentLocation: shipLocationDraft.trim() || route.currentLocation,
            kurir: shipKurirDraft.trim() || route.kurir,
            estimasiTiba: shipEtaDraft.trim() || route.estimasiTiba,
          };
        })
      : [];

    const handleSelectTrackOrder = (orderId: number | null) => {
      if (!canManageShipments) return;
      setSelectedShipmentId(orderId);
      setShipNotice(null);
      if (orderId == null) return;
      const found = trackableOrders.find((t) => t.order.id === orderId);
      if (!found) return;
      setPetaSideTab('pengiriman');
      if (found.desa) {
        setSelectedMapDesa(found.desa);
        setFocusedKec(found.desa.kecamatan);
      }
      setShipStageDraft(found.route.stage);
      const suggestedLoc = suggestCheckpointLocation(
        found.route.kecamatan,
        found.route.namaDesa,
        found.route.stage,
        found.route.progressPct
      );
      setShipLocationDraft(found.order.shipmentCurrentLocation?.trim() || suggestedLoc);
      setShipKurirDraft(found.order.shipmentKurir?.trim() ?? '');
      setShipKurirHpDraft(found.order.shipmentKurirHp ?? '');
      setShipEtaDraft(found.order.shipmentEstimasiTiba ?? '');
      setShipProgressDraft(found.route.progressPct);
      setShipNoteDraft('');
    };

    const effectivePetaSideTab = canManageShipments ? petaSideTab : 'kecamatan';
    const showPins = !canManageShipments || mapLayerMode === 'semua' || mapLayerMode === 'keaktifan';
    const showRoutes = canManageShipments && (mapLayerMode === 'semua' || mapLayerMode === 'pengiriman');

    const geoDesaTotal = geoCollection?.features.length ?? desaList.length;
    const geoKecTotal = geoCollection?.kecamatanList.length ?? kecamatanStats.length;

    const findDesaForGeo = (feat: GeoDesaFeature): DesaItem | null => {
      return (
        desaList.find(
          (d) =>
            normalizeDesaKey(d.nama_desa) === feat.normDesa &&
            normalizeKecamatanKey(d.kecamatan) === feat.normKec
        ) ??
        desaList.find((d) => normalizeDesaKey(d.nama_desa) === feat.normDesa) ??
        null
      );
    };

    const qGeo = geoSearch.trim().toLowerCase();
    const focusedKecNorm = focusedKec ? normalizeKecamatanKey(focusedKec) : null;

    const filteredGeoVillages = geoCollection
      ? geoCollection.features.filter((f) => {
          if (qGeo) {
            return (
              f.namaWilayah.toLowerCase().includes(qGeo) ||
              f.kecamatanLabel.toLowerCase().includes(qGeo)
            );
          }
          if (focusedKecNorm) {
            return f.normKec === focusedKecNorm;
          }
          return false;
        })
      : [];

    const handleAddDesaFromGeo = (geo: GeoDesaFeature) => {
      const slug = normalizeDesaKey(geo.namaWilayah) || 'desa';
      setNewDesa({
        nama_desa: geo.namaWilayah,
        kecamatan: geo.kecamatanLabel,
        alamat: '',
        nama_kepala_desa: '',
        no_hp_kepala_desa: '',
        nama_admin_it: '',
        email_desa: `pemdes@${slug}.desa.id`,
        domain: `${slug}.desa.id`,
        limit_kredit: 30000000,
      });
      setPendingGeoCoords(geo.centroid);
      setShowAddDesa(true);
      onNavigate('desa');
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Peta Penyebaran Desa &amp; Rute Pengiriman</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Batas wilayah GeoJSON Kab. Banjarnegara ({geoDesaTotal} desa/kelurahan di {geoKecTotal} kecamatan) &amp; jalur pengiriman dari Gudang SIMAD
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(focusedKec || focusedGeoObjectId != null) && (
              <button
                type="button"
                onClick={() => {
                  setFocusedKec(null);
                  setFocusedGeoObjectId(null);
                  setSelectedShipmentId(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <Compass className="w-3.5 h-3.5" />
                Reset Fokus Peta
              </button>
            )}
            {canAccessRoute('tracking-desa') && (
              <button
                type="button"
                onClick={() => onNavigate('tracking-desa')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
              >
                <Table2 className="w-4 h-4" />
                Tabel Tracking Desa
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Desa Terdaftar SIMAD</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">{desaList.length}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Dari {geoDesaTotal} wilayah GeoJSON</div>
            </div>
            <MapPin className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Kecamatan GeoJSON</div>
              <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">{geoKecTotal}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{kecamatanStats.length} kecamatan aktif SIMAD</div>
            </div>
            <Compass className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Pengiriman Berjalan</div>
              <div className="text-2xl font-bold text-blue-700 dark:text-blue-400 mt-1 tabular-nums">{activeRouteCount}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Dikemas / Dalam Perjalanan</div>
            </div>
            <Truck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Tiba / Selesai Diterima</div>
              <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">{deliveredCount}</div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Dari {trackableOrders.length} pengiriman desa</div>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
        </div>

        {/* Filter Mode Layer & Kecamatan Peta */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          {canManageShipments && (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Navigation className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Layer:</span>
              </div>
              <div className="inline-flex flex-wrap rounded-lg bg-slate-100 dark:bg-slate-800 p-1 gap-1">
                {(
                  [
                    { id: 'semua', label: 'Semua (Keaktifan + Rute)' },
                    { id: 'pengiriman', label: 'Khusus Jalur Pengiriman' },
                    { id: 'keaktifan', label: 'Khusus Keaktifan Desa' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMapLayerMode(opt.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                      mapLayerMode === opt.id
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <label htmlFor="peta-kec-filter" className="text-xs font-semibold text-slate-600 dark:text-slate-400 whitespace-nowrap">
              Kecamatan:
            </label>
            <select
              id="peta-kec-filter"
              value={focusedKec ?? ''}
              onChange={(e) => {
                const next = e.target.value || null;
                setFocusedKec(next);
                setFocusedGeoObjectId(null);
                setSelectedShipmentId(null);
              }}
              className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100"
            >
              <option value="">Semua Kecamatan ({geoKecTotal})</option>
              {(geoCollection?.kecamatanList ?? BANJARNEGARA_KECAMATAN_CATALOG).map((k) => (
                <option key={k.norm} value={k.label}>
                  Kec. {k.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 min-w-0">
            <BanjarnegaraMap
              desaList={desaList}
              focusedKecamatan={focusedKec}
              onSelectKecamatan={(kec) => {
                setFocusedKec(kec);
                setFocusedGeoObjectId(null);
              }}
              selectedDesaId={selectedMapDesa?.id ?? null}
              onSelectDesa={(d) => {
                setSelectedMapDesa(d);
                setFocusedGeoObjectId(null);
                if (!d) setSelectedShipmentId(null);
              }}
              shipments={previewMapShipments}
              selectedShipmentId={selectedShipmentId}
              onSelectShipment={(s) => handleSelectTrackOrder(s?.orderId ?? null)}
              showActivationPins={showPins}
              showShipmentRoutes={showRoutes}
              focusedGeoDesaObjectId={focusedGeoObjectId}
              onGeoDataLoaded={setGeoCollection}
              onAddDesaFromGeo={handleAddDesaFromGeo}
              heightClass="h-[520px]"
            />
          </div>

          <div className="lg:col-span-5 min-w-0 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setPetaSideTab('kecamatan')}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                  effectivePetaSideTab === 'kecamatan'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Compass className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Wilayah GeoJSON ({geoDesaTotal})
              </button>
              {canManageShipments && (
                <button
                  type="button"
                  onClick={() => setPetaSideTab('pengiriman')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                    effectivePetaSideTab === 'pengiriman'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  Pengiriman ({trackableOrders.length})
                </button>
              )}
            </div>

            {effectivePetaSideTab === 'kecamatan' ? (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={geoSearch}
                    onChange={(e) => setGeoSearch(e.target.value)}
                    placeholder="Cari nama desa/kelurahan atau kecamatan..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                {qGeo || focusedKecNorm ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        {qGeo
                          ? `${filteredGeoVillages.length} wilayah cocok`
                          : `Kec. ${focusedKec} (${filteredGeoVillages.length} desa/kelurahan)`}
                      </span>
                      {focusedKec && !qGeo && (
                        <button
                          type="button"
                          onClick={() => {
                            setFocusedKec(null);
                            setFocusedGeoObjectId(null);
                          }}
                          className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                        >
                          Semua Kecamatan
                        </button>
                      )}
                    </div>
                    <div className="space-y-1 max-h-[395px] overflow-y-auto pr-1">
                      {filteredGeoVillages.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                          Tidak ada desa/wilayah yang cocok dengan pencarian.
                        </div>
                      ) : (
                        filteredGeoVillages.map((feat) => {
                          const matched = findDesaForGeo(feat);
                          const isSelected =
                            (matched && selectedMapDesa?.id === matched.id) ||
                            focusedGeoObjectId === feat.objectId;
                          return (
                            <button
                              key={feat.objectId}
                              type="button"
                              onClick={() => {
                                setFocusedGeoObjectId(feat.objectId);
                                if (matched) {
                                  setSelectedMapDesa(matched);
                                } else {
                                  setSelectedMapDesa(null);
                                }
                              }}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs text-left transition-colors border ${
                                isSelected
                                  ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 font-semibold border-blue-200 dark:border-blue-800'
                                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 border-transparent'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate">{feat.namaWilayah}</div>
                                <div className="text-[10px] text-slate-400 dark:text-slate-500 font-normal truncate">
                                  Kec. {feat.kecamatanLabel}
                                </div>
                              </div>
                              <span
                                className={`text-[10px] font-medium shrink-0 ml-2 ${
                                  matched
                                    ? matched.opendata_sync === 'sinkron'
                                      ? 'text-blue-600 dark:text-blue-400'
                                      : matched.opendata_sync === 'pending'
                                        ? 'text-amber-600 dark:text-amber-400'
                                        : 'text-slate-600 dark:text-slate-400'
                                    : 'text-slate-400 dark:text-slate-500'
                                }`}
                              >
                                {matched ? 'Terdaftar' : 'GeoJSON'}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1 max-h-[415px] overflow-y-auto pr-1">
                    {(geoCollection?.kecamatanList ?? []).map((kec) => {
                      const registeredInKec = desaList.filter(
                        (d) => normalizeKecamatanKey(d.kecamatan) === kec.norm
                      );
                      const routesInKec = filteredShipments.filter(
                        ({ route }) => normalizeKecamatanKey(route.kecamatan) === kec.norm
                      ).length;
                      return (
                        <button
                          key={kec.norm}
                          type="button"
                          onClick={() => {
                            setFocusedKec(kec.label);
                            setFocusedGeoObjectId(null);
                            setSelectedMapDesa(registeredInKec[0] ?? null);
                            setSelectedShipmentId(null);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-left transition-colors ${
                            focusedKecNorm === kec.norm
                              ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200 dark:border-blue-800'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-transparent'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <svg width="9" height="9" className="shrink-0" aria-hidden="true">
                              <circle cx="4.5" cy="4.5" r="4.5" fill={kec.color} />
                            </svg>
                            <span className="truncate">Kec. {kec.label}</span>
                            {routesInKec > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-mono-tabular font-semibold shrink-0">
                                {routesInKec} rute
                              </span>
                            )}
                          </span>
                          <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 shrink-0 ml-2">
                            {registeredInKec.length > 0
                              ? `${registeredInKec.length} aktif / ${kec.count} desa`
                              : `${kec.count} desa`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Daftar Pengiriman ke Desa</span>
                  <div className="inline-flex rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px]">
                    {(['semua', 'aktif', 'selesai'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setShipFilter(f)}
                        className={`px-2 py-1 rounded font-medium capitalize ${
                          shipFilter === f ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                {shipNotice && (
                  <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
                    <span>{shipNotice}</span>
                    <button
                      type="button"
                      onClick={() => setShipNotice(null)}
                      className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {focusedKecNorm && (
                  <div className="flex items-center justify-between text-[11px] bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200 rounded-lg px-3 py-1.5">
                    <span>Menampilkan rute Kec. <strong>{focusedKec}</strong></span>
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedKec(null);
                        setSelectedShipmentId(null);
                      }}
                      className="font-semibold text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Semua
                    </button>
                  </div>
                )}

                <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
                  {(() => {
                    const displayedShipments = focusedKecNorm
                      ? filteredShipments.filter(
                          ({ route }) =>
                            normalizeKecamatanKey(route.kecamatan) === focusedKecNorm ||
                            route.orderId === selectedShipmentId
                        )
                      : filteredShipments;
                    if (displayedShipments.length === 0) {
                      return (
                        <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-lg">
                          Belum ada pesanan pengiriman untuk filter ini.
                        </div>
                      );
                    }
                    return displayedShipments.map(({ order, route }) => {
                      const stMeta = STAGE_LABELS[route.stage];
                      const isSelected = selectedShipmentId === order.id;
                      const routeColor = getKecamatanColor(route.kecamatan);
                      return (
                        <button
                          key={order.id}
                          type="button"
                          onClick={() => handleSelectTrackOrder(order.id)}
                          className={`w-full text-left p-3 rounded-lg border transition-colors ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <svg width="8" height="8" className="shrink-0" aria-hidden="true">
                                  <circle cx="4" cy="4" r="4" fill={routeColor} />
                                </svg>
                                <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                                  {route.shipmentResi || route.orderCode}
                                </span>
                                <span className="text-[11px] text-slate-400 dark:text-slate-500">· {route.orderCode}</span>
                              </div>
                              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                                {route.namaDesa} <span className="font-normal text-slate-500 dark:text-slate-400">(Kec. {route.kecamatan})</span>
                              </p>
                            </div>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${stMeta.cls}`}>
                              {stMeta.label}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  route.stage === 'sampai'
                                    ? 'bg-emerald-500'
                                    : route.stage === 'kirim'
                                      ? 'bg-blue-600'
                                      : 'bg-indigo-500'
                                }`}
                                style={{ width: `${route.progressPct}%` }}
                              />
                            </div>
                            <span className="text-[11px] font-mono-tabular font-semibold text-slate-600 dark:text-slate-400">
                              {route.progressPct}%
                            </span>
                          </div>
                          {route.currentLocation && (
                            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              Posisi: {route.currentLocation}
                            </p>
                          )}
                        </button>
                      );
                    });
                  })()}
                </div>

                {/* Panel Kontrol Update Status & Pelacakan Pengiriman */}
                {selectedTrack ? (
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const finalPct = shipStageDraft === 'sampai' ? 100 : shipProgressDraft;
                        const finalLocation =
                          shipLocationDraft.trim() ||
                          suggestCheckpointLocation(
                            selectedTrack.route.kecamatan,
                            selectedTrack.route.namaDesa,
                            shipStageDraft,
                            finalPct
                          );
                        const finalKurir = shipKurirDraft.trim();
                        updateOrderShipment(selectedTrack.order.id, {
                          stage: shipStageDraft,
                          currentLocation: finalLocation,
                          kurir: finalKurir,
                          kurirHp: shipKurirHpDraft.trim(),
                          estimasiTiba: shipEtaDraft.trim(),
                          progressPct: finalPct,
                          keterangan: shipNoteDraft.trim() || undefined,
                          petugas: currentProfile?.namaLengkap || currentProfile?.username || 'Admin',
                        });
                        setShipProgressDraft(finalPct);
                        setShipLocationDraft(finalLocation);
                        setShipKurirDraft(finalKurir);
                        setShipNotice(
                          `Tracking ${selectedTrack.route.shipmentResi || selectedTrack.route.orderCode} (${selectedTrack.route.namaDesa}) disimpan ke tahap "${STAGE_LABELS[shipStageDraft].label}" (${finalPct}%) dan langsung sinkron ke pembeli.`
                        );
                        setShipNoteDraft('');
                      }}
                      className="space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                            <Package className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            Update Status &amp; Pelacakan
                          </span>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                              {selectedTrack.route.shipmentResi || selectedTrack.route.orderCode}
                            </span>
                            {' · '}
                            {selectedTrack.route.namaDesa}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {hasUnsavedTrackDraft && (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-1.5 py-0.5 rounded">
                              Draft peta
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedShipmentId(null)}
                            className="text-xs text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            Tutup
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Tahap Pesanan
                          </label>
                          <select
                            value={shipStageDraft}
                            onChange={(e) => {
                              const next = e.target.value as PortalShipmentStage;
                              const nextPct = STAGE_DEFAULT_PCT[next];
                              setShipStageDraft(next);
                              setShipProgressDraft(nextPct);
                              setShipLocationDraft(
                                suggestCheckpointLocation(
                                  selectedTrack.route.kecamatan,
                                  selectedTrack.route.namaDesa,
                                  next,
                                  nextPct
                                )
                              );
                            }}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                          >
                            <option value="proses">1. Proses</option>
                            <option value="kirim">2. Kirim</option>
                            <option value="sampai">3. Sampai</option>
                          </select>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                              Progres Perjalanan
                            </label>
                            <span
                              className={`text-[11px] font-mono-tabular font-bold ${
                                shipStageDraft === 'sampai'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : shipStageDraft === 'kirim'
                                    ? 'text-blue-700 dark:text-blue-400'
                                    : 'text-indigo-700 dark:text-indigo-400'
                              }`}
                            >
                              {shipProgressDraft}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={shipProgressDraft}
                            onChange={(e) => setShipProgressDraft(Number(e.target.value))}
                            className="w-full accent-blue-600"
                          />
                          <div className="flex items-center gap-1 mt-1">
                            {PROGRESS_PRESETS.map((preset) => (
                              <button
                                key={preset.stage}
                                type="button"
                                onClick={() => {
                                  setShipStageDraft(preset.stage);
                                  setShipProgressDraft(preset.pct);
                                  setShipLocationDraft(
                                    suggestCheckpointLocation(
                                      selectedTrack.route.kecamatan,
                                      selectedTrack.route.namaDesa,
                                      preset.stage,
                                      preset.pct
                                    )
                                  );
                                }}
                                className={`flex-1 py-1 rounded text-[10px] font-semibold border transition-colors ${
                                  shipStageDraft === preset.stage && shipProgressDraft === preset.pct
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                              Lokasi Terkini
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setShipLocationDraft(
                                  suggestCheckpointLocation(
                                    selectedTrack.route.kecamatan,
                                    selectedTrack.route.namaDesa,
                                    shipStageDraft,
                                    shipProgressDraft
                                  )
                                )
                              }
                              className="text-[10px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              Sesuaikan otomatis rute
                            </button>
                          </div>
                          <input
                            type="text"
                            required
                            value={shipLocationDraft}
                            onChange={(e) => setShipLocationDraft(e.target.value)}
                            placeholder="Lokasi posisi paket saat ini"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Armada / Kurir
                            </label>
                            <input
                              type="text"
                              list="simad-kurir-presets"
                              value={shipKurirDraft}
                              onChange={(e) => setShipKurirDraft(e.target.value)}
                              placeholder="Nama kurir / armada"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                            />
                            {courierSuggestions.length > 0 && (
                              <datalist id="simad-kurir-presets">
                                {courierSuggestions.map((k) => (
                                  <option key={k} value={k} />
                                ))}
                              </datalist>
                            )}
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                              Kontak Kurir (HP/WA)
                            </label>
                            <input
                              type="text"
                              value={shipKurirHpDraft}
                              onChange={(e) => setShipKurirHpDraft(e.target.value)}
                              placeholder="Nomor HP/WA kurir"
                              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Estimasi Tiba
                          </label>
                          <input
                            type="text"
                            value={shipEtaDraft}
                            onChange={(e) => setShipEtaDraft(e.target.value)}
                            placeholder="Masukkan estimasi waktu tiba (opsional)"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                            Catatan Riwayat Perjalanan
                          </label>
                          <input
                            type="text"
                            value={shipNoteDraft}
                            onChange={(e) => setShipNoteDraft(e.target.value)}
                            placeholder="Kosongkan untuk catatan otomatis sesuai tahap"
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="w-full py-2 px-3 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
                      >
                        Simpan &amp; Sinkronkan Tracking
                      </button>
                    </form>

                    {/* Riwayat Perjalanan Terakhir */}
                    {(selectedTrack.order.shipmentHistory?.length ?? 0) > 0 && (
                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                          Riwayat Tracking ({selectedTrack.order.shipmentHistory!.length})
                        </p>
                        <div className="space-y-2 max-h-36 overflow-y-auto pr-1 border-l-2 border-slate-200 dark:border-slate-700 ml-1.5 pl-3">
                          {[...selectedTrack.order.shipmentHistory!].reverse().map((ev, idx) => {
                            const evStage = normalizeShipmentStage(ev.stage);
                            return (
                              <div key={`${ev.waktuIso}-${idx}`} className="relative text-[11px]">
                                <span
                                  className={`absolute -left-[17px] top-1 h-2 w-2 rounded-full ${
                                    idx === 0
                                      ? evStage === 'sampai'
                                        ? 'bg-emerald-500'
                                        : evStage === 'kirim'
                                          ? 'bg-blue-600'
                                          : 'bg-indigo-500'
                                      : 'bg-slate-300 dark:bg-slate-600'
                                  }`}
                                />
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                                    {STAGE_LABELS[evStage].label}
                                  </span>
                                  <span className="text-[10px] font-mono-tabular text-slate-400 dark:text-slate-500 shrink-0">
                                    {formatTrackTime(ev.waktuIso)}
                                  </span>
                                </div>
                                <p className="text-[10px] text-slate-600 dark:text-slate-400 truncate">{ev.lokasi}</p>
                                <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">{ev.keterangan}</p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                    Pilih salah satu pengiriman di atas atau klik penanda kurir pada peta untuk membuka panel update status dan menggerakkan posisi kurir.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'tracking-desa') {
    return (
      <TrackingWebsiteDesaView
        onNavigate={onNavigate}
        onOpenWebsiteMaintenance={onOpenWebsiteMaintenance}
      />
    );
  }

  if (mode === 'peralatan') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Manajemen Peralatan</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Inventaris peralatan kerja teknisi dan perangkat operasional kantor</p>
          </div>
          <button type="button" onClick={() => setShowAddAlat((v) => !v)} className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0">
            {showAddAlat ? 'Tutup Form' : '+ Tambah Peralatan'}
          </button>
        </div>

        {showAddAlat && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addPeralatan(newAlat);
              setShowAddAlat(false);
              setNewAlat({ kode: '', nama_peralatan: '', kategori: 'Jaringan', kondisi: 'Baik', status: 'Tersedia', lokasi: 'Gudang Kantor' });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Peralatan Teknisi</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kode Alat</label>
                <input type="text" required placeholder="ALT-005" value={newAlat.kode} onChange={(e) => setNewAlat({ ...newAlat, kode: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Peralatan</label>
                <input type="text" required placeholder="Nama alat kerja" value={newAlat.nama_peralatan} onChange={(e) => setNewAlat({ ...newAlat, nama_peralatan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kategori</label>
                <select value={newAlat.kategori} onChange={(e) => setNewAlat({ ...newAlat, kategori: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                  <option value="Jaringan">Jaringan</option>
                  <option value="Perkakas">Perkakas</option>
                  <option value="Audio Visual">Audio Visual</option>
                  <option value="Operasional">Operasional</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kondisi</label>
                <select value={newAlat.kondisi} onChange={(e) => setNewAlat({ ...newAlat, kondisi: e.target.value as typeof newAlat.kondisi })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                  <option value="Baik">Baik</option>
                  <option value="Perlu Servis">Perlu Servis</option>
                  <option value="Rusak">Rusak</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Status Pemakaian</label>
                <select value={newAlat.status} onChange={(e) => setNewAlat({ ...newAlat, status: e.target.value as typeof newAlat.status })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                  <option value="Tersedia">Tersedia</option>
                  <option value="Dipinjam">Dipinjam</option>
                  <option value="Maintenance">Maintenance</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Lokasi Penyimpanan</label>
                <input type="text" required placeholder="Gudang Kantor" value={newAlat.lokasi} onChange={(e) => setNewAlat({ ...newAlat, lokasi: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Simpan Peralatan</button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Kode</th>
                  <th className="py-3 px-4 whitespace-nowrap">Nama Peralatan</th>
                  <th className="py-3 px-4 whitespace-nowrap">Kategori</th>
                  <th className="py-3 px-4 whitespace-nowrap">Kondisi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">Lokasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {peralatanList.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{a.kode}</td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{a.nama_peralatan}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{a.kategori}</td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      <select
                        value={a.kondisi}
                        onChange={(e) => updatePeralatan(a.id, { kondisi: e.target.value as typeof a.kondisi })}
                        className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium"
                      >
                        <option value="Baik">Baik</option>
                        <option value="Perlu Servis">Perlu Servis</option>
                        <option value="Rusak">Rusak</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs">
                      <select
                        value={a.status}
                        onChange={(e) => updatePeralatan(a.id, { status: e.target.value as typeof a.status })}
                        className="px-2 py-1 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-400 font-medium"
                      >
                        <option value="Tersedia">Tersedia</option>
                        <option value="Dipinjam">Dipinjam</option>
                        <option value="Maintenance">Maintenance</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{a.lokasi}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'biaya') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Manajemen Biaya Operasional</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Standar komponen biaya transportasi kunjungan, hosting, dan operasional</p>
          </div>
          <button type="button" onClick={() => setShowAddBiaya((v) => !v)} className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0">
            {showAddBiaya ? 'Tutup Form' : '+ Tambah Biaya'}
          </button>
        </div>

        {showAddBiaya && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addBiaya({ ...newBiaya, status: 'aktif' });
              setShowAddBiaya(false);
              setNewBiaya({ kode: '', nama_biaya: '', kategori: 'Transportasi', tarif_standar: 150000, satuan: 'kunjungan' });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Komponen Biaya</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kode Biaya</label>
                <input type="text" required placeholder="BYA-005" value={newBiaya.kode} onChange={(e) => setNewBiaya({ ...newBiaya, kode: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Biaya</label>
                <input type="text" required placeholder="Nama komponen" value={newBiaya.nama_biaya} onChange={(e) => setNewBiaya({ ...newBiaya, nama_biaya: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kategori</label>
                <select value={newBiaya.kategori} onChange={(e) => setNewBiaya({ ...newBiaya, kategori: e.target.value as typeof newBiaya.kategori })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                  <option value="Transportasi">Transportasi</option>
                  <option value="Operasional">Operasional</option>
                  <option value="Hosting & Domain">Hosting &amp; Domain</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Tarif Standar (Rp)</label>
                <input type="number" required min={0} value={newBiaya.tarif_standar} onChange={(e) => setNewBiaya({ ...newBiaya, tarif_standar: Number(e.target.value) || 0 })} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Satuan</label>
                <input type="text" required placeholder="kunjungan / tahun" value={newBiaya.satuan} onChange={(e) => setNewBiaya({ ...newBiaya, satuan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Simpan Biaya</button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Kode</th>
                  <th className="py-3 px-4 whitespace-nowrap">Nama Biaya</th>
                  <th className="py-3 px-4 whitespace-nowrap">Kategori</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Tarif Standar</th>
                  <th className="py-3 px-4 whitespace-nowrap">Satuan</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {biayaList.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{b.kode}</td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{b.nama_biaya}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{b.kategori}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{formatRupiah(b.tarif_standar)}</td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{b.satuan}</td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      <span className={b.status === 'aktif' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
                        {b.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleBiayaStatus(b.id)}
                        className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        {b.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // mode === 'website-desa'
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Website Desa</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Manajemen domain .desa.id, sertifikat SSL, dan masa aktif hosting</p>
        </div>
        <button type="button" onClick={() => setShowAddWeb((v) => !v)} className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0">
          {showAddWeb ? 'Tutup Form' : '+ Tambah Website Desa'}
        </button>
      </div>

      {showAddWeb && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addWebsiteDesa({ ...newWeb, status: 'aktif' });
            setShowAddWeb(false);
            setNewWeb({ desa_id: desaList[0]?.id ?? 1, domain: '', paket: 'SID Pro + OpenData', ssl_aktif: true, expired_date: '2027-12-31' });
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Domain Website Desa</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Desa</label>
              <select value={newWeb.desa_id} onChange={(e) => setNewWeb({ ...newWeb, desa_id: Number(e.target.value) })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                {desaList.map((d) => (
                  <option key={d.id} value={d.id}>{d.nama_desa}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Domain</label>
              <input type="text" required placeholder="bawang.desa.id" value={newWeb.domain} onChange={(e) => setNewWeb({ ...newWeb, domain: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Paket Hosting</label>
              <select value={newWeb.paket} onChange={(e) => setNewWeb({ ...newWeb, paket: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                <option value="SID Pro + OpenData">SID Pro + OpenData</option>
                <option value="SID Standar">SID Standar</option>
                <option value="SID Cloud Enterprise">SID Cloud Enterprise</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Expired Hosting</label>
              <input type="date" value={newWeb.expired_date} onChange={(e) => setNewWeb({ ...newWeb, expired_date: e.target.value })} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100" />
            </div>
            <label className="flex items-center gap-2 px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer bg-white dark:bg-slate-800">
              <input
                type="checkbox"
                checked={newWeb.ssl_aktif}
                onChange={(e) => setNewWeb({ ...newWeb, ssl_aktif: e.target.checked })}
                className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              Sertifikat SSL Aktif
            </label>
          </div>
          <div className="flex justify-end">
            <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Simpan Website</button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="table-wrap">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                <th className="py-3 px-4 whitespace-nowrap">Domain</th>
                <th className="py-3 px-4 whitespace-nowrap">Paket</th>
                <th className="py-3 px-4 whitespace-nowrap">SSL</th>
                <th className="py-3 px-4 whitespace-nowrap">Expired</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {websiteDesaList.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{getDesaName(w.desa_id)}</td>
                  <td className="py-3 px-4 font-mono text-xs text-blue-700 dark:text-blue-400 whitespace-nowrap">{w.domain}</td>
                  <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{w.paket}</td>
                  <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => updateWebsiteDesa(w.id, { ssl_aktif: !w.ssl_aktif })}
                      title="Klik untuk ubah status SSL"
                      className={`font-medium ${w.ssl_aktif ? 'text-emerald-700 dark:text-emerald-400 hover:underline' : 'text-rose-700 dark:text-rose-400 hover:underline'}`}
                    >
                      {w.ssl_aktif ? 'HTTPS Aktif' : 'Belum SSL'}
                    </button>
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">{w.expired_date}</td>
                  <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                    <span className={w.status === 'aktif' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                      {w.status === 'aktif' ? 'Aktif' : 'Suspended'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => updateWebsiteDesa(w.id, { status: w.status === 'aktif' ? 'suspended' : 'aktif' })}
                      className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                    >
                      {w.status === 'aktif' ? 'Suspend' : 'Aktifkan'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
