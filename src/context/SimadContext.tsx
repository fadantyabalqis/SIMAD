import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  BankItem,
  BiayaItem,
  DesaItem,
  JadwalKunjunganItem,
  KategoriItem,
  LayananItem,
  MaintenanceChecklist,
  MutasiKasItem,
  PembelianItem,
  PenerimaanLogItem,
  PeralatanItem,
  PengaturanPembayaran,
  PiutangItem,
  PiutangPengajuanBayar,
  ProdukItem,
  PromoBannerItem,
  StaffPaymentMovementItem,
  StockOpnameLog,
  TaskPaymentItem,
  TransaksiItem,
  VendorItem,
  WebsiteDesaItem,
  WebsiteMaintenanceItem,
  WebsiteSyncAlert,
} from '../types/simad';
import {
  INITIAL_BANK,
  INITIAL_BIAYA,
  INITIAL_DESA,
  INITIAL_JADWAL,
  INITIAL_KATEGORI,
  INITIAL_LAYANAN,
  INITIAL_MAINTENANCE,
  INITIAL_PERALATAN,
  INITIAL_PRODUK,
  INITIAL_PROMO,
  INITIAL_VENDOR,
  INITIAL_WEBSITE_DESA,
} from '../data/simadSeed';
import { generateDesaInvoiceCode } from '../utils/invoiceCode';
import { formatLocalDateTime, getCurrentYear, getOffsetDateIso, getTodayIso } from '../utils/dateHelper';
import { SIMAD_STATE_STORAGE_KEY } from '../utils/cacheManager';
import { resolveValidBankId } from '../utils/saldoBank';
import {
  DomainCheckResult,
  normalizeDesaMatchKey,
  normalizeDomainHost,
  SidDirectoryEntry,
} from '../utils/sidDirectory';

export interface SimadState {
  desaList: DesaItem[];
  kategoriList: KategoriItem[];
  produkList: ProdukItem[];
  vendorList: VendorItem[];
  layananList: LayananItem[];
  transaksiList: TransaksiItem[];
  pembelianList: PembelianItem[];
  piutangList: PiutangItem[];
  bankList: BankItem[];
  mutasiList: MutasiKasItem[];
  peralatanList: PeralatanItem[];
  biayaList: BiayaItem[];
  websiteDesaList: WebsiteDesaItem[];
  websiteSyncAlerts: WebsiteSyncAlert[];
  sidDirectoryLastSyncedAt?: string;
  maintenanceList: WebsiteMaintenanceItem[];
  jadwalList: JadwalKunjunganItem[];
  pembayaranTugasList: TaskPaymentItem[];
  staffMovementList: StaffPaymentMovementItem[];
  promoList: PromoBannerItem[];
  opnameLogs: StockOpnameLog[];
  /** Pengaturan pembayaran portal (rekening admin utama & persentase DP) */
  pengaturanPembayaran: PengaturanPembayaran;
}

const DEFAULT_STATE: SimadState = {
  desaList: INITIAL_DESA,
  kategoriList: INITIAL_KATEGORI,
  produkList: INITIAL_PRODUK,
  vendorList: INITIAL_VENDOR,
  layananList: INITIAL_LAYANAN,
  transaksiList: [],
  pembelianList: [],
  piutangList: [],
  bankList: INITIAL_BANK,
  mutasiList: [],
  peralatanList: INITIAL_PERALATAN,
  biayaList: INITIAL_BIAYA,
  websiteDesaList: INITIAL_WEBSITE_DESA,
  websiteSyncAlerts: [],
  sidDirectoryLastSyncedAt: undefined,
  maintenanceList: INITIAL_MAINTENANCE,
  jadwalList: INITIAL_JADWAL,
  pembayaranTugasList: [],
  staffMovementList: [],
  promoList: INITIAL_PROMO,
  opnameLogs: [],
  pengaturanPembayaran: { rekeningUtamaId: null, dpPersenDefault: 30 },
};

const STORAGE_KEY = SIMAD_STATE_STORAGE_KEY;

interface SimadContextValue extends SimadState {
  storageWarning: string | null;
  clearStorageWarning: () => void;
  setPengaturanPembayaran: (next: Partial<PengaturanPembayaran>) => void;
  createSale: (payload: {
    desa_id: number;
    metode_pembayaran: 'tunai' | 'dp_pelunasan' | 'tempo';
    dp_amount: number;
    jatuh_tempo: string | null;
    catatan: string;
    bank_id: number;
    items: { produk_id: number; nama_item: string; qty: number; harga: number }[];
    /** Nominal yang sudah tercatat ke mutasiList sebelum konversi POS agar tidak double-counting */
    skipMutasiAmount?: number;
  }) => TransaksiItem;
  cancelSale: (id: number) => void;
  payPiutang: (
    piutangId: number,
    amount: number,
    bankId: number,
    meta?: {
      pengirim_bank?: string;
      pengirim_atas_nama?: string;
      referensi_transfer?: string;
      catatan?: string;
      admin_name?: string;
    }
  ) => void;
  submitPiutangPaymentByDesa: (
    piutangId: number,
    payload: {
      nominal: number;
      bank_tujuan_id: number;
      pengirim_bank: string;
      pengirim_atas_nama: string;
      referensi_transfer?: string;
      catatan?: string;
      bukti_data_url?: string;
      bukti_file_name?: string;
      oleh_user: string;
    }
  ) => { ok: boolean; error?: string };
  verifyPiutangPayment: (
    piutangId: number,
    hasil: 'disetujui' | 'ditolak',
    adminName: string,
    catatanAdmin?: string
  ) => { ok: boolean; error?: string; payAmt?: number; newSisa?: number };
  createPurchase: (payload: {
    vendor_id: number;
    status_pembayaran: 'lunas' | 'belum_lunas';
    catatan: string;
    bank_id?: number;
    items: { produk_id: number; nama_produk: string; qty: number; harga: number }[];
  }) => PembelianItem;
  receivePurchase: (
    pembelianId: number,
    payload?: {
      nomor_surat_jalan?: string;
      tanggal?: string;
      petugas?: string;
      catatan?: string;
      items?: { produk_id: number; qty_diterima: number; qty_rusak?: number }[];
    }
  ) => { ok: boolean; error?: string };
  markPurchasePaid: (pembelianId: number, bankId?: number) => void;
  addBank: (bank: Omit<BankItem, 'id'>) => void;
  toggleBankStatus: (id: number) => void;
  addMutasi: (mutasi: Omit<MutasiKasItem, 'id'>) => void;
  addProduk: (produk: Omit<ProdukItem, 'id'>) => void;
  updateProdukStok: (id: number, stok: number) => void;
  updateProduk: (id: number, patch: Partial<Omit<ProdukItem, 'id'>>) => void;
  toggleProdukStatus: (id: number) => void;
  addKategori: (kat: Omit<KategoriItem, 'id'>) => void;
  toggleKategoriStatus: (id: number) => void;
  recordStockOpname: (produkId: number, stokFisik: number, catatan: string) => void;
  addVendor: (vendor: Omit<VendorItem, 'id'>) => void;
  toggleVendorStatus: (id: number) => void;
  addLayanan: (layanan: Omit<LayananItem, 'id'>) => void;
  toggleLayananStatus: (id: number) => void;
  addDesa: (desa: Omit<DesaItem, 'id'>) => void;
  updateDesa: (id: number, patch: Partial<Omit<DesaItem, 'id'>>) => void;
  updateDesaCoords: (id: number, lat: number, lng: number) => void;
  syncDesaFromDirectory: (
    entries: SidDirectoryEntry[],
    fetchedAt: string
  ) => { matched: number; imported: number; pendingAlerts: number };
  applyDomainCheckResults: (
    results: DomainCheckResult[],
    targetDesaIds?: number[]
  ) => { checked: number; active: number; pending: number };
  markWebsiteAlertRead: (alertId: string, uid: string) => void;
  markAllWebsiteAlertsRead: (uid: string) => void;
  resolveWebsiteAlert: (alertId: string) => void;
  addPeralatan: (item: Omit<PeralatanItem, 'id'>) => void;
  updatePeralatan: (id: number, patch: Partial<Omit<PeralatanItem, 'id'>>) => void;
  addBiaya: (item: Omit<BiayaItem, 'id'>) => void;
  toggleBiayaStatus: (id: number) => void;
  addWebsiteDesa: (item: Omit<WebsiteDesaItem, 'id'>) => void;
  updateWebsiteDesa: (id: number, patch: Partial<Omit<WebsiteDesaItem, 'id'>>) => void;
  addMaintenance: (item: Omit<WebsiteMaintenanceItem, 'id' | 'checklist' | 'status'>) => void;
  toggleMaintenanceCheck: (maintenanceId: number, key: keyof MaintenanceChecklist) => void;
  submitMaintenanceReport: (
    maintenanceId: number,
    reporterName: string,
    catatan?: string
  ) => { ok: boolean; error?: string };
  verifyMaintenance: (maintenanceId: number, adminName?: string, catatanVerifikasi?: string) => void;
  addJadwal: (item: Omit<JadwalKunjunganItem, 'id'>) => void;
  updateJadwalStatus: (id: number, status: JadwalKunjunganItem['status']) => void;
  completeJadwal: (id: number, completedBy: string, laporanSelesai?: string) => void;
  verifyJadwal: (id: number, adminName: string, catatanVerifikasi?: string) => void;
  payTaskAssignment: (payload: {
    sumber_tugas: 'website_maintenance' | 'jadwal_kunjungan';
    tugas_id: number;
    nominal: number;
    bank_id: number;
    tanggal?: string;
    dibayar_oleh: string;
    dibayar_oleh_role?: 'admin' | 'akunting';
    catatan?: string;
    catat_pemasukan?: {
      nominal: number;
      bank_id: number;
      keterangan?: string;
    };
  }) => { ok: boolean; error?: string; payment?: TaskPaymentItem };
  recordAccountingTaskEntry: (payload: {
    task_payment_id: number;
    jenis: 'pemasukan' | 'pengeluaran';
    nominal: number;
    bank_id: number;
    tanggal?: string;
    keterangan: string;
    dicatat_oleh: string;
  }) => { ok: boolean; error?: string };
  recordStaffMovement: (payload: {
    penerima_nama: string;
    penerima_role: 'programmer' | 'teknisi';
    desa_id?: number;
    judul_tugas?: string;
    arah: 'masuk' | 'keluar';
    kategori: 'reimburse' | 'potongan' | 'penyesuaian';
    nominal: number;
    bank_id?: number;
    tanggal?: string;
    status?: 'dibayar' | 'diproses' | 'selesai';
    diproses_oleh: string;
    diproses_oleh_role: 'admin' | 'akunting' | 'programmer' | 'teknisi';
    keterangan: string;
    catat_mutasi_bank?: boolean;
  }) => { ok: boolean; error?: string; movement?: StaffPaymentMovementItem };
  settleStaffMovement: (payload: {
    movement_id: number;
    bank_id: number;
    tanggal?: string;
    diproses_oleh: string;
    diproses_oleh_role: 'admin' | 'akunting';
    catat_mutasi_bank?: boolean;
  }) => { ok: boolean; error?: string; movement?: StaffPaymentMovementItem };
  addPromo: (promo: Omit<PromoBannerItem, 'id'>) => void;
  updatePromo: (id: number, patch: Partial<Omit<PromoBannerItem, 'id'>>) => void;
  togglePromoStatus: (id: number) => void;
  deletePromo: (id: number) => void;
  resetAllData: () => void;
  restoreSnapshot: (snapshot: SimadState) => void;
}

const SimadContext = createContext<SimadContextValue | null>(null);

const LEGACY_BANK_SALDO_BY_CODE: Record<string, number> = {
  'BRI-01': 65000000,
  'JTG-01': 42500000,
  'BCA-01': 28000000,
  'KAS-01': 6500000,
};

function hydrateSimadState(parsed: Partial<SimadState>): SimadState {
  const hydratedBanks = Array.isArray(parsed.bankList)
    ? parsed.bankList.map((b) => {
        const cleanSaldo = Math.round(Number(b.saldo_awal) || 0);
        return LEGACY_BANK_SALDO_BY_CODE[b.kode_bank] === cleanSaldo
          ? { ...b, saldo_awal: 0 }
          : { ...b, saldo_awal: cleanSaldo };
      })
    : DEFAULT_STATE.bankList;
        const hydratedMaintenance =
          Array.isArray(parsed.maintenanceList) && parsed.maintenanceList.length > 0
            ? parsed.maintenanceList
            : DEFAULT_STATE.maintenanceList;
        const hydratedJadwal =
          Array.isArray(parsed.jadwalList) && parsed.jadwalList.length > 0
            ? parsed.jadwalList
            : DEFAULT_STATE.jadwalList;
        const rawMutasi = Array.isArray(parsed.mutasiList) ? parsed.mutasiList : [];
        const seenTaskExpenseRef = new Set<string>();
        const hydratedMutasi: MutasiKasItem[] = [];
        for (const m of rawMutasi) {
          const ref = m.referensi ?? '';
          const isTaskHonorPayout =
            (ref.startsWith('PAY-MNT-') || ref.startsWith('PAY-JDW-') || ref.startsWith('RMB-PAY-')) &&
            !ref.startsWith('INC-') &&
            !/penerimaan biaya|pemasukan layanan/i.test(m.keterangan ?? '');
          const normalizedJenis: MutasiKasItem['jenis'] = isTaskHonorPayout ? 'pengeluaran' : m.jenis;
          if (isTaskHonorPayout) {
            const dedupeKey = `${ref}:pengeluaran`;
            if (seenTaskExpenseRef.has(dedupeKey)) continue;
            seenTaskExpenseRef.add(dedupeKey);
          }
          hydratedMutasi.push({
            ...m,
            jenis: normalizedJenis,
            nominal: Math.abs(Math.round(Number(m.nominal) || 0)),
          });
        }
        const rawMovements = Array.isArray(parsed.staffMovementList)
          ? parsed.staffMovementList
          : [];
        const hydratedMovements: StaffPaymentMovementItem[] = rawMovements.map((mv) => {
          const normalizedArah: 'masuk' | 'keluar' =
            mv.kategori === 'pembayaran_tugas' ? 'masuk' : mv.arah;
          const isSettledStaffClaim =
            mv.kategori === 'reimburse' &&
            normalizedArah === 'keluar' &&
            mv.status === 'selesai' &&
            (mv.diproses_oleh_role === 'programmer' || mv.diproses_oleh_role === 'teknisi');
          const isNonCashMemo = mv.bank_id == null && mv.kategori !== 'pembayaran_tugas';
          const inferredKasArah: 'masuk' | 'keluar' | 'belum_berdampak' =
            mv.status === 'diproses' || isSettledStaffClaim || isNonCashMemo
              ? 'belum_berdampak'
              : mv.kategori === 'pembayaran_tugas'
                ? 'keluar'
                : normalizedArah === 'masuk'
                  ? 'keluar'
                  : 'masuk';
          return {
            ...mv,
            arah: normalizedArah,
            arah_kas_kantor:
              isSettledStaffClaim || isNonCashMemo
                ? 'belum_berdampak'
                : mv.arah_kas_kantor ?? inferredKasArah,
            nominal: Math.abs(Math.round(Number(mv.nominal) || 0)),
          };
        });
        const cancelledTxIds = new Set(
          (Array.isArray(parsed.transaksiList) ? parsed.transaksiList : [])
            .filter((t) => t.status_transaksi === 'dibatalkan')
            .map((t) => t.id)
        );
        const hydratedPiutang: PiutangItem[] = Array.isArray(parsed.piutangList)
          ? parsed.piutangList.map((p) =>
              cancelledTxIds.has(p.transaksi_id)
                ? { ...p, sisa_piutang: 0, status: 'dibatalkan' as const, konfirmasi_bayar: undefined }
                : p
            )
          : [];
        const rawTaskPayments = Array.isArray(parsed.pembayaranTugasList)
          ? parsed.pembayaranTugasList
          : [];
        const hydratedTaskPayments: TaskPaymentItem[] = rawTaskPayments.map((p) => ({
          ...p,
          nominal: Math.abs(Math.round(Number(p.nominal) || 0)),
          arah_kas_kantor: 'keluar',
          arah_penerima: 'masuk',
        }));
        const hydratedDesa: DesaItem[] = Array.isArray(parsed.desaList)
          ? parsed.desaList
          : DEFAULT_STATE.desaList;
        const rawAlerts: WebsiteSyncAlert[] = Array.isArray(parsed.websiteSyncAlerts)
          ? parsed.websiteSyncAlerts
          : hydratedDesa
              .filter((d) => d.opendata_sync === 'pending')
              .map((d) => ({
                id: `websync-seed-${d.id}`,
                desa_id: d.id,
                nama_desa: d.nama_desa,
                kecamatan: d.kecamatan,
                domain: d.domain,
                status: 'pending' as const,
                alasan: d.sync_reason || 'Status sinkronisasi website desa masih pending dan perlu pemeriksaan.',
                created_at: d.last_checked || d.last_sync || formatLocalDateTime(),
                created_at_ms: Date.now(),
                read_by_uids: [],
                resolved: false,
                source: 'manual_status' as const,
              }));
  return {
    ...DEFAULT_STATE,
    ...parsed,
    desaList: hydratedDesa,
    websiteSyncAlerts: rawAlerts,
    piutangList: hydratedPiutang,
    bankList: hydratedBanks,
    mutasiList: hydratedMutasi,
    maintenanceList: hydratedMaintenance,
    jadwalList: hydratedJadwal,
    pembayaranTugasList: hydratedTaskPayments,
    staffMovementList: hydratedMovements,
  };
}

const KECAMATAN_CENTER_COORDS: Record<string, [number, number]> = {
  banjarmangu: [-7.3502, 109.6852],
  banjarnegara: [-7.3971, 109.6970],
  batur: [-7.2116, 109.8266],
  bawang: [-7.4074, 109.6348],
  kalibening: [-7.2454, 109.6382],
  karangkobar: [-7.2852, 109.7239],
  madukara: [-7.3588, 109.7347],
  mandiraja: [-7.4664, 109.5122],
  pagedongan: [-7.4455, 109.6939],
  pagentan: [-7.3186, 109.7867],
  pandanarum: [-7.2449, 109.5892],
  pejawaran: [-7.2564, 109.7931],
  punggelan: [-7.3358, 109.5914],
  purwanegara: [-7.4282, 109.5701],
  'purwareja klampok': [-7.4718, 109.4368],
  rakit: [-7.4191, 109.5204],
  sigaluh: [-7.3924, 109.7745],
  susukan: [-7.4581, 109.4543],
  wanadadi: [-7.3746, 109.6197],
  wanayasa: [-7.2535, 109.7405],
};

function getDeterministicDesaCoords(kecamatan: string, seedIndex: number): [number, number] {
  const key = kecamatan.toLowerCase().replace(/^kecamatan\s+/i, '').trim();
  const [baseLat, baseLng] = KECAMATAN_CENTER_COORDS[key] ?? [-7.3971, 109.6970];
  const angle = (seedIndex * 137.5 * Math.PI) / 180;
  const radius = 0.008 + (seedIndex % 7) * 0.004;
  return [
    Number((baseLat + Math.sin(angle) * radius).toFixed(5)),
    Number((baseLng + Math.cos(angle) * radius).toFixed(5)),
  ];
}

function upsertPendingWebsiteAlert(
  alerts: WebsiteSyncAlert[],
  desa: Pick<DesaItem, 'id' | 'nama_desa' | 'kecamatan' | 'domain'>,
  alasan: string,
  timestamp: string,
  source: WebsiteSyncAlert['source'],
  resetReadIfChanged = true
): WebsiteSyncAlert[] {
  const existingIdx = alerts.findIndex((a) => a.desa_id === desa.id && !a.resolved);
  const nowMs = Date.now();
  if (existingIdx >= 0) {
    const prev = alerts[existingIdx];
    const changed = prev.alasan !== alasan || prev.domain !== desa.domain;
    const updated: WebsiteSyncAlert = {
      ...prev,
      nama_desa: desa.nama_desa,
      kecamatan: desa.kecamatan,
      domain: desa.domain,
      status: 'pending',
      alasan,
      created_at: timestamp,
      created_at_ms: changed ? nowMs : prev.created_at_ms,
      read_by_uids: resetReadIfChanged ? [] : prev.read_by_uids,
      source,
    };
    const next = [...alerts];
    next.splice(existingIdx, 1);
    return [updated, ...next].slice(0, 300);
  }
  const created: WebsiteSyncAlert = {
    id: `websync-${desa.id}-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    desa_id: desa.id,
    nama_desa: desa.nama_desa,
    kecamatan: desa.kecamatan,
    domain: desa.domain,
    status: 'pending',
    alasan,
    created_at: timestamp,
    created_at_ms: nowMs,
    read_by_uids: [],
    resolved: false,
    source,
  };
  return [created, ...alerts].slice(0, 300);
}

function resolveWebsiteAlertsByDesaId(
  alerts: WebsiteSyncAlert[],
  desaId: number,
  resolvedAt: string
): WebsiteSyncAlert[] {
  let touched = false;
  const next = alerts.map((a) => {
    if (a.desa_id === desaId && !a.resolved) {
      touched = true;
      return { ...a, resolved: true, resolved_at: resolvedAt };
    }
    return a;
  });
  return touched ? next : alerts;
}

export const SimadProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<SimadState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return hydrateSimadState(JSON.parse(raw) as Partial<SimadState>);
      }
    } catch {
      // ignore storage failure
    }
    return DEFAULT_STATE;
  });

  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const clearStorageWarning = () => setStorageWarning(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      setStorageWarning(null);
    } catch {
      setStorageWarning(
        'Kapasitas penyimpanan browser penuh — perubahan terbaru data SIMAD mungkin belum tersimpan permanen.'
      );
    }
  }, [state]);

  /** Perbarui pengaturan pembayaran portal (rekening admin utama & DP default) */
  const setPengaturanPembayaran = (next: Partial<PengaturanPembayaran>) =>
    setState((s) => ({ ...s, pengaturanPembayaran: { ...s.pengaturanPembayaran, ...next } }));

  const createSale: SimadContextValue['createSale'] = (payload) => {
    const total = Math.max(
      0,
      Math.round(payload.items.reduce((acc, it) => acc + it.qty * it.harga, 0))
    );
    const paid =
      payload.metode_pembayaran === 'tunai'
        ? total
        : payload.metode_pembayaran === 'tempo'
          ? 0
          : Math.min(total, Math.max(0, Math.round(Number(payload.dp_amount) || 0)));
    const sisa = Math.max(0, total - paid);
    const nextId = Math.max(0, ...state.transaksiList.map((t) => t.id)) + 1;
    const desaObj = state.desaList.find((d) => d.id === payload.desa_id);
    const { invoiceCode: invNo, kodeDesa } = generateDesaInvoiceCode(
      state.transaksiList.map((t) => t.nomor_invoice),
      payload.desa_id,
      desaObj?.nama_desa ?? 'Desa'
    );
    const today = getTodayIso();
    const defaultDue = getOffsetDateIso(14);

    const newTx: TransaksiItem = {
      id: nextId,
      nomor_invoice: invNo,
      kode_desa: kodeDesa,
      desa_id: payload.desa_id,
      tanggal: today,
      metode_pembayaran: payload.metode_pembayaran,
      total_amount: total,
      dp_amount: paid,
      sisa_amount: sisa,
      jatuh_tempo: sisa > 0 ? payload.jatuh_tempo || defaultDue : null,
      status_transaksi: sisa === 0 ? 'selesai' : 'diproses',
      status_pembayaran: sisa === 0 ? 'lunas' : paid > 0 ? 'dp' : 'belum_bayar',
      catatan: payload.catatan,
      items: payload.items,
    };

    setState((s) => {
      const updatedProduk = s.produkList.map((p) => {
        if (p.jenis === 'layanan') return p;
        const qtyBought = payload.items
          .filter((i) => i.produk_id === p.id)
          .reduce((sum, i) => sum + i.qty, 0);
        if (qtyBought <= 0) return p;
        return { ...p, stok_tersedia: Math.max(0, p.stok_tersedia - qtyBought) };
      });

      const desaName = s.desaList.find((d) => d.id === payload.desa_id)?.nama_desa ?? 'Desa';
      const skipAmt = Math.max(0, Math.round(Number(payload.skipMutasiAmount) || 0));
      const mutasiPaid = Math.max(0, paid - skipAmt);
      const updatedMutasi =
        mutasiPaid > 0
          ? [
              {
                id: Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1,
                bank_id: resolveValidBankId(s.bankList, payload.bank_id),
                tanggal: today,
                jenis: 'pemasukan' as const,
                nominal: mutasiPaid,
                keterangan: `Pembayaran ${invNo} (${desaName})`,
                referensi: invNo,
              },
              ...s.mutasiList,
            ]
          : s.mutasiList;

      const updatedPiutang =
        sisa > 0
          ? [
              {
                id: Math.max(0, ...s.piutangList.map((p) => p.id)) + 1,
                transaksi_id: nextId,
                nomor_invoice: invNo,
                desa_id: payload.desa_id,
                jumlah_awal: sisa,
                sisa_piutang: sisa,
                tanggal_jatuh_tempo: payload.jatuh_tempo || defaultDue,
                status: 'belum_lunas' as const,
              },
              ...s.piutangList,
            ]
          : s.piutangList;

      return {
        ...s,
        produkList: updatedProduk,
        transaksiList: [newTx, ...s.transaksiList],
        mutasiList: updatedMutasi,
        piutangList: updatedPiutang,
      };
    });

    return newTx;
  };

  const cancelSale = (id: number) => {
    const today = getTodayIso();
    setState((s) => {
      const target = s.transaksiList.find((t) => t.id === id);
      if (!target || target.status_transaksi === 'dibatalkan') return s;

      // Kembalikan stok barang fisik yang sebelumnya terpotong
      const restoredProduk = s.produkList.map((p) => {
        if (p.jenis === 'layanan') return p;
        const qtyReturned = target.items
          .filter((it) => it.produk_id === p.id)
          .reduce((sum, it) => sum + it.qty, 0);
        if (qtyReturned <= 0) return p;
        return { ...p, stok_tersedia: p.stok_tersedia + qtyReturned };
      });

      // Tandai piutang terkait sebagai dibatalkan & bersihkan pengajuan verifikasi tertunda
      // agar tidak pernah terhitung sebagai "Lunas / Sudah Dibayar" di KPI maupun laporan
      const updatedPiutang = s.piutangList.map((p) =>
        p.transaksi_id === id
          ? { ...p, sisa_piutang: 0, status: 'dibatalkan' as const, konfirmasi_bayar: undefined }
          : p
      );

      // Jika sudah ada dana masuk (tunai/DP/cicilan), catat mutasi pengembalian dana (refund) satu kali
      let updatedMutasi = s.mutasiList;
      const refundAmount = Math.max(0, Math.round(Number(target.dp_amount) || 0));
      const refundRef = `REFUND-${target.nomor_invoice}`;
      const alreadyRefunded = s.mutasiList.some(
        (m) =>
          m.jenis === 'pengeluaran' &&
          (m.referensi === refundRef ||
            (m.referensi === target.nomor_invoice && /refund pembatalan/i.test(m.keterangan)))
      );
      if (refundAmount > 0 && !alreadyRefunded) {
        const origMutasi = s.mutasiList.find(
          (m) =>
            m.jenis === 'pemasukan' &&
            (m.referensi === target.nomor_invoice || m.keterangan.includes(target.nomor_invoice))
        );
        const refundBankId = resolveValidBankId(s.bankList, origMutasi?.bank_id);
        const desaName = s.desaList.find((d) => d.id === target.desa_id)?.nama_desa ?? 'Desa';
        updatedMutasi = [
          {
            id: Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1,
            bank_id: refundBankId,
            tanggal: today,
            jenis: 'pengeluaran',
            nominal: refundAmount,
            keterangan: `Refund pembatalan ${target.nomor_invoice} (${desaName})`,
            referensi: refundRef,
          },
          ...s.mutasiList,
        ];
      }

      return {
        ...s,
        produkList: restoredProduk,
        piutangList: updatedPiutang,
        mutasiList: updatedMutasi,
        transaksiList: s.transaksiList.map((t) =>
          t.id === id ? { ...t, status_transaksi: 'dibatalkan', sisa_amount: 0 } : t
        ),
      };
    });
  };

  const payPiutang: SimadContextValue['payPiutang'] = (piutangId, amount, bankId, meta) => {
    const nowIso = new Date().toISOString();
    const today = getTodayIso();
    const cleanAmount = Math.round(Number(amount) || 0);
    if (cleanAmount <= 0) return;
    setState((s) => {
      const target = s.piutangList.find((p) => p.id === piutangId);
      if (!target || target.status !== 'belum_lunas') return s;
      const payAmt = Math.min(cleanAmount, Math.max(0, Math.round(target.sisa_piutang)));
      if (payAmt <= 0) return s;
      const newSisa = Math.max(0, Math.round(target.sisa_piutang) - payAmt);
      const validBankId = resolveValidBankId(s.bankList, bankId);
      const desaName = s.desaList.find((d) => d.id === target.desa_id)?.nama_desa ?? 'Desa';

      const logEntry: PiutangPengajuanBayar | null = meta
        ? {
            id: Date.now(),
            tanggal_iso: nowIso,
            nominal: payAmt,
            bank_tujuan_id: validBankId,
            pengirim_bank: meta.pengirim_bank?.trim() || 'Transfer Bank',
            pengirim_atas_nama: meta.pengirim_atas_nama?.trim() || desaName,
            referensi_transfer: meta.referensi_transfer?.trim() || target.nomor_invoice,
            catatan: meta.catatan?.trim() || undefined,
            oleh_user: meta.pengirim_atas_nama?.trim() || desaName,
            status: 'disetujui',
            diverifikasi_oleh: meta.admin_name || 'Administrator',
            diverifikasi_iso: nowIso,
            catatan_admin:
              newSisa === 0
                ? 'Pelunasan tagihan terverifikasi lunas.'
                : `Verifikasi sementara cicilan (${formatRupiah(payAmt)}). Sisa: ${formatRupiah(newSisa)}.`,
          }
        : null;

      return {
        ...s,
        piutangList: s.piutangList.map((p) =>
          p.id === piutangId
            ? {
                ...p,
                sisa_piutang: newSisa,
                status: newSisa === 0 ? 'lunas' : 'belum_lunas',
                ...(newSisa === 0 ? { konfirmasi_bayar: undefined } : {}),
                ...(logEntry ? { riwayat_bayar: [logEntry, ...(p.riwayat_bayar ?? [])] } : {}),
              }
            : p
        ),
        transaksiList: s.transaksiList.map((t) => {
          if (t.id !== target.transaksi_id || t.status_transaksi === 'dibatalkan') return t;
          const nextSisaTx = Math.min(t.total_amount, newSisa);
          const nextDpTx = Math.max(0, t.total_amount - nextSisaTx);
          return {
            ...t,
            dp_amount: nextDpTx,
            sisa_amount: nextSisaTx,
            status_pembayaran: nextSisaTx === 0 ? 'lunas' : nextDpTx > 0 ? 'dp' : 'belum_bayar',
            status_transaksi: nextSisaTx === 0 ? 'selesai' : t.status_transaksi,
          };
        }),
        mutasiList: [
          {
            id: Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1,
            bank_id: validBankId,
            tanggal: today,
            jenis: 'pemasukan',
            nominal: payAmt,
            keterangan: `${newSisa === 0 ? 'Pelunasan' : 'Cicilan'} piutang ${target.nomor_invoice} (${desaName})`,
            referensi: meta?.referensi_transfer?.trim() || target.nomor_invoice,
          },
          ...s.mutasiList,
        ],
      };
    });
  };

  const submitPiutangPaymentByDesa: SimadContextValue['submitPiutangPaymentByDesa'] = (
    piutangId,
    payload
  ) => {
    const target = state.piutangList.find((p) => p.id === piutangId);
    if (!target || target.status !== 'belum_lunas' || target.sisa_piutang <= 0) {
      return { ok: false, error: 'Tagihan piutang tidak ditemukan, sudah lunas, atau telah dibatalkan.' };
    }
    if (target.konfirmasi_bayar?.status === 'menunggu_verifikasi') {
      return { ok: false, error: 'Pembayaran sebelumnya masih menunggu verifikasi Admin.' };
    }
    const nominal = Math.min(target.sisa_piutang, Math.max(0, Math.round(payload.nominal)));
    if (nominal <= 0) {
      return { ok: false, error: 'Nominal pembayaran harus lebih dari Rp 0.' };
    }
    if (!payload.pengirim_bank.trim()) {
      return { ok: false, error: 'Bank pengirim desa wajib dipilih.' };
    }
    if (!payload.pengirim_atas_nama.trim()) {
      return { ok: false, error: 'Nama pemilik rekening pengirim wajib diisi.' };
    }
    if (!payload.referensi_transfer?.trim()) {
      return { ok: false, error: 'Nomor referensi / jam transfer wajib diisi.' };
    }
    if (!payload.bukti_data_url) {
      return { ok: false, error: 'Lampiran foto/screenshot bukti transfer wajib diunggah.' };
    }

    const pengajuan: PiutangPengajuanBayar = {
      id: Date.now(),
      tanggal_iso: new Date().toISOString(),
      nominal,
      bank_tujuan_id: payload.bank_tujuan_id,
      pengirim_bank: payload.pengirim_bank.trim(),
      pengirim_atas_nama: payload.pengirim_atas_nama.trim(),
      referensi_transfer: payload.referensi_transfer.trim(),
      catatan: payload.catatan?.trim() || undefined,
      bukti_data_url: payload.bukti_data_url,
      bukti_file_name: payload.bukti_file_name || undefined,
      oleh_user: payload.oleh_user,
      status: 'menunggu_verifikasi',
    };

    setState((s) => ({
      ...s,
      piutangList: s.piutangList.map((p) =>
        p.id === piutangId ? { ...p, konfirmasi_bayar: pengajuan } : p
      ),
    }));
    return { ok: true };
  };

  const verifyPiutangPayment: SimadContextValue['verifyPiutangPayment'] = (
    piutangId,
    hasil,
    adminName,
    catatanAdmin
  ) => {
    const target = state.piutangList.find((p) => p.id === piutangId);
    const pending = target?.konfirmasi_bayar;
    if (!target || target.status !== 'belum_lunas' || !pending || pending.status !== 'menunggu_verifikasi') {
      return { ok: false, error: 'Tidak ada pengajuan pembayaran desa yang menunggu verifikasi.' };
    }

    const nowIso = new Date().toISOString();
    const today = getTodayIso();

    if (hasil === 'ditolak') {
      const rejectedEntry: PiutangPengajuanBayar = {
        ...pending,
        status: 'ditolak',
        diverifikasi_oleh: adminName,
        diverifikasi_iso: nowIso,
        catatan_admin: catatanAdmin?.trim() || 'Bukti atau nominal transfer belum sesuai mutasi rekening.',
      };
      setState((s) => ({
        ...s,
        piutangList: s.piutangList.map((p) =>
          p.id === piutangId
            ? {
                ...p,
                konfirmasi_bayar: rejectedEntry,
                riwayat_bayar: [rejectedEntry, ...(p.riwayat_bayar ?? [])],
              }
            : p
        ),
      }));
      return { ok: true, payAmt: 0, newSisa: target.sisa_piutang };
    }

    const payAmt = Math.min(pending.nominal, target.sisa_piutang);
    const newSisa = Math.max(0, target.sisa_piutang - payAmt);
    const approvedEntry: PiutangPengajuanBayar = {
      ...pending,
      nominal: payAmt,
      status: 'disetujui',
      diverifikasi_oleh: adminName,
      diverifikasi_iso: nowIso,
      catatan_admin:
        catatanAdmin?.trim() ||
        (newSisa === 0
          ? 'Pelunasan piutang desa terverifikasi lunas masuk kas.'
          : `Verifikasi sementara cicilan ${formatRupiah(payAmt)} — sisa hutang ${formatRupiah(newSisa)}.`),
    };

    setState((s) => {
      const liveTarget = s.piutangList.find((p) => p.id === piutangId);
      const livePending = liveTarget?.konfirmasi_bayar;
      if (
        !liveTarget ||
        liveTarget.status !== 'belum_lunas' ||
        !livePending ||
        livePending.status !== 'menunggu_verifikasi' ||
        livePending.id !== pending.id
      ) {
        return s;
      }
      const livePayAmt = Math.min(Math.round(livePending.nominal), Math.max(0, Math.round(liveTarget.sisa_piutang)));
      if (livePayAmt <= 0) return s;
      const liveNewSisa = Math.max(0, Math.round(liveTarget.sisa_piutang) - livePayAmt);
      const validBankId = resolveValidBankId(s.bankList, livePending.bank_tujuan_id);
      const desaName = s.desaList.find((d) => d.id === liveTarget.desa_id)?.nama_desa ?? 'Desa';
      const liveApproved: PiutangPengajuanBayar = {
        ...approvedEntry,
        bank_tujuan_id: validBankId,
        nominal: livePayAmt,
      };
      return {
        ...s,
        piutangList: s.piutangList.map((p) =>
          p.id === piutangId
            ? {
                ...p,
                sisa_piutang: liveNewSisa,
                status: liveNewSisa === 0 ? 'lunas' : 'belum_lunas',
                konfirmasi_bayar: undefined,
                riwayat_bayar: [liveApproved, ...(p.riwayat_bayar ?? [])],
              }
            : p
        ),
        transaksiList: s.transaksiList.map((t) => {
          if (t.id !== liveTarget.transaksi_id || t.status_transaksi === 'dibatalkan') return t;
          const nextSisaTx = Math.min(t.total_amount, liveNewSisa);
          const nextDpTx = Math.max(0, t.total_amount - nextSisaTx);
          return {
            ...t,
            dp_amount: nextDpTx,
            sisa_amount: nextSisaTx,
            status_pembayaran: nextSisaTx === 0 ? 'lunas' : nextDpTx > 0 ? 'dp' : 'belum_bayar',
            status_transaksi: nextSisaTx === 0 ? 'selesai' : t.status_transaksi,
          };
        }),
        mutasiList: [
          {
            id: Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1,
            bank_id: validBankId,
            tanggal: today,
            jenis: 'pemasukan',
            nominal: livePayAmt,
            keterangan: `${liveNewSisa === 0 ? 'Pelunasan' : 'Verifikasi sementara cicilan'} piutang desa ${liveTarget.nomor_invoice} (${desaName} · ${adminName})`,
            referensi: livePending.referensi_transfer || liveTarget.nomor_invoice,
          },
          ...s.mutasiList,
        ],
      };
    });
    return { ok: true, payAmt, newSisa };
  };

  const createPurchase: SimadContextValue['createPurchase'] = (payload) => {
    const today = getTodayIso();
    const cleanItems = payload.items.map((it) => ({
      ...it,
      qty: Math.max(1, Math.round(Number(it.qty) || 1)),
      harga: Math.max(0, Math.round(Number(it.harga) || 0)),
      qty_diterima: 0,
      qty_rusak: 0,
    }));
    const total = cleanItems.reduce((sum, it) => sum + it.qty * it.harga, 0);
    const nextId = Math.max(0, ...state.pembelianList.map((p) => p.id)) + 1;
    const poNo = `PO-${getCurrentYear()}-${String(nextId).padStart(3, '0')}`;
    const previewBankId =
      payload.status_pembayaran === 'lunas'
        ? resolveValidBankId(state.bankList, payload.bank_id)
        : undefined;
    const newPo: PembelianItem = {
      id: nextId,
      nomor_po: poNo,
      vendor_id: payload.vendor_id,
      tanggal_po: today,
      total_amount: total,
      status_pembayaran: payload.status_pembayaran,
      ...(payload.status_pembayaran === 'lunas'
        ? { payment_bank_id: previewBankId, payment_date: today }
        : {}),
      status_penerimaan: 'menunggu',
      catatan: payload.catatan,
      items: cleanItems,
      riwayat_penerimaan: [],
    };

    setState((s) => {
      const validBankId = resolveValidBankId(s.bankList, payload.bank_id);
      const hasPoMutasi = s.mutasiList.some(
        (m) => m.referensi === poNo && m.jenis === 'pengeluaran'
      );
      const vendorName = s.vendorList.find((v) => v.id === payload.vendor_id)?.nama_vendor ?? 'Vendor';
      const storedPo: PembelianItem =
        payload.status_pembayaran === 'lunas'
          ? { ...newPo, payment_bank_id: validBankId, payment_date: today }
          : newPo;

      return {
        ...s,
        pembelianList: [storedPo, ...s.pembelianList],
        mutasiList:
          payload.status_pembayaran === 'lunas' && total > 0 && !hasPoMutasi
            ? [
                {
                  id: Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1,
                  bank_id: validBankId,
                  tanggal: today,
                  jenis: 'pengeluaran',
                  nominal: total,
                  keterangan: `Pembelian lunas ${poNo} (${vendorName})`,
                  referensi: poNo,
                },
                ...s.mutasiList,
              ]
            : s.mutasiList,
      };
    });

    return newPo;
  };

  const receivePurchase: SimadContextValue['receivePurchase'] = (pembelianId, payload) => {
    const poCurrent = state.pembelianList.find((p) => p.id === pembelianId);
    if (!poCurrent || poCurrent.status_penerimaan === 'diterima') {
      return { ok: false, error: 'PO tidak ditemukan atau seluruh barang sudah selesai diterima.' };
    }

    const today = payload?.tanggal?.trim() || getTodayIso();
    const suratJalan =
      payload?.nomor_surat_jalan?.trim() || `SJ-${poCurrent.nomor_po}-${(poCurrent.riwayat_penerimaan?.length ?? 0) + 1}`;
    const petugas = payload?.petugas?.trim() || 'Admin Gudang';
    const catatan = payload?.catatan?.trim() || 'Penerimaan barang vendor lolos pemeriksaan QC gudang.';

    // Hitung delta penerimaan tiap item
    const deltas = poCurrent.items.map((item) => {
      const alreadyProcessed = (item.qty_diterima ?? 0) + (item.qty_rusak ?? 0);
      const remaining = Math.max(0, item.qty - alreadyProcessed);
      const inputRow = payload?.items?.find((x) => x.produk_id === item.produk_id);
      const good = payload?.items
        ? Math.min(remaining, Math.max(0, Math.round(inputRow?.qty_diterima ?? 0)))
        : remaining;
      const maxDamaged = Math.max(0, remaining - good);
      const damaged = payload?.items
        ? Math.min(maxDamaged, Math.max(0, Math.round(inputRow?.qty_rusak ?? 0)))
        : 0;
      return {
        produk_id: item.produk_id,
        nama_produk: item.nama_produk,
        qty_diterima: good,
        qty_rusak: damaged,
      };
    });

    const totalDelta = deltas.reduce((sum, d) => sum + d.qty_diterima + d.qty_rusak, 0);
    if (totalDelta <= 0) {
      return {
        ok: false,
        error: 'Masukkan minimal 1 unit barang diterima baik atau rusak/retur untuk diproses.',
      };
    }

    setState((s) => {
      const po = s.pembelianList.find((p) => p.id === pembelianId);
      if (!po || po.status_penerimaan === 'diterima') return s;

      const updatedProduk = s.produkList.map((prod) => {
        const qtyGoodAdded = deltas
          .filter((d) => d.produk_id === prod.id)
          .reduce((sum, d) => sum + d.qty_diterima, 0);
        if (qtyGoodAdded <= 0) return prod;
        return { ...prod, stok_tersedia: prod.stok_tersedia + qtyGoodAdded };
      });

      const updatedItems = po.items.map((item) => {
        const delta = deltas.find((d) => d.produk_id === item.produk_id);
        if (!delta) return item;
        return {
          ...item,
          qty_diterima: (item.qty_diterima ?? 0) + delta.qty_diterima,
          qty_rusak: (item.qty_rusak ?? 0) + delta.qty_rusak,
        };
      });

      const allComplete = updatedItems.every(
        (it) => (it.qty_diterima ?? 0) + (it.qty_rusak ?? 0) >= it.qty
      );
      const anyProcessed = updatedItems.some(
        (it) => (it.qty_diterima ?? 0) + (it.qty_rusak ?? 0) > 0
      );
      const nextStatus: PembelianItem['status_penerimaan'] = allComplete
        ? 'diterima'
        : anyProcessed
          ? 'sebagian'
          : 'menunggu';

      const newLog: PenerimaanLogItem = {
        id: Math.max(0, ...(po.riwayat_penerimaan ?? []).map((r) => r.id)) + 1,
        tanggal: today,
        nomor_surat_jalan: suratJalan,
        petugas,
        catatan,
        items: deltas.filter((d) => d.qty_diterima > 0 || d.qty_rusak > 0),
      };

      return {
        ...s,
        produkList: updatedProduk,
        pembelianList: s.pembelianList.map((p) =>
          p.id === pembelianId
            ? {
                ...p,
                status_penerimaan: nextStatus,
                items: updatedItems,
                riwayat_penerimaan: [newLog, ...(p.riwayat_penerimaan ?? [])],
              }
            : p
        ),
      };
    });

    return { ok: true };
  };

  const markPurchasePaid = (pembelianId: number, bankId?: number) => {
    const today = getTodayIso();
    setState((s) => {
      const po = s.pembelianList.find((p) => p.id === pembelianId);
      if (!po || po.status_pembayaran === 'lunas') return s;
      const validBankId = resolveValidBankId(s.bankList, bankId);
      const amount = Math.max(0, Math.round(Number(po.total_amount) || 0));
      const hasPoMutasi = s.mutasiList.some(
        (m) => m.referensi === po.nomor_po && m.jenis === 'pengeluaran'
      );
      const vendorName = s.vendorList.find((v) => v.id === po.vendor_id)?.nama_vendor ?? 'Vendor';
      return {
        ...s,
        pembelianList: s.pembelianList.map((p) =>
          p.id === pembelianId
            ? { ...p, status_pembayaran: 'lunas', payment_bank_id: validBankId, payment_date: today }
            : p
        ),
        mutasiList:
          amount > 0 && !hasPoMutasi
            ? [
                {
                  id: Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1,
                  bank_id: validBankId,
                  tanggal: today,
                  jenis: 'pengeluaran',
                  nominal: amount,
                  keterangan: `Pelunasan ${po.nomor_po} (${vendorName})`,
                  referensi: po.nomor_po,
                },
                ...s.mutasiList,
              ]
            : s.mutasiList,
      };
    });
  };

  const addBank = (bank: Omit<BankItem, 'id'>) =>
    setState((s) => ({
      ...s,
      bankList: [
        ...s.bankList,
        {
          ...bank,
          saldo_awal: Math.max(0, Math.round(Number(bank.saldo_awal) || 0)),
          id: Math.max(0, ...s.bankList.map((b) => b.id)) + 1,
        },
      ],
    }));

  const toggleBankStatus = (id: number) =>
    setState((s) => ({
      ...s,
      bankList: s.bankList.map((b) =>
        b.id === id ? { ...b, status: b.status === 'aktif' ? 'nonaktif' : 'aktif' } : b
      ),
    }));

  const addMutasi = (mutasi: Omit<MutasiKasItem, 'id'>) => {
    const cleanNominal = Math.abs(Math.round(Number(mutasi.nominal) || 0));
    if (cleanNominal <= 0) return;
    setState((s) => ({
      ...s,
      mutasiList: [
        {
          ...mutasi,
          nominal: cleanNominal,
          bank_id: resolveValidBankId(s.bankList, mutasi.bank_id),
          id: Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1,
        },
        ...s.mutasiList,
      ],
    }));
  };

  const addProduk = (produk: Omit<ProdukItem, 'id'>) =>
    setState((s) => ({
      ...s,
      produkList: [{ ...produk, id: Math.max(0, ...s.produkList.map((p) => p.id)) + 1 }, ...s.produkList],
    }));

  const updateProdukStok = (id: number, stok: number) =>
    setState((s) => ({
      ...s,
      produkList: s.produkList.map((p) => (p.id === id ? { ...p, stok_tersedia: Math.max(0, stok) } : p)),
    }));

  const updateProduk = (id: number, patch: Partial<Omit<ProdukItem, 'id'>>) =>
    setState((s) => ({
      ...s,
      produkList: s.produkList.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));

  const toggleProdukStatus = (id: number) =>
    setState((s) => ({
      ...s,
      produkList: s.produkList.map((p) =>
        p.id === id ? { ...p, status: p.status === 'aktif' ? 'nonaktif' : 'aktif' } : p
      ),
    }));

  const addKategori = (kat: Omit<KategoriItem, 'id'>) =>
    setState((s) => ({
      ...s,
      kategoriList: [...s.kategoriList, { ...kat, id: Math.max(0, ...s.kategoriList.map((k) => k.id)) + 1 }],
    }));

  const toggleKategoriStatus = (id: number) =>
    setState((s) => ({
      ...s,
      kategoriList: s.kategoriList.map((k) =>
        k.id === id ? { ...k, status: k.status === 'aktif' ? 'nonaktif' : 'aktif' } : k
      ),
    }));

  const recordStockOpname = (produkId: number, stokFisik: number, catatan: string) => {
    const today = getTodayIso();
    setState((s) => {
      const prod = s.produkList.find((p) => p.id === produkId);
      if (!prod) return s;
      const selisih = stokFisik - prod.stok_tersedia;
      return {
        ...s,
        produkList: s.produkList.map((p) =>
          p.id === produkId ? { ...p, stok_tersedia: stokFisik } : p
        ),
        opnameLogs: [
          {
            id: Math.max(0, ...s.opnameLogs.map((l) => l.id)) + 1,
            produk_id: produkId,
            tanggal: today,
            stok_sistem: prod.stok_tersedia,
            stok_fisik: stokFisik,
            selisih,
            catatan,
          },
          ...s.opnameLogs,
        ],
      };
    });
  };

  const addVendor = (vendor: Omit<VendorItem, 'id'>) =>
    setState((s) => ({
      ...s,
      vendorList: [{ ...vendor, id: Math.max(0, ...s.vendorList.map((v) => v.id)) + 1 }, ...s.vendorList],
    }));

  const toggleVendorStatus = (id: number) =>
    setState((s) => ({
      ...s,
      vendorList: s.vendorList.map((v) =>
        v.id === id ? { ...v, status: v.status === 'aktif' ? 'nonaktif' : 'aktif' } : v
      ),
    }));

  const addLayanan = (layanan: Omit<LayananItem, 'id'>) =>
    setState((s) => ({
      ...s,
      layananList: [{ ...layanan, id: Math.max(0, ...s.layananList.map((l) => l.id)) + 1 }, ...s.layananList],
    }));

  const toggleLayananStatus = (id: number) =>
    setState((s) => ({
      ...s,
      layananList: s.layananList.map((l) =>
        l.id === id ? { ...l, status: l.status === 'aktif' ? 'nonaktif' : 'aktif' } : l
      ),
    }));

  const addDesa = (desa: Omit<DesaItem, 'id'>) =>
    setState((s) => ({
      ...s,
      desaList: [{ ...desa, id: Math.max(0, ...s.desaList.map((d) => d.id)) + 1 }, ...s.desaList],
    }));

  const updateDesa = (id: number, patch: Partial<Omit<DesaItem, 'id'>>) =>
    setState((s) => {
      const target = s.desaList.find((d) => d.id === id);
      const nowLabel = formatLocalDateTime();
      let nextAlerts = s.websiteSyncAlerts;
      const updatedDesaList = s.desaList.map((d) => (d.id === id ? { ...d, ...patch } : d));

      if (target && patch.opendata_sync !== undefined) {
        const merged = { ...target, ...patch };
        if (patch.opendata_sync === 'pending') {
          const reason =
            patch.sync_reason ||
            target.sync_reason ||
            'Status website desa ditandai Pending / tidak sinkron dan perlu dicek Programmer.';
          nextAlerts = upsertPendingWebsiteAlert(
            nextAlerts,
            merged,
            reason,
            patch.last_checked || patch.last_sync || nowLabel,
            'manual_status',
            true
          );
        } else if (patch.opendata_sync === 'sinkron') {
          nextAlerts = resolveWebsiteAlertsByDesaId(nextAlerts, id, nowLabel);
        }
      }

      return {
        ...s,
        desaList: updatedDesaList,
        websiteSyncAlerts: nextAlerts,
        ...(patch.domain !== undefined
          ? {
              websiteDesaList: s.websiteDesaList.map((w) =>
                w.desa_id === id ? { ...w, domain: patch.domain! } : w
              ),
            }
          : {}),
      };
    });

  const updateDesaCoords = (id: number, lat: number, lng: number) =>
    setState((s) => ({
      ...s,
      desaList: s.desaList.map((d) => (d.id === id ? { ...d, latitude: lat, longitude: lng } : d)),
    }));

  const syncDesaFromDirectory = (
    entries: SidDirectoryEntry[],
    fetchedAt: string
  ): { matched: number; imported: number; pendingAlerts: number } => {
    const timestamp = fetchedAt || formatLocalDateTime();
    let matched = 0;
    let imported = 0;
    let pendingAlerts = 0;

    const existingIndexByKey = new Map<string, number>();
    state.desaList.forEach((d, idx) => {
      existingIndexByKey.set(normalizeDesaMatchKey(d.nama_desa, d.kecamatan), idx);
    });

    const nextDesaList = [...state.desaList];
    const domainByDesaId = new Map<number, string>();
    let nextAlerts = [...state.websiteSyncAlerts];
    let maxId = nextDesaList.reduce((acc, d) => Math.max(acc, d.id), 0);

    entries.forEach((entry, idx) => {
      const key = normalizeDesaMatchKey(entry.nama_desa, entry.kecamatan);
      const existingIdx = existingIndexByKey.get(key);
      const hasDomain = Boolean(entry.domain);
      const derivedSync: DesaItem['opendata_sync'] = !hasDomain
        ? 'belum'
        : entry.database_status === 'sudah'
          ? 'sinkron'
          : 'pending';
      const derivedReason = !hasDomain
        ? 'Website desa belum terdaftar di direktori SID.'
        : entry.database_status === 'sudah'
          ? 'Terdaftar di direktori SID dengan database tersedia.'
          : 'Website terdaftar di direktori SID, namun database/sinkronisasi belum tersedia.';
      const lastSyncLabel = entry.cek_terakhir || (hasDomain ? timestamp : 'Belum Sinkron');

      if (existingIdx !== undefined) {
        matched++;
        const prev = nextDesaList[existingIdx];
        // Keep previously detected offline/error pending state when directory itself only confirms listing
        const keepLiveOfflinePending =
          prev.opendata_sync === 'pending' &&
          prev.domain_http_status !== undefined &&
          normalizeDomainHost(prev.domain) === normalizeDomainHost(entry.domain) &&
          prev.sync_reason &&
          !/database\/sinkronisasi belum tersedia/i.test(prev.sync_reason);

        const resolvedSync: DesaItem['opendata_sync'] = keepLiveOfflinePending
          ? 'pending'
          : derivedSync;
        const resolvedReason = keepLiveOfflinePending ? prev.sync_reason : derivedReason;
        const resolvedDomain = entry.domain || prev.domain;

        const updated: DesaItem = {
          ...prev,
          nama_desa: entry.nama_desa || prev.nama_desa,
          kecamatan: entry.kecamatan || prev.kecamatan,
          domain: resolvedDomain,
          opendata_sync: resolvedSync,
          last_sync: lastSyncLabel,
          last_checked: prev.last_checked || entry.cek_terakhir || timestamp,
          sync_reason: resolvedReason,
          penduduk_label: entry.penduduk_label,
          sid_db_status: entry.database_status,
          sid_developer: entry.developer,
          sid_stars: entry.stars,
          sid_synced_from_directory: true,
        };
        nextDesaList[existingIdx] = updated;
        if (resolvedDomain && resolvedDomain !== prev.domain) {
          domainByDesaId.set(updated.id, resolvedDomain);
        }
        if (resolvedSync === 'pending') {
          pendingAlerts++;
          nextAlerts = upsertPendingWebsiteAlert(
            nextAlerts,
            updated,
            resolvedReason || derivedReason,
            timestamp,
            'directory_sync',
            prev.opendata_sync !== 'pending'
          );
        } else if (resolvedSync === 'sinkron') {
          nextAlerts = resolveWebsiteAlertsByDesaId(nextAlerts, updated.id, timestamp);
        }
      } else {
        imported++;
        maxId++;
        const [lat, lng] = getDeterministicDesaCoords(entry.kecamatan, idx + 1);
        const created: DesaItem = {
          id: maxId,
          nama_desa: entry.nama_desa,
          alamat: `Balai ${entry.nama_desa}, Kec. ${entry.kecamatan}`,
          kecamatan: entry.kecamatan,
          kabupaten: 'Banjarnegara',
          provinsi: 'Jawa Tengah',
          latitude: lat,
          longitude: lng,
          nama_kepala_desa: '-',
          no_hp_kepala_desa: '-',
          nama_admin_it: '-',
          email_desa: entry.domain ? `pemdes@${entry.domain}` : '-',
          domain: entry.domain,
          limit_kredit: 0,
          status: 'aktif',
          opendata_sync: derivedSync,
          last_sync: lastSyncLabel,
          last_checked: entry.cek_terakhir || timestamp,
          sync_reason: derivedReason,
          penduduk_label: entry.penduduk_label,
          sid_db_status: entry.database_status,
          sid_developer: entry.developer,
          sid_stars: entry.stars,
          sid_synced_from_directory: true,
        };
        nextDesaList.push(created);
        existingIndexByKey.set(key, nextDesaList.length - 1);
        if (derivedSync === 'pending') {
          pendingAlerts++;
          nextAlerts = upsertPendingWebsiteAlert(
            nextAlerts,
            created,
            derivedReason,
            timestamp,
            'directory_sync',
            false
          );
        }
      }
    });

    setState((s) => ({
      ...s,
      desaList: nextDesaList,
      websiteSyncAlerts: nextAlerts,
      sidDirectoryLastSyncedAt: timestamp,
      websiteDesaList:
        domainByDesaId.size > 0
          ? s.websiteDesaList.map((w) =>
              domainByDesaId.has(w.desa_id) ? { ...w, domain: domainByDesaId.get(w.desa_id)! } : w
            )
          : s.websiteDesaList,
    }));

    return { matched, imported, pendingAlerts };
  };

  const applyDomainCheckResults = (
    results: DomainCheckResult[],
    targetDesaIds?: number[]
  ): { checked: number; active: number; pending: number } => {
    const byHost = new Map<string, DomainCheckResult>();
    for (const r of results) {
      const host = normalizeDomainHost(r.domain);
      if (host) byHost.set(host, r);
    }
    const targetSet = targetDesaIds ? new Set(targetDesaIds) : null;
    let checked = 0;
    let active = 0;
    let pending = 0;

    setState((s) => {
      let nextAlerts = [...s.websiteSyncAlerts];
      const nextDesaList = s.desaList.map((d) => {
        if (targetSet && !targetSet.has(d.id)) return d;
        const host = normalizeDomainHost(d.domain);
        const match = host ? byHost.get(host) : undefined;
        if (!match) return d;

        checked++;
        const ts = match.checkedAt || formatLocalDateTime();
        if (match.reachable) {
          active++;
          nextAlerts = resolveWebsiteAlertsByDesaId(nextAlerts, d.id, ts);
          return {
            ...d,
            opendata_sync: 'sinkron' as const,
            last_sync: ts,
            last_checked: ts,
            domain_http_status: match.httpStatus,
            sync_reason: match.reason,
          };
        }
        pending++;
        const nextStatus: DesaItem['opendata_sync'] = host ? 'pending' : 'belum';
        if (nextStatus === 'pending') {
          nextAlerts = upsertPendingWebsiteAlert(
            nextAlerts,
            d,
            match.reason,
            ts,
            'domain_check',
            true
          );
        }
        return {
          ...d,
          opendata_sync: nextStatus,
          last_sync: ts,
          last_checked: ts,
          domain_http_status: match.httpStatus,
          sync_reason: match.reason,
        };
      });

      return {
        ...s,
        desaList: nextDesaList,
        websiteSyncAlerts: nextAlerts,
      };
    });

    // Compute accurate synchronous summary against current snapshot
    let syncChecked = 0;
    let syncActive = 0;
    let syncPending = 0;
    state.desaList.forEach((d) => {
      if (targetSet && !targetSet.has(d.id)) return;
      const host = normalizeDomainHost(d.domain);
      const match = host ? byHost.get(host) : undefined;
      if (!match) return;
      syncChecked++;
      if (match.reachable) syncActive++;
      else syncPending++;
    });
    return {
      checked: syncChecked || checked,
      active: syncActive || active,
      pending: syncPending || pending,
    };
  };

  const markWebsiteAlertRead = (alertId: string, uid: string) => {
    if (!uid) return;
    setState((s) => ({
      ...s,
      websiteSyncAlerts: s.websiteSyncAlerts.map((a) =>
        a.id === alertId && !a.read_by_uids.includes(uid)
          ? { ...a, read_by_uids: [...a.read_by_uids, uid] }
          : a
      ),
    }));
  };

  const markAllWebsiteAlertsRead = (uid: string) => {
    if (!uid) return;
    setState((s) => ({
      ...s,
      websiteSyncAlerts: s.websiteSyncAlerts.map((a) =>
        !a.read_by_uids.includes(uid) ? { ...a, read_by_uids: [...a.read_by_uids, uid] } : a
      ),
    }));
  };

  const resolveWebsiteAlert = (alertId: string) => {
    const nowLabel = formatLocalDateTime();
    setState((s) => ({
      ...s,
      websiteSyncAlerts: s.websiteSyncAlerts.map((a) =>
        a.id === alertId ? { ...a, resolved: true, resolved_at: nowLabel } : a
      ),
    }));
  };

  const addPeralatan = (item: Omit<PeralatanItem, 'id'>) =>
    setState((s) => ({
      ...s,
      peralatanList: [{ ...item, id: Math.max(0, ...s.peralatanList.map((p) => p.id)) + 1 }, ...s.peralatanList],
    }));

  const updatePeralatan = (id: number, patch: Partial<Omit<PeralatanItem, 'id'>>) =>
    setState((s) => ({
      ...s,
      peralatanList: s.peralatanList.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));

  const addBiaya = (item: Omit<BiayaItem, 'id'>) =>
    setState((s) => ({
      ...s,
      biayaList: [{ ...item, id: Math.max(0, ...s.biayaList.map((b) => b.id)) + 1 }, ...s.biayaList],
    }));

  const toggleBiayaStatus = (id: number) =>
    setState((s) => ({
      ...s,
      biayaList: s.biayaList.map((b) =>
        b.id === id ? { ...b, status: b.status === 'aktif' ? 'nonaktif' : 'aktif' } : b
      ),
    }));

  const addWebsiteDesa = (item: Omit<WebsiteDesaItem, 'id'>) =>
    setState((s) => ({
      ...s,
      websiteDesaList: [
        { ...item, id: Math.max(0, ...s.websiteDesaList.map((w) => w.id)) + 1 },
        ...s.websiteDesaList,
      ],
      ...(item.domain
        ? {
            desaList: s.desaList.map((d) =>
              d.id === item.desa_id ? { ...d, domain: item.domain } : d
            ),
          }
        : {}),
    }));

  const updateWebsiteDesa = (id: number, patch: Partial<Omit<WebsiteDesaItem, 'id'>>) =>
    setState((s) => {
      const targetWeb = s.websiteDesaList.find((w) => w.id === id);
      return {
        ...s,
        websiteDesaList: s.websiteDesaList.map((w) => (w.id === id ? { ...w, ...patch } : w)),
        ...(patch.domain !== undefined && targetWeb
          ? {
              desaList: s.desaList.map((d) =>
                d.id === targetWeb.desa_id ? { ...d, domain: patch.domain! } : d
              ),
            }
          : {}),
      };
    });

  const addMaintenance = (item: Omit<WebsiteMaintenanceItem, 'id' | 'checklist' | 'status'>) =>
    setState((s) => ({
      ...s,
      maintenanceList: [
        {
          ...item,
          id: Math.max(0, ...s.maintenanceList.map((m) => m.id)) + 1,
          status: 'maintenance',
          payment_status: 'belum_dibayar',
          checklist: {
            install_website: false,
            setup_info_desa: false,
            import_database: false,
            menu_standar: false,
            foto_gambar: false,
            berita_dummy: false,
            no_404_page: false,
            no_505_page: false,
            sinkron_opendata: false,
            domain_resmi_kominfo: false,
          },
        },
        ...s.maintenanceList,
      ],
    }));

  const toggleMaintenanceCheck = (maintenanceId: number, key: keyof MaintenanceChecklist) =>
    setState((s) => ({
      ...s,
      maintenanceList: s.maintenanceList.map((m) => {
        if (m.id !== maintenanceId || m.status === 'selesai') return m;
        const nextChecklist = { ...m.checklist, [key]: !m.checklist[key] };
        const values = Object.values(nextChecklist);
        const allDone = values.every(Boolean);
        return {
          ...m,
          checklist: nextChecklist,
          status: allDone ? m.status : 'maintenance',
        };
      }),
    }));

  const submitMaintenanceReport: SimadContextValue['submitMaintenanceReport'] = (
    maintenanceId,
    reporterName,
    catatan
  ) => {
    const target = state.maintenanceList.find((m) => m.id === maintenanceId);
    if (!target) return { ok: false, error: 'Tugas maintenance tidak ditemukan.' };
    if (target.status === 'selesai') {
      return { ok: false, error: 'Tugas ini sudah diverifikasi selesai oleh Admin.' };
    }
    const allDone = Object.values(target.checklist).every(Boolean);
    if (!allDone) {
      return { ok: false, error: 'Lengkapi seluruh 10 tahap checklist terlebih dahulu sebelum melapor ke Admin.' };
    }
    const today = getTodayIso();
    setState((s) => ({
      ...s,
      maintenanceList: s.maintenanceList.map((m) =>
        m.id === maintenanceId
          ? {
              ...m,
              status: 'pending_verification',
              reported_by: reporterName.trim() || m.programmer,
              reported_at: today,
              laporan_catatan:
                catatan?.trim() || 'Seluruh 10 tahap checklist website selesai dan siap dicek Admin.',
            }
          : m
      ),
    }));
    return { ok: true };
  };

  const verifyMaintenance: SimadContextValue['verifyMaintenance'] = (
    maintenanceId,
    adminName,
    catatanVerifikasi
  ) => {
    const today = getTodayIso();
    setState((s) => ({
      ...s,
      maintenanceList: s.maintenanceList.map((m) =>
        m.id === maintenanceId
          ? {
              ...m,
              status: 'selesai',
              verified_by: adminName?.trim() || 'Administrator',
              verified_at: today,
              catatan_verifikasi:
                catatanVerifikasi?.trim() || 'Laporan & checklist 10 tahap telah diperiksa dan diverifikasi Admin.',
              payment_status: m.payment_status ?? 'belum_dibayar',
            }
          : m
      ),
    }));
  };

  const addJadwal = (item: Omit<JadwalKunjunganItem, 'id'>) =>
    setState((s) => ({
      ...s,
      jadwalList: [
        {
          ...item,
          verification_status: 'menunggu',
          payment_status: 'belum_dibayar',
          id: Math.max(0, ...s.jadwalList.map((j) => j.id)) + 1,
        },
        ...s.jadwalList,
      ],
    }));

  const updateJadwalStatus = (id: number, status: JadwalKunjunganItem['status']) => {
    const today = getTodayIso();
    setState((s) => ({
      ...s,
      jadwalList: s.jadwalList.map((j) =>
        j.id === id
          ? {
              ...j,
              status,
              ...(status === 'selesai'
                ? {
                    completed_at: j.completed_at || today,
                    completed_by: j.completed_by || j.penanggung_jawab,
                    laporan_selesai: j.laporan_selesai || j.catatan || 'Kunjungan lapangan selesai dilaksanakan.',
                    verification_status: j.verification_status ?? 'menunggu',
                    payment_status: j.payment_status ?? 'belum_dibayar',
                  }
                : {}),
            }
          : j
      ),
    }));
  };

  const completeJadwal: SimadContextValue['completeJadwal'] = (id, completedBy, laporanSelesai) => {
    const today = getTodayIso();
    setState((s) => ({
      ...s,
      jadwalList: s.jadwalList.map((j) =>
        j.id === id
          ? {
              ...j,
              status: 'selesai',
              completed_at: today,
              completed_by: completedBy.trim() || j.penanggung_jawab,
              laporan_selesai:
                laporanSelesai?.trim() || j.catatan || 'Kunjungan lapangan selesai dilaksanakan dan dilaporkan ke Admin.',
              verification_status: 'menunggu',
              payment_status: j.payment_status ?? 'belum_dibayar',
            }
          : j
      ),
    }));
  };

  const verifyJadwal: SimadContextValue['verifyJadwal'] = (id, adminName, catatanVerifikasi) => {
    const today = getTodayIso();
    setState((s) => ({
      ...s,
      jadwalList: s.jadwalList.map((j) =>
        j.id === id
          ? {
              ...j,
              verification_status: 'terverifikasi',
              verified_by: adminName.trim() || 'Administrator',
              verified_at: today,
              catatan_verifikasi:
                catatanVerifikasi?.trim() || 'Laporan kunjungan teknisi telah diverifikasi Admin.',
              payment_status: j.payment_status ?? 'belum_dibayar',
            }
          : j
      ),
    }));
  };

  const payTaskAssignment: SimadContextValue['payTaskAssignment'] = (payload) => {
    const nominal = Math.abs(Math.round(Number(payload.nominal) || 0));
    if (nominal <= 0) {
      return { ok: false, error: 'Nominal pembayaran harus lebih dari Rp 0.' };
    }
    const today = payload.tanggal?.trim() || getTodayIso();
    const processorRole: 'admin' | 'akunting' =
      payload.dibayar_oleh_role === 'akunting' ? 'akunting' : 'admin';

    const alreadyRecorded = state.pembayaranTugasList.some(
      (p) => p.sumber_tugas === payload.sumber_tugas && p.tugas_id === payload.tugas_id
    );
    if (alreadyRecorded) {
      return { ok: false, error: 'Pembayaran untuk tugas ini sudah diproses sebelumnya.' };
    }

    if (payload.sumber_tugas === 'website_maintenance') {
      const target = state.maintenanceList.find((m) => m.id === payload.tugas_id);
      if (!target) return { ok: false, error: 'Tugas website maintenance tidak ditemukan.' };
      if (target.status !== 'selesai') {
        return {
          ok: false,
          error: 'Verifikasi laporan tugas website terlebih dahulu sebelum memproses pembayaran.',
        };
      }
      if (target.payment_status === 'dibayar') {
        return { ok: false, error: 'Pembayaran untuk tugas ini sudah diproses.' };
      }

      const desaName = state.desaList.find((d) => d.id === target.desa_id)?.nama_desa ?? 'Desa';
      const refCode = `PAY-MNT-${String(target.id).padStart(3, '0')}`;
      const catatanText =
        payload.catatan?.trim() ||
        `Pembayaran jasa Programmer (${target.programmer}) · Website ${desaName}`;
      const judulTugas = `${
        target.assignment_type === 'instalasi_sid' ? 'Instalasi SID' : 'Maintenance Website'
      } · ${target.website_url}`;
      const incNominal =
        payload.catat_pemasukan && payload.catat_pemasukan.nominal > 0
          ? Math.abs(Math.round(payload.catat_pemasukan.nominal))
          : 0;

      const previewValidBankId = resolveValidBankId(state.bankList, payload.bank_id);
      const previewPayment: TaskPaymentItem = {
        id: Math.max(0, ...state.pembayaranTugasList.map((p) => p.id)) + 1,
        referensi: refCode,
        sumber_tugas: 'website_maintenance',
        tugas_id: target.id,
        desa_id: target.desa_id,
        penerima_nama: target.programmer,
        penerima_role: 'programmer',
        judul_tugas: judulTugas,
        nominal,
        bank_id: previewValidBankId,
        tanggal: today,
        verified_at: target.verified_at,
        verified_by: target.verified_by,
        dibayar_oleh: payload.dibayar_oleh,
        dibayar_oleh_role: processorRole,
        arah_kas_kantor: 'keluar',
        arah_penerima: 'masuk',
        catatan: catatanText,
        mutasi_pengeluaran_id: Math.max(0, ...state.mutasiList.map((m) => m.id)) + 1,
        mutasi_pemasukan_ids: [],
        total_pemasukan_terkait: incNominal,
        total_pengeluaran_tambahan: 0,
      };

      setState((s) => {
        const liveTarget = s.maintenanceList.find((m) => m.id === target.id);
        if (
          !liveTarget ||
          liveTarget.payment_status === 'dibayar' ||
          s.pembayaranTugasList.some(
            (p) => p.sumber_tugas === 'website_maintenance' && p.tugas_id === target.id
          )
        ) {
          return s;
        }
        const validBankId = resolveValidBankId(s.bankList, payload.bank_id);
        const nextMutasiId = Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1;
        const nextPayId = Math.max(0, ...s.pembayaranTugasList.map((p) => p.id)) + 1;
        const nextMovId = Math.max(0, ...s.staffMovementList.map((mv) => mv.id)) + 1;

        // Sisi Admin/Akunting (Kas/Bank): WAJIB pengeluaran (mengurangi saldo bank)
        const newMutasiItems: MutasiKasItem[] = [];
        const existingExpenseMutasi = s.mutasiList.find(
          (m) => m.referensi === refCode && m.jenis === 'pengeluaran'
        );
        const expenseMutasiId = existingExpenseMutasi ? existingExpenseMutasi.id : nextMutasiId;
        if (!existingExpenseMutasi) {
          newMutasiItems.push({
            id: nextMutasiId,
            bank_id: validBankId,
            tanggal: today,
            jenis: 'pengeluaran',
            nominal,
            keterangan: catatanText,
            referensi: refCode,
          });
        }

        const pemasukanIds: number[] = [];
        if (incNominal > 0 && payload.catat_pemasukan) {
          const incId = nextMutasiId + 1;
          pemasukanIds.push(incId);
          newMutasiItems.unshift({
            id: incId,
            bank_id: resolveValidBankId(s.bankList, payload.catat_pemasukan.bank_id),
            tanggal: today,
            jenis: 'pemasukan',
            nominal: incNominal,
            keterangan:
              payload.catat_pemasukan.keterangan?.trim() ||
              `Penerimaan biaya layanan website dari klien ${desaName} (terkait ${refCode})`,
            referensi: `INC-${refCode}`,
          });
        }

        const newPayment: TaskPaymentItem = {
          ...previewPayment,
          id: nextPayId,
          bank_id: validBankId,
          mutasi_pengeluaran_id: expenseMutasiId,
          mutasi_pemasukan_ids: pemasukanIds,
        };

        // Sisi Programmer (Penerima): WAJIB masuk; sisi Kas Kantor (Pembayar): WAJIB keluar
        const hasStaffCredit = s.staffMovementList.some(
          (mv) => mv.referensi === refCode && mv.kategori === 'pembayaran_tugas'
        );
        const nextStaffMovements = hasStaffCredit
          ? s.staffMovementList
          : [
              {
                id: nextMovId,
                referensi: refCode,
                tanggal: today,
                penerima_nama: liveTarget.programmer,
                penerima_role: 'programmer' as const,
                desa_id: liveTarget.desa_id,
                judul_tugas: judulTugas,
                arah: 'masuk' as const,
                arah_kas_kantor: 'keluar' as const,
                kategori: 'pembayaran_tugas' as const,
                nominal,
                bank_id: validBankId,
                status: 'dibayar' as const,
                diproses_oleh: payload.dibayar_oleh,
                diproses_oleh_role: processorRole,
                keterangan: catatanText,
                task_payment_id: nextPayId,
              },
              ...s.staffMovementList,
            ];

        return {
          ...s,
          maintenanceList: s.maintenanceList.map((m) =>
            m.id === liveTarget.id
              ? {
                  ...m,
                  payment_status: 'dibayar',
                  payment_amount: nominal,
                  payment_date: today,
                  payment_bank_id: validBankId,
                  payment_ref: refCode,
                  payment_by: payload.dibayar_oleh,
                }
              : m
          ),
          mutasiList: [...newMutasiItems, ...s.mutasiList],
          pembayaranTugasList: [newPayment, ...s.pembayaranTugasList],
          staffMovementList: nextStaffMovements,
        };
      });
      return { ok: true, payment: previewPayment };
    }

    // sumber_tugas === 'jadwal_kunjungan'
    const target = state.jadwalList.find((j) => j.id === payload.tugas_id);
    if (!target) return { ok: false, error: 'Jadwal kunjungan teknisi tidak ditemukan.' };
    if (target.status !== 'selesai' || target.verification_status !== 'terverifikasi') {
      return {
        ok: false,
        error: 'Pastikan kunjungan sudah selesai dan diverifikasi Admin sebelum pembayaran.',
      };
    }
    if (target.payment_status === 'dibayar') {
      return { ok: false, error: 'Pembayaran untuk kunjungan ini sudah diproses.' };
    }

    const desaName = state.desaList.find((d) => d.id === target.desa_id)?.nama_desa ?? 'Desa';
    const refCode = `PAY-JDW-${String(target.id).padStart(3, '0')}`;
    const catatanText =
      payload.catatan?.trim() ||
      `Pembayaran jasa & transport Teknisi (${target.penanggung_jawab}) · ${desaName}`;
    const incNominal =
      payload.catat_pemasukan && payload.catat_pemasukan.nominal > 0
        ? Math.abs(Math.round(payload.catat_pemasukan.nominal))
        : 0;

    const previewValidBankId = resolveValidBankId(state.bankList, payload.bank_id);
    const previewPayment: TaskPaymentItem = {
      id: Math.max(0, ...state.pembayaranTugasList.map((p) => p.id)) + 1,
      referensi: refCode,
      sumber_tugas: 'jadwal_kunjungan',
      tugas_id: target.id,
      desa_id: target.desa_id,
      penerima_nama: target.penanggung_jawab,
      penerima_role: 'teknisi',
      judul_tugas: target.jenis_keperluan,
      nominal,
      bank_id: previewValidBankId,
      tanggal: today,
      verified_at: target.verified_at,
      verified_by: target.verified_by,
      dibayar_oleh: payload.dibayar_oleh,
      dibayar_oleh_role: processorRole,
      arah_kas_kantor: 'keluar',
      arah_penerima: 'masuk',
      catatan: catatanText,
      mutasi_pengeluaran_id: Math.max(0, ...state.mutasiList.map((m) => m.id)) + 1,
      mutasi_pemasukan_ids: [],
      total_pemasukan_terkait: incNominal,
      total_pengeluaran_tambahan: 0,
    };

    setState((s) => {
      const liveTarget = s.jadwalList.find((j) => j.id === target.id);
      if (
        !liveTarget ||
        liveTarget.payment_status === 'dibayar' ||
        s.pembayaranTugasList.some(
          (p) => p.sumber_tugas === 'jadwal_kunjungan' && p.tugas_id === target.id
        )
      ) {
        return s;
      }
      const validBankId = resolveValidBankId(s.bankList, payload.bank_id);
      const nextMutasiId = Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1;
      const nextPayId = Math.max(0, ...s.pembayaranTugasList.map((p) => p.id)) + 1;
      const nextMovId = Math.max(0, ...s.staffMovementList.map((mv) => mv.id)) + 1;

      // Sisi Admin/Akunting (Kas/Bank): WAJIB pengeluaran (mengurangi saldo bank)
      const newMutasiItems: MutasiKasItem[] = [];
      const existingExpenseMutasi = s.mutasiList.find(
        (m) => m.referensi === refCode && m.jenis === 'pengeluaran'
      );
      const expenseMutasiId = existingExpenseMutasi ? existingExpenseMutasi.id : nextMutasiId;
      if (!existingExpenseMutasi) {
        newMutasiItems.push({
          id: nextMutasiId,
          bank_id: validBankId,
          tanggal: today,
          jenis: 'pengeluaran',
          nominal,
          keterangan: catatanText,
          referensi: refCode,
        });
      }

      const pemasukanIds: number[] = [];
      if (incNominal > 0 && payload.catat_pemasukan) {
        const incId = nextMutasiId + 1;
        pemasukanIds.push(incId);
        newMutasiItems.unshift({
          id: incId,
          bank_id: resolveValidBankId(s.bankList, payload.catat_pemasukan.bank_id),
          tanggal: today,
          jenis: 'pemasukan',
          nominal: incNominal,
          keterangan:
            payload.catat_pemasukan.keterangan?.trim() ||
            `Penerimaan biaya kunjungan lapangan dari klien ${desaName} (terkait ${refCode})`,
          referensi: `INC-${refCode}`,
        });
      }

      const newPayment: TaskPaymentItem = {
        ...previewPayment,
        id: nextPayId,
        bank_id: validBankId,
        mutasi_pengeluaran_id: expenseMutasiId,
        mutasi_pemasukan_ids: pemasukanIds,
      };

      // Sisi Teknisi (Penerima): WAJIB masuk; sisi Kas Kantor (Pembayar): WAJIB keluar
      const hasStaffCredit = s.staffMovementList.some(
        (mv) => mv.referensi === refCode && mv.kategori === 'pembayaran_tugas'
      );
      const nextStaffMovements = hasStaffCredit
        ? s.staffMovementList
        : [
            {
              id: nextMovId,
              referensi: refCode,
              tanggal: today,
              penerima_nama: liveTarget.penanggung_jawab,
              penerima_role: 'teknisi' as const,
              desa_id: liveTarget.desa_id,
              judul_tugas: liveTarget.jenis_keperluan,
              arah: 'masuk' as const,
              arah_kas_kantor: 'keluar' as const,
              kategori: 'pembayaran_tugas' as const,
              nominal,
              bank_id: validBankId,
              status: 'dibayar' as const,
              diproses_oleh: payload.dibayar_oleh,
              diproses_oleh_role: processorRole,
              keterangan: catatanText,
              task_payment_id: nextPayId,
            },
            ...s.staffMovementList,
          ];

      return {
        ...s,
        jadwalList: s.jadwalList.map((j) =>
          j.id === liveTarget.id
            ? {
                ...j,
                payment_status: 'dibayar',
                payment_amount: nominal,
                payment_date: today,
                payment_bank_id: validBankId,
                payment_ref: refCode,
                payment_by: payload.dibayar_oleh,
              }
            : j
        ),
        mutasiList: [...newMutasiItems, ...s.mutasiList],
        pembayaranTugasList: [newPayment, ...s.pembayaranTugasList],
        staffMovementList: nextStaffMovements,
      };
    });
    return { ok: true, payment: previewPayment };
  };

  const recordAccountingTaskEntry: SimadContextValue['recordAccountingTaskEntry'] = (payload) => {
    const nominal = Math.abs(Math.round(Number(payload.nominal) || 0));
    if (nominal <= 0) {
      return { ok: false, error: 'Nominal mutasi harus lebih dari Rp 0.' };
    }
    if (!payload.keterangan.trim()) {
      return { ok: false, error: 'Keterangan pencatatan wajib diisi.' };
    }
    const targetPay = state.pembayaranTugasList.find((p) => p.id === payload.task_payment_id);
    if (!targetPay) {
      return { ok: false, error: 'Data pembayaran tugas tidak ditemukan.' };
    }
    const today = payload.tanggal?.trim() || getTodayIso();

    setState((s) => {
      const validBankId = resolveValidBankId(s.bankList, payload.bank_id);
      const nextMutasiId = Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1;
      const entryRef =
        payload.jenis === 'pemasukan'
          ? `INC-${targetPay.referensi}`
          : `EXP-${targetPay.referensi}`;

      const newMutasi: MutasiKasItem = {
        id: nextMutasiId,
        bank_id: validBankId,
        tanggal: today,
        jenis: payload.jenis,
        nominal,
        keterangan: `[Akunting · ${payload.dicatat_oleh}] ${payload.keterangan.trim()} (${targetPay.penerima_nama})`,
        referensi: entryRef,
      };

      return {
        ...s,
        mutasiList: [newMutasi, ...s.mutasiList],
        pembayaranTugasList: s.pembayaranTugasList.map((p) =>
          p.id === targetPay.id
            ? {
                ...p,
                ...(payload.jenis === 'pemasukan'
                  ? {
                      mutasi_pemasukan_ids: [...(p.mutasi_pemasukan_ids ?? []), nextMutasiId],
                      total_pemasukan_terkait: (p.total_pemasukan_terkait ?? 0) + nominal,
                    }
                  : {
                      total_pengeluaran_tambahan: (p.total_pengeluaran_tambahan ?? 0) + nominal,
                    }),
              }
            : p
        ),
      };
    });

    return { ok: true };
  };

  const recordStaffMovement: SimadContextValue['recordStaffMovement'] = (payload) => {
    const nominal = Math.abs(Math.round(Number(payload.nominal) || 0));
    if (nominal <= 0) {
      return { ok: false, error: 'Nominal harus lebih dari Rp 0.' };
    }
    if (!payload.penerima_nama.trim()) {
      return { ok: false, error: 'Nama penerima (Programmer / Teknisi) wajib dipilih.' };
    }
    if (!payload.keterangan.trim()) {
      return { ok: false, error: 'Keterangan wajib diisi.' };
    }

    const today = payload.tanggal?.trim() || getTodayIso();
    const resolvedStatus = payload.status ?? 'selesai';
    const isPendingClaim = resolvedStatus === 'diproses';
    const shouldPostBank = !isPendingClaim && Boolean(payload.catat_mutasi_bank);
    const kasDirection: 'masuk' | 'keluar' | 'belum_berdampak' =
      isPendingClaim || !shouldPostBank
        ? 'belum_berdampak'
        : payload.arah === 'masuk'
          ? 'keluar'
          : 'masuk';

    const prefix =
      payload.kategori === 'reimburse'
        ? 'RMB'
        : payload.kategori === 'potongan'
          ? 'PTG'
          : 'PNY';
    const previewMovId = Math.max(0, ...state.staffMovementList.map((mv) => mv.id)) + 1;
    const previewMovement: StaffPaymentMovementItem = {
      id: previewMovId,
      referensi: `${prefix}-${String(previewMovId).padStart(3, '0')}`,
      tanggal: today,
      penerima_nama: payload.penerima_nama.trim(),
      penerima_role: payload.penerima_role,
      desa_id: payload.desa_id,
      judul_tugas: payload.judul_tugas?.trim() || undefined,
      arah: payload.arah,
      arah_kas_kantor: kasDirection,
      kategori: payload.kategori,
      nominal,
      bank_id: shouldPostBank
        ? resolveValidBankId(state.bankList, payload.bank_id ?? state.bankList[0]?.id ?? 1)
        : undefined,
      status: resolvedStatus,
      diproses_oleh: payload.diproses_oleh,
      diproses_oleh_role: payload.diproses_oleh_role,
      keterangan: payload.keterangan.trim(),
    };

    setState((s) => {
      const nextMovId = Math.max(0, ...s.staffMovementList.map((mv) => mv.id)) + 1;
      const refCode = `${prefix}-${String(nextMovId).padStart(3, '0')}`;
      const validBankId = resolveValidBankId(s.bankList, payload.bank_id ?? s.bankList[0]?.id ?? 1);
      const newMovement: StaffPaymentMovementItem = {
        ...previewMovement,
        id: nextMovId,
        referensi: refCode,
        bank_id: shouldPostBank ? validBankId : undefined,
      };
      const nextMutasiId = Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1;
      const mutasiAddition: MutasiKasItem[] = shouldPostBank
        ? [
            {
              id: nextMutasiId,
              bank_id: validBankId,
              tanggal: today,
              // Staff menerima dana (arah === 'masuk') => kas kantor BERKURANG (pengeluaran).
              // Staff dipotong / mengembalikan kasbon (arah === 'keluar') => kas kantor BERTAMBAH (pemasukan).
              jenis: kasDirection === 'keluar' ? 'pengeluaran' : 'pemasukan',
              nominal,
              keterangan: `[${payload.diproses_oleh_role.toUpperCase()} · ${payload.kategori.toUpperCase()}] ${payload.keterangan.trim()} (${payload.penerima_nama.trim()})`,
              referensi: refCode,
            },
          ]
        : [];
      return {
        ...s,
        staffMovementList: [newMovement, ...s.staffMovementList],
        mutasiList: mutasiAddition.length > 0 ? [...mutasiAddition, ...s.mutasiList] : s.mutasiList,
      };
    });

    return { ok: true, movement: previewMovement };
  };

  const settleStaffMovement: SimadContextValue['settleStaffMovement'] = (payload) => {
    const target = state.staffMovementList.find((m) => m.id === payload.movement_id);
    if (!target) {
      return { ok: false, error: 'Catatan pengajuan reimburse/mutasi tidak ditemukan.' };
    }
    if (target.status !== 'diproses') {
      return { ok: false, error: 'Pengajuan ini sudah selesai diproses.' };
    }

    const today = payload.tanggal?.trim() || getTodayIso();
    const shouldPostBank = payload.catat_mutasi_bank !== false;
    const processorRole: 'admin' | 'akunting' =
      payload.diproses_oleh_role === 'akunting' ? 'akunting' : 'admin';
    const amount = Math.abs(Math.round(Number(target.nominal) || 0));

    setState((s) => {
      const liveTarget = s.staffMovementList.find((m) => m.id === payload.movement_id);
      if (!liveTarget || liveTarget.status !== 'diproses') {
        return s;
      }
      const validBankId = resolveValidBankId(s.bankList, payload.bank_id);
      const nextMutasiId = Math.max(0, ...s.mutasiList.map((m) => m.id)) + 1;

      if (liveTarget.arah === 'keluar') {
        const nextMovId = Math.max(0, ...s.staffMovementList.map((mv) => mv.id)) + 1;
        const payoutRef = `RMB-PAY-${String(nextMovId).padStart(3, '0')}`;
        const payoutMovement: StaffPaymentMovementItem = {
          id: nextMovId,
          referensi: payoutRef,
          tanggal: today,
          penerima_nama: liveTarget.penerima_nama,
          penerima_role: liveTarget.penerima_role,
          desa_id: liveTarget.desa_id,
          judul_tugas: liveTarget.judul_tugas,
          arah: 'masuk',
          arah_kas_kantor: shouldPostBank ? 'keluar' : 'belum_berdampak',
          kategori: liveTarget.kategori,
          nominal: amount,
          bank_id: shouldPostBank ? validBankId : undefined,
          status: 'dibayar',
          diproses_oleh: payload.diproses_oleh,
          diproses_oleh_role: processorRole,
          keterangan: `Pembayaran ${liveTarget.kategori} (${liveTarget.referensi}): ${liveTarget.keterangan}`,
        };

        const mutasiAddition: MutasiKasItem[] = shouldPostBank
          ? [
              {
                id: nextMutasiId,
                bank_id: validBankId,
                tanggal: today,
                jenis: 'pengeluaran',
                nominal: amount,
                keterangan: `[${processorRole.toUpperCase()} · REIMBURSE] ${liveTarget.keterangan} (${liveTarget.penerima_nama})`,
                referensi: payoutRef,
              },
            ]
          : [];

        return {
          ...s,
          staffMovementList: [
            payoutMovement,
            ...s.staffMovementList.map((mv) =>
              mv.id === liveTarget.id
                ? { ...mv, status: 'selesai' as const, arah_kas_kantor: 'belum_berdampak' as const }
                : mv
            ),
          ],
          mutasiList: mutasiAddition.length > 0 ? [...mutasiAddition, ...s.mutasiList] : s.mutasiList,
        };
      }

      const updatedMovement: StaffPaymentMovementItem = {
        ...liveTarget,
        status: 'dibayar',
        tanggal: today,
        arah: 'masuk',
        arah_kas_kantor: shouldPostBank ? 'keluar' : 'belum_berdampak',
        bank_id: shouldPostBank ? validBankId : undefined,
        diproses_oleh: payload.diproses_oleh,
        diproses_oleh_role: processorRole,
      };

      const mutasiAddition: MutasiKasItem[] = shouldPostBank
        ? [
            {
              id: nextMutasiId,
              bank_id: validBankId,
              tanggal: today,
              jenis: 'pengeluaran',
              nominal: amount,
              keterangan: `[${processorRole.toUpperCase()} · ${liveTarget.kategori.toUpperCase()}] ${liveTarget.keterangan} (${liveTarget.penerima_nama})`,
              referensi: liveTarget.referensi,
            },
          ]
        : [];

      return {
        ...s,
        staffMovementList: s.staffMovementList.map((mv) =>
          mv.id === liveTarget.id ? updatedMovement : mv
        ),
        mutasiList: mutasiAddition.length > 0 ? [...mutasiAddition, ...s.mutasiList] : s.mutasiList,
      };
    });

    return { ok: true, movement: target };
  };

  const addPromo = (promo: Omit<PromoBannerItem, 'id'>) =>
    setState((s) => ({
      ...s,
      promoList: [{ ...promo, id: Math.max(0, ...s.promoList.map((p) => p.id)) + 1 }, ...s.promoList],
    }));

  const updatePromo = (id: number, patch: Partial<Omit<PromoBannerItem, 'id'>>) =>
    setState((s) => ({
      ...s,
      promoList: s.promoList.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));

  const togglePromoStatus = (id: number) =>
    setState((s) => ({
      ...s,
      promoList: s.promoList.map((p) =>
        p.id === id ? { ...p, status: p.status === 'aktif' ? 'nonaktif' : 'aktif' } : p
      ),
    }));

  const deletePromo = (id: number) =>
    setState((s) => ({
      ...s,
      promoList: s.promoList.filter((p) => p.id !== id),
    }));

  const resetAllData = () => setState(DEFAULT_STATE);
  const restoreSnapshot = (snapshot: SimadState) => setState(hydrateSimadState(snapshot));

  return (
    <SimadContext.Provider
      value={{
        ...state,
        storageWarning,
        clearStorageWarning,
        setPengaturanPembayaran,
        createSale,
        cancelSale,
        payPiutang,
        submitPiutangPaymentByDesa,
        verifyPiutangPayment,
        createPurchase,
        receivePurchase,
        markPurchasePaid,
        addBank,
        toggleBankStatus,
        addMutasi,
        addProduk,
        updateProdukStok,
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
        syncDesaFromDirectory,
        applyDomainCheckResults,
        markWebsiteAlertRead,
        markAllWebsiteAlertsRead,
        resolveWebsiteAlert,
        addPeralatan,
        updatePeralatan,
        addBiaya,
        toggleBiayaStatus,
        addWebsiteDesa,
        updateWebsiteDesa,
        addMaintenance,
        toggleMaintenanceCheck,
        submitMaintenanceReport,
        verifyMaintenance,
        addJadwal,
        updateJadwalStatus,
        completeJadwal,
        verifyJadwal,
        payTaskAssignment,
        recordAccountingTaskEntry,
        recordStaffMovement,
        settleStaffMovement,
        addPromo,
        updatePromo,
        togglePromoStatus,
        deletePromo,
        resetAllData,
        restoreSnapshot,
      }}
    >
      {children}
    </SimadContext.Provider>
  );
};

export function useSimad() {
  const ctx = useContext(SimadContext);
  if (!ctx) throw new Error('useSimad must be used inside SimadProvider');
  return ctx;
}

export const formatRupiah = (amount: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
