import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  normalizeShipmentStage,
  type PortalCartItem,
  type PortalDetailPembayaran,
  type PortalOrderChannel,
  type PortalOrderPaymentMethod,
  type PortalOrderRecord,
  type PortalPembayaranRiwayat,
  type PortalShipmentEvent,
  type PortalShipmentStage,
  type PortalStatusPembayaran,
  type PortalVerifikasiPembayaran,
} from '../types/portalOrder';
import { generateDesaOrderCode } from '../utils/invoiceCode';
import { getCurrentYear } from '../utils/dateHelper';
import {
  BUYER_CARTS_STORAGE_KEY,
  PORTAL_ORDERS_STORAGE_KEY,
} from '../utils/cacheManager';

export interface SubmitPortalOrderPayload {
  desaId: number | null;
  namaDesa: string;
  kecamatan: string;
  namaPemesan: string;
  jabatanPemesan: string;
  noWhatsapp: string;
  metodePembayaran: PortalOrderPaymentMethod;
  catatan: string;
  items: PortalCartItem[];
  /** Saluran pesanan: portal publik (tanpa login) atau katalog pembeli (role "pembeli") */
  channel?: PortalOrderChannel;
  buyerUid?: string;
  buyerUsername?: string;
  /** Detail promo aktif yang diterapkan saat checkout (opsional) */
  promo?: {
    subtotalSebelumDiskon: number;
    diskonNominal: number;
    diskonPersen: number;
    promoJudul?: string;
  };
  /** Detail skema pembayaran transfer DP + Pelunasan / Tempo (opsional) */
  pembayaran?: PortalDetailPembayaran;
}

export interface TransferConfirmationDetail {
  pengirimBank?: string;
  pengirimAtasNama?: string;
  referensiTransfer?: string;
  catatanTransfer?: string;
  buktiTransferDataUrl?: string;
  buktiTransferFileName?: string;
  rekeningAdmin?: PortalOrderRecord['rekeningAdmin'];
  nominalTransfer?: number;
}

export interface UpdateShipmentPayload {
  stage: PortalShipmentStage;
  kurir?: string;
  kurirHp?: string;
  currentLocation?: string;
  estimasiTiba?: string;
  progressPct?: number;
  keterangan?: string;
  petugas?: string;
  resi?: string;
}

interface PortalOrderContextValue {
  portalOrders: PortalOrderRecord[];
  storageWarning: string | null;
  clearStorageWarning: () => void;
  submitPortalOrder: (payload: SubmitPortalOrderPayload) => PortalOrderRecord;
  markOrderConverted: (
    orderId: number,
    invoiceNo: string,
    actorName: string,
    transaksiId?: number,
    paidSummary?: { totalTerbayar: number; isLunas: boolean }
  ) => void;
  rejectPortalOrder: (orderId: number, reason: string) => void;
  /** Sinkronkan pembatalan invoice POS agar status pesanan portal tidak menggantung */
  syncCancelFromTransaksi: (transaksiId: number, invoiceNo?: string) => void;
  /** Sinkronkan pembayaran cicilan piutang terverifikasi ke pesanan portal terkait */
  syncPaymentFromPiutang: (
    transaksiId: number,
    invoiceNo: string | undefined,
    paidAmount: number,
    newSisa: number,
    adminName: string,
    catatan?: string
  ) => void;
  /** Pembeli menyatakan sudah transfer (DP / Cicilan / Pelunasan / Bayar Penuh) → masuk antrean verifikasi admin */
  konfirmasiTransferPembayaran: (
    orderId: number,
    tahap: 'dp' | 'pelunasan' | 'penuh',
    detail?: TransferConfirmationDetail
  ) => void;
  /** Admin memverifikasi pembayaran sementara maupun pelunasan pembeli */
  verifikasiPembayaran: (
    orderId: number,
    tahap: 'dp' | 'pelunasan',
    hasil: 'terverifikasi' | 'ditolak',
    oleh: string,
    catatan?: string
  ) => { verifiedNominal: number; newSisa: number; isLunas: boolean };
  /** Perbarui status / rute pengiriman pesanan (online-shop style tracker) */
  updateOrderShipment: (orderId: number, payload: UpdateShipmentPayload) => void;
  /** Pembeli desa mengonfirmasi pesanan sudah tiba & diterima */
  confirmOrderReceived: (orderId: number, receiverName: string) => void;
  getCart: (uid?: string | null) => PortalCartItem[];
  getCartCount: (uid?: string | null) => number;
  addToCart: (uid: string, item: Omit<PortalCartItem, 'qty'>, maxQty?: number) => void;
  updateCartQty: (uid: string, key: string, delta: number, maxQty?: number) => void;
  removeFromCart: (uid: string, key: string) => void;
  clearCart: (uid: string) => void;
  restorePortalOrders: (orders: PortalOrderRecord[]) => void;
  resetPortalOrders: () => void;
}

const PortalOrderContext = createContext<PortalOrderContextValue | null>(null);

const STAGE_DEFAULT_PROGRESS: Record<PortalShipmentStage, number> = {
  proses: 25,
  kirim: 65,
  sampai: 100,
};

const INITIAL_SAMPLE_PORTAL_ORDERS: PortalOrderRecord[] = [];

function normalizeOrderPayment(o: PortalOrderRecord): PortalOrderRecord {
  const isLunas = o.statusPembayaran === 'LUNAS';
  const isVerifiedPartial =
    o.statusPembayaran === 'DP_DIVERIFIKASI' ||
    o.statusPembayaran === 'TERVERIFIKASI_SEMENTARA';

  const inferredPaid =
    o.totalTerbayar !== undefined
      ? o.totalTerbayar
      : isLunas
        ? o.totalEstimasi
        : isVerifiedPartial || o.statusPembayaran === 'MENUNGGU_VERIFIKASI_PELUNASAN'
          ? (o.nominalDp ?? 0)
          : 0;

  const totalTerbayar = Math.min(o.totalEstimasi, Math.max(0, inferredPaid));
  const sisaPelunasan = Math.max(0, o.totalEstimasi - totalTerbayar);

  const normalizedStatus: PortalStatusPembayaran | undefined =
    o.statusPembayaran === 'DP_DIVERIFIKASI'
      ? 'TERVERIFIKASI_SEMENTARA'
      : o.statusPembayaran;

  let pembayaranPending = o.pembayaranPending;
  let riwayatPembayaran = o.riwayatPembayaran ?? [];

  if (
    !pembayaranPending &&
    (normalizedStatus === 'MENUNGGU_VERIFIKASI_DP' || normalizedStatus === 'MENUNGGU_VERIFIKASI_PELUNASAN')
  ) {
    const estNominal =
      normalizedStatus === 'MENUNGGU_VERIFIKASI_PELUNASAN'
        ? sisaPelunasan
        : Math.min(sisaPelunasan, o.nominalDp || o.totalEstimasi);
    if (estNominal > 0) {
      pembayaranPending = {
        id: Date.now() + o.id,
        tahapKe: riwayatPembayaran.length + 1,
        jenis: totalTerbayar > 0 ? 'cicilan' : estNominal >= o.totalEstimasi ? 'penuh' : 'dp',
        nominal: estNominal,
        waktuPengajuanIso: o.pelunasanDikonfirmasiIso ?? o.dpDikonfirmasiIso ?? o.createdAtIso,
        pengirimBank: o.pengirimBank || 'Bank Jateng',
        pengirimAtasNama: o.pengirimAtasNama || o.namaPemesan,
        referensiTransfer: o.referensiTransfer || '-',
        catatanTransfer: o.catatanTransfer,
        buktiTransferDataUrl: o.buktiTransferDataUrl,
        buktiTransferFileName: o.buktiTransferFileName,
        status: 'menunggu_verifikasi',
      };
      if (riwayatPembayaran.length === 0) {
        riwayatPembayaran = [pembayaranPending];
      }
    }
  }

  return {
    ...o,
    statusPembayaran: normalizedStatus,
    totalTerbayar,
    sisaPelunasan,
    pembayaranPending,
    riwayatPembayaran,
  };
}

function normalizeOrderTracking(o: PortalOrderRecord): PortalOrderRecord {
  const withPayment = normalizeOrderPayment(o);
  const stage = normalizeShipmentStage(withPayment.shipmentStage);
  const pct =
    stage === 'sampai'
      ? 100
      : typeof withPayment.shipmentProgressPct === 'number'
        ? Math.max(0, Math.min(100, Math.round(withPayment.shipmentProgressPct)))
        : STAGE_DEFAULT_PROGRESS[stage];

  const existingHistory = Array.isArray(withPayment.shipmentHistory)
    ? withPayment.shipmentHistory.map((ev) => ({
        ...ev,
        stage: normalizeShipmentStage(ev.stage),
      }))
    : [];

  const history: PortalShipmentEvent[] =
    existingHistory.length > 0
      ? existingHistory
      : [
          {
            stage: 'proses',
            waktuIso: withPayment.createdAtIso,
            lokasi: 'Portal Pesanan SIMAD',
            keterangan:
              withPayment.status === 'dikonversi'
                ? `Pesanan disetujui (${withPayment.convertedInvoice ?? 'POS'}) dan sedang diproses.`
                : 'Pesanan diterima sistem dan menunggu proses.',
            petugas: withPayment.convertedBy,
          },
        ];

  return {
    ...withPayment,
    shipmentStage: stage,
    shipmentProgressPct: pct,
    shipmentCurrentLocation:
      withPayment.shipmentCurrentLocation ??
      (stage === 'sampai'
        ? `${withPayment.namaDesa} (${withPayment.kecamatan})`
        : stage === 'kirim'
          ? `Dalam pengiriman menuju ${withPayment.namaDesa}`
          : 'Gudang Pusat SIMAD Banjarnegara (Sedang Diproses)'),
    shipmentHistory: history,
  };
}

export const PortalOrderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [portalOrders, setPortalOrders] = useState<PortalOrderRecord[]>(() => {
    try {
      const raw = localStorage.getItem(PORTAL_ORDERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PortalOrderRecord[];
        if (Array.isArray(parsed)) {
          return parsed.map(normalizeOrderTracking);
        }
      }
    } catch {
      // ignore storage read error
    }
    return INITIAL_SAMPLE_PORTAL_ORDERS;
  });

  const [cartsByUser, setCartsByUser] = useState<Record<string, PortalCartItem[]>>(() => {
    try {
      const raw = localStorage.getItem(BUYER_CARTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, PortalCartItem[]>;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage read error
    }
    return {};
  });

  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const clearStorageWarning = () => setStorageWarning(null);

  useEffect(() => {
    try {
      localStorage.setItem(PORTAL_ORDERS_STORAGE_KEY, JSON.stringify(portalOrders));
      setStorageWarning(null);
    } catch {
      setStorageWarning(
        'Kapasitas penyimpanan browser penuh — lampiran bukti transfer atau pesanan terbaru berisiko tidak tersimpan permanen. Hapus data lama atau gunakan gambar berukuran kecil.'
      );
    }
  }, [portalOrders]);

  useEffect(() => {
    try {
      localStorage.setItem(BUYER_CARTS_STORAGE_KEY, JSON.stringify(cartsByUser));
    } catch {
      // ignore cart storage warning if main storage warning already handles quota
    }
  }, [cartsByUser]);

  const getCart = (uid?: string | null): PortalCartItem[] => {
    if (!uid) return [];
    return cartsByUser[uid] ?? [];
  };

  const getCartCount = (uid?: string | null): number =>
    getCart(uid).reduce((sum, item) => sum + item.qty, 0);

  const addToCart = (uid: string, item: Omit<PortalCartItem, 'qty'>, maxQty?: number) => {
    if (!uid) return;
    setCartsByUser((prev) => {
      const current = prev[uid] ?? [];
      const existing = current.find((c) => c.key === item.key);
      let nextCart: PortalCartItem[];
      if (existing) {
        if (maxQty !== undefined && existing.qty + 1 > maxQty) return prev;
        nextCart = current.map((c) => (c.key === item.key ? { ...c, qty: c.qty + 1 } : c));
      } else {
        if (maxQty !== undefined && maxQty < 1) return prev;
        nextCart = [...current, { ...item, qty: 1 }];
      }
      return { ...prev, [uid]: nextCart };
    });
  };

  const updateCartQty = (uid: string, key: string, delta: number, maxQty?: number) => {
    if (!uid) return;
    setCartsByUser((prev) => {
      const current = prev[uid] ?? [];
      const nextCart = current
        .map((c) => {
          if (c.key !== key) return c;
          const next = c.qty + delta;
          if (maxQty !== undefined) {
            return { ...c, qty: Math.max(0, Math.min(maxQty, next)) };
          }
          return { ...c, qty: Math.max(0, next) };
        })
        .filter((c) => c.qty > 0);
      return { ...prev, [uid]: nextCart };
    });
  };

  const removeFromCart = (uid: string, key: string) => {
    if (!uid) return;
    setCartsByUser((prev) => ({
      ...prev,
      [uid]: (prev[uid] ?? []).filter((c) => c.key !== key),
    }));
  };

  const clearCart = (uid: string) => {
    if (!uid) return;
    setCartsByUser((prev) => ({ ...prev, [uid]: [] }));
  };

  const submitPortalOrder = (payload: SubmitPortalOrderPayload): PortalOrderRecord => {
    const nextId = Math.max(0, ...portalOrders.map((o) => o.id)) + 1;
    const { orderCode, kodeDesa } = generateDesaOrderCode(
      portalOrders.map((o) => o.orderCode),
      payload.desaId,
      payload.namaDesa
    );
    const rawSubtotal = payload.items.reduce((sum, item) => sum + item.harga * item.qty, 0);
    const diskonNominal = Math.min(rawSubtotal, Math.max(0, payload.promo?.diskonNominal ?? 0));
    const totalEstimasi = Math.max(0, rawSubtotal - diskonNominal);

    const nowIso = new Date().toISOString();
    const record: PortalOrderRecord = {
      id: nextId,
      orderCode,
      kodeDesa,
      createdAtIso: nowIso,
      desaId: payload.desaId,
      namaDesa: payload.namaDesa.trim(),
      kecamatan: payload.kecamatan.trim(),
      namaPemesan: payload.namaPemesan.trim(),
      jabatanPemesan: payload.jabatanPemesan.trim(),
      noWhatsapp: payload.noWhatsapp.trim(),
      metodePembayaran: payload.metodePembayaran,
      catatan: payload.catatan.trim(),
      items: payload.items,
      ...(diskonNominal > 0
        ? {
            subtotalSebelumDiskon: rawSubtotal,
            diskonNominal,
            diskonPersen: payload.promo?.diskonPersen ?? 0,
            promoJudul: payload.promo?.promoJudul,
          }
        : {}),
      totalEstimasi,
      status: 'menunggu',
      channel: payload.channel ?? 'portal_publik',
      buyerUid: payload.buyerUid,
      buyerUsername: payload.buyerUsername,
      shipmentStage: 'proses',
      shipmentCurrentLocation: 'Portal Pesanan SIMAD (Sedang Diproses)',
      shipmentProgressPct: STAGE_DEFAULT_PROGRESS.proses,
      shipmentHistory: [
        {
          stage: 'proses',
          waktuIso: nowIso,
          lokasi: 'Portal Pesanan SIMAD',
          keterangan: `Pesanan untuk ${payload.namaDesa.trim()} berhasil diajukan dan sedang diproses.`,
        },
      ],
      ...(payload.pembayaran
        ? {
            jalurPembayaran: payload.pembayaran.jalurPembayaran,
            statusPembayaran: payload.pembayaran.statusPembayaran,
            rekeningAdmin: payload.pembayaran.rekeningAdmin,
            dpPersen: payload.pembayaran.dpPersen,
            nominalDp: payload.pembayaran.nominalDp,
            totalTerbayar: 0,
            sisaPelunasan: totalEstimasi,
            dpDikonfirmasiIso:
              payload.pembayaran.statusPembayaran === 'MENUNGGU_VERIFIKASI_DP'
                ? nowIso
                : undefined,
          }
        : {
            totalTerbayar: 0,
            sisaPelunasan: totalEstimasi,
          }),
    };

    setPortalOrders((prev) => [record, ...prev]);
    return record;
  };

  const markOrderConverted = (
    orderId: number,
    invoiceNo: string,
    actorName: string,
    transaksiId?: number,
    paidSummary?: { totalTerbayar: number; isLunas: boolean }
  ) => {
    const nowIso = new Date().toISOString();
    setPortalOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const year = String(getCurrentYear());
        const resi = o.shipmentResi ?? `RESI-SMD-${year}-${String(o.id).padStart(3, '0')}`;
        const existingHistory = o.shipmentHistory ?? [];
        const newEvent: PortalShipmentEvent = {
          stage: 'proses',
          waktuIso: nowIso,
          lokasi: 'Gudang Pusat SIMAD Banjarnegara',
          keterangan: `Pesanan disetujui (${invoiceNo}) dan sedang diproses untuk pengiriman.`,
          petugas: actorName,
        };
        const nextTerbayar = paidSummary
          ? Math.min(o.totalEstimasi, Math.max(o.totalTerbayar ?? 0, paidSummary.totalTerbayar))
          : o.totalTerbayar;
        const nextSisa =
          nextTerbayar !== undefined ? Math.max(0, o.totalEstimasi - nextTerbayar) : o.sisaPelunasan;
        const nextStatusPembayaran: PortalStatusPembayaran | undefined = paidSummary
          ? paidSummary.isLunas || nextSisa === 0
            ? 'LUNAS'
            : nextTerbayar && nextTerbayar > 0
              ? 'TERVERIFIKASI_SEMENTARA'
              : o.statusPembayaran
          : o.statusPembayaran;
        return {
          ...o,
          status: 'dikonversi',
          convertedInvoice: invoiceNo,
          convertedTransaksiId: transaksiId,
          convertedAtIso: nowIso,
          convertedBy: actorName,
          ...(nextTerbayar !== undefined ? { totalTerbayar: nextTerbayar, sisaPelunasan: nextSisa } : {}),
          ...(nextStatusPembayaran ? { statusPembayaran: nextStatusPembayaran } : {}),
          shipmentStage: 'proses',
          shipmentResi: resi,
          shipmentProgressPct: STAGE_DEFAULT_PROGRESS.proses,
          shipmentCurrentLocation: 'Gudang Pusat SIMAD Banjarnegara (Sedang Diproses)',
          shipmentHistory: [...existingHistory, newEvent],
        };
      })
    );
  };

  const rejectPortalOrder = (orderId: number, reason: string) => {
    setPortalOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: 'ditolak',
              pembayaranPending: undefined,
              rejectionReason: reason.trim() || 'Ditolak oleh admin pengelola.',
            }
          : o
      )
    );
  };

  const syncCancelFromTransaksi = (transaksiId: number, invoiceNo?: string) => {
    setPortalOrders((prev) =>
      prev.map((o) => {
        const matches =
          o.status === 'dikonversi' &&
          (o.convertedTransaksiId === transaksiId || (Boolean(invoiceNo) && o.convertedInvoice === invoiceNo));
        if (!matches) return o;
        return {
          ...o,
          status: 'ditolak',
          pembayaranPending: undefined,
          rejectionReason: `Transaksi POS (${invoiceNo || o.convertedInvoice || 'Invoice'}) dibatalkan oleh admin.`,
        };
      })
    );
  };

  /** Sinkronkan pembayaran piutang desa yang diverifikasi di modul Keuangan → Piutang */
  const syncPaymentFromPiutang = (
    transaksiId: number,
    invoiceNo: string | undefined,
    paidAmount: number,
    newSisa: number,
    adminName: string,
    catatan?: string
  ) => {
    const nowIso = new Date().toISOString();
    setPortalOrders((prev) =>
      prev.map((o) => {
        const matches =
          o.status === 'dikonversi' &&
          (o.convertedTransaksiId === transaksiId || (Boolean(invoiceNo) && o.convertedInvoice === invoiceNo));
        if (!matches) return o;
        const clampedSisa = Math.max(0, Math.min(o.totalEstimasi, newSisa));
        const newTerbayar = Math.max(0, o.totalEstimasi - clampedSisa);
        const isLunas = clampedSisa === 0;
        const existingHistory = o.riwayatPembayaran ?? [];
        const entry: PortalPembayaranRiwayat = {
          id: Date.now(),
          tahapKe: existingHistory.length + 1,
          jenis: isLunas ? 'pelunasan' : 'cicilan',
          nominal: Math.max(0, paidAmount),
          waktuPengajuanIso: nowIso,
          pengirimBank: 'Transfer Piutang Desa',
          pengirimAtasNama: o.namaDesa,
          referensiTransfer: invoiceNo || o.orderCode,
          catatanTransfer: catatan,
          status: isLunas ? 'terverifikasi_lunas' : 'terverifikasi_sementara',
          verifikasi: {
            status: 'terverifikasi',
            waktuIso: nowIso,
            oleh: adminName,
            catatan: catatan || (isLunas ? 'Pelunasan piutang desa terverifikasi.' : 'Verifikasi sementara cicilan piutang desa.'),
          },
        };
        return {
          ...o,
          totalTerbayar: newTerbayar,
          sisaPelunasan: clampedSisa,
          statusPembayaran: (isLunas ? 'LUNAS' : 'TERVERIFIKASI_SEMENTARA') as PortalStatusPembayaran,
          pembayaranPending: undefined,
          riwayatPembayaran: [...existingHistory, entry],
        };
      })
    );
  };

  /** Pembeli menyatakan sudah transfer DP / Cicilan / Pelunasan / Penuh → menunggu verifikasi admin */
  const konfirmasiTransferPembayaran = (
    orderId: number,
    tahap: 'dp' | 'pelunasan' | 'penuh',
    detail?: TransferConfirmationDetail
  ) => {
    const nowIso = new Date().toISOString();
    setPortalOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        if (
          o.status === 'ditolak' ||
          o.statusPembayaran === 'LUNAS' ||
          o.statusPembayaran === 'MENUNGGU_VERIFIKASI_DP' ||
          o.statusPembayaran === 'MENUNGGU_VERIFIKASI_PELUNASAN'
        ) {
          return o;
        }

        const currentTerbayar = Math.min(o.totalEstimasi, Math.max(0, o.totalTerbayar ?? 0));
        const currentSisa = Math.max(0, o.totalEstimasi - currentTerbayar);
        if (currentSisa <= 0) return o;

        const requestedNominal = detail?.nominalTransfer ?? (tahap === 'dp' && o.nominalDp ? o.nominalDp : currentSisa);
        const nominalBayar = Math.min(currentSisa, Math.max(1, Math.round(requestedNominal)));

        const existingHistory = o.riwayatPembayaran ?? [];
        const jenisInstallment: PortalPembayaranRiwayat['jenis'] =
          tahap === 'penuh' && currentTerbayar === 0
            ? 'penuh'
            : currentTerbayar === 0
              ? 'dp'
              : nominalBayar >= currentSisa
                ? 'pelunasan'
                : 'cicilan';

        const pendingRecord: PortalPembayaranRiwayat = {
          id: Date.now(),
          tahapKe: existingHistory.length + 1,
          jenis: jenisInstallment,
          nominal: nominalBayar,
          waktuPengajuanIso: nowIso,
          pengirimBank: detail?.pengirimBank?.trim() || 'Bank Jateng',
          pengirimAtasNama: detail?.pengirimAtasNama?.trim() || o.namaPemesan,
          referensiTransfer: detail?.referensiTransfer?.trim() || '-',
          catatanTransfer: detail?.catatanTransfer?.trim() || undefined,
          buktiTransferDataUrl: detail?.buktiTransferDataUrl,
          buktiTransferFileName: detail?.buktiTransferFileName,
          status: 'menunggu_verifikasi',
        };

        const transferMeta = {
          pengirimBank: pendingRecord.pengirimBank,
          pengirimAtasNama: pendingRecord.pengirimAtasNama,
          referensiTransfer: pendingRecord.referensiTransfer,
          ...(pendingRecord.catatanTransfer ? { catatanTransfer: pendingRecord.catatanTransfer } : {}),
          ...(pendingRecord.buktiTransferDataUrl ? { buktiTransferDataUrl: pendingRecord.buktiTransferDataUrl } : {}),
          ...(pendingRecord.buktiTransferFileName ? { buktiTransferFileName: pendingRecord.buktiTransferFileName } : {}),
          ...(o.rekeningAdmin || !detail?.rekeningAdmin ? {} : { rekeningAdmin: detail.rekeningAdmin }),
        };

        const isFirstPayment = currentTerbayar === 0;
        const nextStatus: PortalStatusPembayaran = isFirstPayment
          ? 'MENUNGGU_VERIFIKASI_DP'
          : 'MENUNGGU_VERIFIKASI_PELUNASAN';

        return {
          ...o,
          jalurPembayaran: 'TRANSFER_BANK',
          dpPersen:
            isFirstPayment && o.totalEstimasi > 0
              ? Math.round((nominalBayar / o.totalEstimasi) * 100)
              : o.dpPersen ?? 0,
          nominalDp: isFirstPayment ? nominalBayar : o.nominalDp ?? nominalBayar,
          totalTerbayar: currentTerbayar,
          sisaPelunasan: currentSisa,
          statusPembayaran: nextStatus,
          ...(isFirstPayment ? { dpDikonfirmasiIso: nowIso, verifikasiDp: undefined } : { pelunasanDikonfirmasiIso: nowIso, verifikasiPelunasan: undefined }),
          pembayaranPending: pendingRecord,
          riwayatPembayaran: [...existingHistory, pendingRecord],
          ...transferMeta,
        };
      })
    );
  };

  /** Verifikasi pembayaran sementara maupun pelunasan oleh admin */
  const verifikasiPembayaran = (
    orderId: number,
    tahap: 'dp' | 'pelunasan',
    hasil: 'terverifikasi' | 'ditolak',
    oleh: string,
    catatan?: string
  ): { verifiedNominal: number; newSisa: number; isLunas: boolean } => {
    const target = portalOrders.find((o) => o.id === orderId);
    if (!target) {
      return { verifiedNominal: 0, newSisa: 0, isLunas: false };
    }

    const currentTerbayar = Math.min(target.totalEstimasi, Math.max(0, target.totalTerbayar ?? 0));
    const currentSisa = Math.max(0, target.totalEstimasi - currentTerbayar);
    const isPendingNow =
      target.statusPembayaran === 'MENUNGGU_VERIFIKASI_DP' ||
      target.statusPembayaran === 'MENUNGGU_VERIFIKASI_PELUNASAN';
    if (target.status === 'ditolak' || target.statusPembayaran === 'LUNAS' || !isPendingNow) {
      return { verifiedNominal: 0, newSisa: currentSisa, isLunas: currentSisa === 0 };
    }
    const pendingId = target.pembayaranPending?.id;
    const pendingNom =
      target.pembayaranPending?.nominal ??
      (tahap === 'pelunasan' ? currentSisa : Math.min(currentSisa, target.nominalDp || target.totalEstimasi));
    const verifiedNominal = Math.min(currentSisa, Math.max(0, Math.round(pendingNom)));
    const nowIso = new Date().toISOString();

    const bukti: PortalVerifikasiPembayaran = {
      status: hasil,
      waktuIso: nowIso,
      oleh,
      catatan: catatan?.trim() || undefined,
    };

    if (hasil === 'ditolak') {
      setPortalOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const nextHistory = (o.riwayatPembayaran ?? []).map((rp) =>
            o.pembayaranPending && rp.id === o.pembayaranPending.id
              ? { ...rp, status: 'ditolak' as const, verifikasi: bukti }
              : rp
          );
          const nextStatus: PortalStatusPembayaran =
            currentTerbayar > 0 ? 'TERVERIFIKASI_SEMENTARA' : 'DP_DITOLAK';
          return {
            ...o,
            ...(tahap === 'dp' ? { verifikasiDp: bukti } : { verifikasiPelunasan: bukti }),
            statusPembayaran: nextStatus,
            pembayaranPending: undefined,
            riwayatPembayaran: nextHistory,
          };
        })
      );
      return { verifiedNominal: 0, newSisa: currentSisa, isLunas: false };
    }

    const newTotalTerbayar = Math.min(target.totalEstimasi, currentTerbayar + verifiedNominal);
    const newSisa = Math.max(0, target.totalEstimasi - newTotalTerbayar);
    const isLunas = newSisa === 0;

    setPortalOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const livePendingStatus =
          o.statusPembayaran === 'MENUNGGU_VERIFIKASI_DP' ||
          o.statusPembayaran === 'MENUNGGU_VERIFIKASI_PELUNASAN';
        if (
          o.status === 'ditolak' ||
          o.statusPembayaran === 'LUNAS' ||
          !livePendingStatus ||
          (pendingId != null && o.pembayaranPending?.id !== pendingId)
        ) {
          return o;
        }
        const nextHistory = (o.riwayatPembayaran ?? []).map((rp) =>
          o.pembayaranPending && rp.id === o.pembayaranPending.id
            ? {
                ...rp,
                nominal: verifiedNominal,
                status: isLunas ? ('terverifikasi_lunas' as const) : ('terverifikasi_sementara' as const),
                verifikasi: bukti,
              }
            : rp
        );
        // Jika belum pernah tercatat di riwayat (misal verifikasi atas checkout awal), tambahkan item riwayat
        const ensuredHistory =
          o.pembayaranPending || nextHistory.length > 0
            ? nextHistory
            : [
                {
                  id: Date.now(),
                  tahapKe: 1,
                  jenis: isLunas ? ('penuh' as const) : ('dp' as const),
                  nominal: verifiedNominal,
                  waktuPengajuanIso: o.dpDikonfirmasiIso ?? o.createdAtIso,
                  pengirimBank: o.pengirimBank || 'Transfer Bank',
                  pengirimAtasNama: o.pengirimAtasNama || o.namaPemesan,
                  referensiTransfer: o.referensiTransfer || o.orderCode,
                  status: isLunas ? ('terverifikasi_lunas' as const) : ('terverifikasi_sementara' as const),
                  verifikasi: bukti,
                },
              ];

        const nextStatus: PortalStatusPembayaran = isLunas ? 'LUNAS' : 'TERVERIFIKASI_SEMENTARA';
        return {
          ...o,
          totalTerbayar: newTotalTerbayar,
          sisaPelunasan: newSisa,
          ...(isLunas ? { verifikasiPelunasan: bukti } : { verifikasiDp: bukti }),
          statusPembayaran: nextStatus,
          pembayaranPending: undefined,
          riwayatPembayaran: ensuredHistory,
        };
      })
    );

    return { verifiedNominal, newSisa, isLunas };
  };

  const updateOrderShipment = (orderId: number, payload: UpdateShipmentPayload) => {
    const nowIso = new Date().toISOString();
    const year = String(getCurrentYear());
    const stage = normalizeShipmentStage(payload.stage);
    setPortalOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const rawPct =
          stage === 'sampai'
            ? 100
            : payload.progressPct ?? STAGE_DEFAULT_PROGRESS[stage];
        const pct = Math.max(0, Math.min(100, Math.round(rawPct)));
        const defaultLocation =
          stage === 'proses'
            ? 'Gudang Pusat SIMAD Banjarnegara (Sedang Diproses)'
            : stage === 'kirim'
              ? `Dalam pengiriman menuju ${o.namaDesa}`
              : `${o.namaDesa} (${o.kecamatan})`;
        const defaultNote =
          stage === 'proses'
            ? 'Pesanan sedang diproses dan disiapkan oleh tim gudang.'
            : stage === 'kirim'
              ? `Pesanan sedang dikirim menuju ${o.namaDesa} (${o.kecamatan}).`
              : `Pesanan telah sampai di ${o.namaDesa}.`;
        const nextLoc = payload.currentLocation?.trim() || defaultLocation;
        const nextEvent: PortalShipmentEvent = {
          stage,
          waktuIso: nowIso,
          lokasi: nextLoc,
          keterangan: payload.keterangan?.trim() || defaultNote,
          petugas: payload.petugas?.trim() || payload.kurir?.trim() || o.shipmentKurir,
        };
        return {
          ...o,
          shipmentStage: stage,
          shipmentResi: payload.resi?.trim() || o.shipmentResi || `RESI-SMD-${year}-${String(o.id).padStart(3, '0')}`,
          shipmentKurir: payload.kurir !== undefined ? payload.kurir.trim() || undefined : o.shipmentKurir,
          shipmentKurirHp: payload.kurirHp !== undefined ? payload.kurirHp.trim() || undefined : o.shipmentKurirHp,
          shipmentCurrentLocation: nextLoc,
          shipmentEstimasiTiba: payload.estimasiTiba !== undefined ? payload.estimasiTiba.trim() || undefined : o.shipmentEstimasiTiba,
          shipmentProgressPct: pct,
          shipmentHistory: [...(o.shipmentHistory ?? []), nextEvent],
          ...(stage === 'sampai' && !o.shipmentReceivedIso
            ? {
                shipmentReceivedBy: payload.petugas?.trim() || o.namaPemesan,
                shipmentReceivedIso: nowIso,
              }
            : {}),
        };
      })
    );
  };

  const confirmOrderReceived = (orderId: number, receiverName: string) => {
    const nowIso = new Date().toISOString();
    setPortalOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const pic = receiverName.trim() || o.namaPemesan;
        const event: PortalShipmentEvent = {
          stage: 'sampai',
          waktuIso: nowIso,
          lokasi: `${o.namaDesa} (${o.kecamatan})`,
          keterangan: `Pesanan dikonfirmasi sudah sampai dan diterima oleh ${pic}.`,
          petugas: pic,
        };
        return {
          ...o,
          shipmentStage: 'sampai',
          shipmentProgressPct: 100,
          shipmentCurrentLocation: `Sudah diterima di ${o.namaDesa}`,
          shipmentReceivedBy: pic,
          shipmentReceivedIso: nowIso,
          shipmentHistory: [...(o.shipmentHistory ?? []), event],
        };
      })
    );
  };

  const restorePortalOrders = (orders: PortalOrderRecord[]) => {
    if (Array.isArray(orders)) {
      setPortalOrders(orders.map(normalizeOrderTracking));
    }
  };

  const resetPortalOrders = () => {
    setPortalOrders(INITIAL_SAMPLE_PORTAL_ORDERS);
    setCartsByUser({});
  };

  return (
    <PortalOrderContext.Provider
      value={{
        portalOrders,
        storageWarning,
        clearStorageWarning,
        submitPortalOrder,
        markOrderConverted,
        rejectPortalOrder,
        syncCancelFromTransaksi,
        syncPaymentFromPiutang,
        konfirmasiTransferPembayaran,
        verifikasiPembayaran,
        updateOrderShipment,
        confirmOrderReceived,
        getCart,
        getCartCount,
        addToCart,
        updateCartQty,
        removeFromCart,
        clearCart,
        restorePortalOrders,
        resetPortalOrders,
      }}
    >
      {children}
    </PortalOrderContext.Provider>
  );
};

export function usePortalOrders(): PortalOrderContextValue {
  const ctx = useContext(PortalOrderContext);
  if (!ctx) {
    throw new Error('usePortalOrders must be used within PortalOrderProvider');
  }
  return ctx;
}
