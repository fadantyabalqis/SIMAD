import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock,
  Landmark,
  Phone,
  Search,
  ShoppingBag,
  Truck,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { formatRupiah, useSimad } from '../../context/SimadContext';
import { useAuth } from '../../context/AuthContext';
import { usePortalOrders } from '../../context/PortalOrderContext';
import type { NavRoute } from '../../types/simad';
import type {
  PortalOrderPaymentMethod,
  PortalOrderRecord,
  PortalOrderStatus,
} from '../../types/portalOrder';
import {
  badgeClassStatusPembayaran,
  isPendingVerifyStatus,
  isVerifiedPartialStatus,
  labelStatusPembayaran,
} from '../../utils/pembayaran';
import { getDesaCode, resolveDesaCodeFromMaster } from '../../utils/invoiceCode';
import { getOffsetDateIso, getTodayIso } from '../../utils/dateHelper';
import { calculateSaldoBankSummary, resolveValidBankId } from '../../utils/saldoBank';
import { getSafeImageDataOrHttpUrl } from '../../utils/imageUpload';

interface PesananOnlineViewProps {
  onNavigate: (route: NavRoute) => void;
  onOpenTracking?: (orderId: number) => void;
}

export const PesananOnlineView: React.FC<PesananOnlineViewProps> = ({ onNavigate, onOpenTracking }) => {
  const { desaList, bankList, mutasiList, produkList, piutangList, createSale, payPiutang, addMutasi } = useSimad();
  const { currentProfile, canAccessRoute } = useAuth();
  const { portalOrders, markOrderConverted, rejectPortalOrder, verifikasiPembayaran } = usePortalOrders();

  const [statusFilter, setStatusFilter] = useState<'semua' | PortalOrderStatus>('semua');
  const [bayarFilter, setBayarFilter] = useState<'semua' | 'perlu_verifikasi' | 'lunas'>('semua');
  const [desaFilter, setDesaFilter] = useState<'semua' | 'manual' | number>('semua');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Active order drawer for review/conversion (derived by ID so status updates reflect live)
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const selectedOrder = useMemo(
    () => portalOrders.find((o) => o.id === selectedOrderId) ?? null,
    [portalOrders, selectedOrderId]
  );

  const activeBanks = useMemo(
    () => bankList.filter((b) => b.status === 'aktif'),
    [bankList]
  );

  const [targetDesaId, setTargetDesaId] = useState<number>(desaList[0]?.id ?? 1);
  const [targetBankId, setTargetBankId] = useState<number>(
    activeBanks[0]?.id ?? bankList[0]?.id ?? 1
  );
  const [payMethod, setPayMethod] = useState<PortalOrderPaymentMethod>('dp_pelunasan');
  const [dpAmount, setDpAmount] = useState<number>(0);
  const [dueDate, setDueDate] = useState<string>(() => getOffsetDateIso(14));
  const [rejectReason, setRejectReason] = useState<string>('');
  const [showRejectBox, setShowRejectBox] = useState(false);

  // Inline payment proof rejection & admin note state
  const [verifyRejectTahap, setVerifyRejectTahap] = useState<'dp' | 'pelunasan' | null>(null);
  const [verifyRejectNote, setVerifyRejectNote] = useState('');
  const [verifyNote, setVerifyNote] = useState('');

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return portalOrders.filter((o) => {
      if (statusFilter !== 'semua' && o.status !== statusFilter) return false;
      if (desaFilter === 'manual') {
        if (o.desaId != null) return false;
      } else if (typeof desaFilter === 'number' && o.desaId !== desaFilter) {
        return false;
      }
      if (bayarFilter === 'perlu_verifikasi') {
        if (!isPendingVerifyStatus(o.statusPembayaran)) {
          return false;
        }
      }
      if (bayarFilter === 'lunas' && o.statusPembayaran !== 'LUNAS') return false;
      const kodeDesa = resolveDesaCodeFromMaster(o.desaId, o.namaDesa, desaList, o.kodeDesa);
      if (
        q &&
        !o.orderCode.toLowerCase().includes(q) &&
        !kodeDesa.toLowerCase().includes(q) &&
        !(o.convertedInvoice ?? '').toLowerCase().includes(q) &&
        !o.namaDesa.toLowerCase().includes(q) &&
        !o.namaPemesan.toLowerCase().includes(q) &&
        !o.noWhatsapp.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [portalOrders, statusFilter, desaFilter, bayarFilter, search, desaList]);

  const waitingCount = portalOrders.filter((o) => o.status === 'menunggu').length;
  const convertedCount = portalOrders.filter((o) => o.status === 'dikonversi').length;
  const rejectedCount = portalOrders.filter((o) => o.status === 'ditolak').length;
  const perluVerifikasiCount = portalOrders.filter(
    (o) => o.status !== 'ditolak' && isPendingVerifyStatus(o.statusPembayaran)
  ).length;
  const perluVerifikasiNominal = portalOrders
    .filter((o) => o.status !== 'ditolak' && isPendingVerifyStatus(o.statusPembayaran))
    .reduce((s, o) => {
      const sisa = Math.max(0, o.totalEstimasi - Math.min(o.totalEstimasi, o.totalTerbayar ?? 0));
      const nom = o.pembayaranPending?.nominal ?? o.nominalDp ?? sisa;
      return s + Math.min(sisa, Math.max(0, nom));
    }, 0);

  const saldoSummary = useMemo(
    () => calculateSaldoBankSummary(bankList, mutasiList),
    [bankList, mutasiList]
  );
  const {
    totalSaldoAwal,
    totalPemasukan: totalMasuk,
    totalPengeluaran: totalKeluar,
    totalSaldoBank: saldoSaatIni,
  } = saldoSummary;

  const reconciledOrderIdsRef = useRef<Set<number>>(new Set());

  // Pastikan pembayaran portal yang sudah terverifikasi sebelum konversi POS selalu tercatat di mutasiList
  useEffect(() => {
    portalOrders.forEach((order) => {
      if (order.status !== 'menunggu') return;
      const terbayar = Math.min(order.totalEstimasi, Math.max(0, order.totalTerbayar ?? 0));
      if (terbayar <= 0) return;
      if (reconciledOrderIdsRef.current.has(order.id)) return;

      const refs = new Set(
        (order.riwayatPembayaran ?? [])
          .map((rp) => rp.referensiTransfer?.trim())
          .filter((x): x is string => Boolean(x) && x !== '-')
      );
      const recordedNominal = mutasiList
        .filter(
          (m) =>
            m.jenis === 'pemasukan' &&
            (m.keterangan.includes(order.orderCode) ||
              m.referensi === order.orderCode ||
              (m.referensi ? refs.has(m.referensi) : false))
        )
        .reduce((s, m) => s + m.nominal, 0);

      reconciledOrderIdsRef.current.add(order.id);
      const missing = Math.max(0, terbayar - recordedNominal);
      if (missing > 0) {
        const bankId = resolveValidBankId(bankList, order.rekeningAdmin?.rekeningId);
        addMutasi({
          bank_id: bankId,
          tanggal: getTodayIso(),
          jenis: 'pemasukan',
          nominal: missing,
          keterangan: `Sinkronisasi pembayaran portal ${order.orderCode} (${order.namaDesa})`,
          referensi: order.orderCode,
        });
      }
    });
  }, [portalOrders, mutasiList, activeBanks, bankList, addMutasi]);

  const openOrderModal = (order: PortalOrderRecord) => {
    setSelectedOrderId(order.id);
    const matchedDesa =
      (order.desaId && desaList.find((d) => d.id === order.desaId)) ||
      desaList.find((d) => d.nama_desa.toLowerCase() === order.namaDesa.toLowerCase()) ||
      desaList[0];
    setTargetDesaId(matchedDesa?.id ?? 1);
    setTargetBankId(
      order.rekeningAdmin?.rekeningId && activeBanks.some((b) => b.id === order.rekeningAdmin?.rekeningId)
        ? order.rekeningAdmin.rekeningId
        : activeBanks[0]?.id ?? bankList[0]?.id ?? 1
    );

    const totalTerbayar = Math.min(order.totalEstimasi, Math.max(0, order.totalTerbayar ?? 0));
    const isPaidFull = order.statusPembayaran === 'LUNAS' || totalTerbayar >= order.totalEstimasi;
    const nextMethod: PortalOrderPaymentMethod = isPaidFull
      ? 'tunai'
      : totalTerbayar > 0
        ? 'dp_pelunasan'
        : order.metodePembayaran;
    setPayMethod(nextMethod);
    setDpAmount(
      isPaidFull
        ? order.totalEstimasi
        : nextMethod === 'dp_pelunasan'
          ? totalTerbayar
          : 0
    );
    setDueDate(getOffsetDateIso(14));
    setRejectReason('');
    setShowRejectBox(false);
    setVerifyRejectTahap(null);
    setVerifyRejectNote('');
    setVerifyNote('');
  };

  const stockWarnings = useMemo(() => {
    if (!selectedOrder) return [];
    return selectedOrder.items
      .map((item) => {
        if (item.sourceType !== 'produk') return null;
        const prod = produkList.find((p) => p.id === item.sourceId);
        if (!prod || prod.jenis === 'layanan') return null;
        if (prod.stok_tersedia < item.qty) {
          return `${item.nama} (butuh ${item.qty} ${item.satuan}, stok tersisa ${prod.stok_tersedia})`;
        }
        return null;
      })
      .filter((x): x is string => Boolean(x));
  }, [selectedOrder, produkList]);

  const handleConvertToPos = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || selectedOrder.status !== 'menunggu') return;

    const rawItems = selectedOrder.items.map((item) => {
      const matchedProd =
        item.sourceType === 'produk'
          ? produkList.find((p) => p.id === item.sourceId)
          : undefined;
      return {
        produk_id: matchedProd ? matchedProd.id : 100000 + item.sourceId,
        nama_item: item.nama,
        qty: item.qty,
        harga: item.harga,
      };
    });

    // Jika pesanan portal memiliki diskon promo, tambahkan baris diskon terpisah agar total POS
    // selalu persis sama dengan selectedOrder.totalEstimasi (bebas selisih pembulatan per unit)
    const rawSubtotal = rawItems.reduce((s, it) => s + it.qty * it.harga, 0);
    const diskonDelta = Math.max(0, rawSubtotal - selectedOrder.totalEstimasi);
    const saleItems =
      diskonDelta > 0
        ? [
            ...rawItems,
            {
              produk_id: 0,
              nama_item: `Diskon Promo${selectedOrder.promoJudul ? ` (${selectedOrder.promoJudul})` : ''}${
                selectedOrder.diskonPersen ? ` -${selectedOrder.diskonPersen}%` : ''
              }`,
              qty: 1,
              harga: -diskonDelta,
            },
          ]
        : rawItems;

    const verifiedPaid = Math.min(
      selectedOrder.totalEstimasi,
      Math.max(0, Math.round(selectedOrder.totalTerbayar ?? 0))
    );
    const effectiveMethod: PortalOrderPaymentMethod =
      verifiedPaid >= selectedOrder.totalEstimasi
        ? 'tunai'
        : verifiedPaid > 0 && payMethod === 'tempo'
          ? 'dp_pelunasan'
          : payMethod;
    const requestedPaid =
      effectiveMethod === 'tunai'
        ? selectedOrder.totalEstimasi
        : effectiveMethod === 'tempo'
          ? 0
          : Math.min(selectedOrder.totalEstimasi, Math.max(verifiedPaid, Math.round(dpAmount || 0)));

    const promoSuffix =
      selectedOrder.diskonNominal && selectedOrder.diskonNominal > 0
        ? ` | Promo ${selectedOrder.promoJudul ?? ''} (-${formatRupiah(selectedOrder.diskonNominal)})`
        : '';

    const createdTx = createSale({
      desa_id: targetDesaId,
      metode_pembayaran: effectiveMethod,
      dp_amount: requestedPaid,
      jatuh_tempo: effectiveMethod === 'tunai' ? null : dueDate,
      catatan: `Pesanan Portal ${selectedOrder.orderCode} — ${selectedOrder.namaPemesan} (${selectedOrder.jabatanPemesan}, WA: ${selectedOrder.noWhatsapp})${promoSuffix}${selectedOrder.catatan ? ` | ${selectedOrder.catatan}` : ''}`,
      bank_id: targetBankId,
      items: saleItems,
      skipMutasiAmount: verifiedPaid,
    });

    markOrderConverted(
      selectedOrder.id,
      createdTx.nomor_invoice,
      currentProfile?.namaLengkap ?? 'Administrator',
      createdTx.id,
      {
        totalTerbayar: createdTx.dp_amount,
        isLunas: createdTx.sisa_amount === 0,
      }
    );
    setNotice(
      `Pesanan ${selectedOrder.orderCode} berhasil dikonversi menjadi transaksi resmi ${createdTx.nomor_invoice}.`
    );
    setSelectedOrderId(null);
  };

  const handleRejectOrder = () => {
    if (!selectedOrder || selectedOrder.status !== 'menunggu') return;
    const verifiedPaid = Math.min(
      selectedOrder.totalEstimasi,
      Math.max(0, Math.round(selectedOrder.totalTerbayar ?? 0))
    );
    let refunded = false;
    if (verifiedPaid > 0) {
      const refundRef = `REFUND-${selectedOrder.orderCode}`;
      const alreadyRefunded = mutasiList.some(
        (m) => m.jenis === 'pengeluaran' && m.referensi === refundRef
      );
      if (!alreadyRefunded) {
        const origMutasi = mutasiList.find(
          (m) =>
            m.jenis === 'pemasukan' &&
            (m.referensi === selectedOrder.orderCode ||
              m.keterangan.includes(selectedOrder.orderCode))
        );
        const refundBankId = resolveValidBankId(
          bankList,
          origMutasi?.bank_id ?? selectedOrder.rekeningAdmin?.rekeningId
        );
        addMutasi({
          bank_id: refundBankId,
          tanggal: getTodayIso(),
          jenis: 'pengeluaran',
          nominal: verifiedPaid,
          keterangan: `Refund penolakan pesanan portal ${selectedOrder.orderCode} (${selectedOrder.namaDesa})`,
          referensi: refundRef,
        });
        refunded = true;
      }
    }
    rejectPortalOrder(selectedOrder.id, rejectReason);
    setNotice(
      refunded
        ? `Pesanan ${selectedOrder.orderCode} ditolak dan dana terverifikasi sebesar ${formatRupiah(
            verifiedPaid
          )} otomatis dicatat sebagai mutasi refund (pengeluaran kas).`
        : `Pesanan ${selectedOrder.orderCode} ditandai sebagai ditolak.`
    );
    setSelectedOrderId(null);
  };

  const handleVerifikasiSetuju = (order: PortalOrderRecord, tahap: 'dp' | 'pelunasan') => {
    const actorName = currentProfile?.namaLengkap ?? 'Administrator';
    const noteText = verifyNote.trim() || undefined;
    const res = verifikasiPembayaran(
      order.id,
      tahap,
      'terverifikasi',
      actorName,
      noteText
    );
    if (res.verifiedNominal <= 0) {
      return;
    }

    if (res.isLunas) {
      setPayMethod('tunai');
      setDpAmount(order.totalEstimasi);
    } else {
      setPayMethod('dp_pelunasan');
      setDpAmount(Math.max(0, order.totalEstimasi - res.newSisa));
    }

    let syncedPiutang = false;
    const resolvedBankId =
      (order.rekeningAdmin?.rekeningId &&
      activeBanks.some((b) => b.id === order.rekeningAdmin?.rekeningId)
        ? order.rekeningAdmin.rekeningId
        : activeBanks[0]?.id ?? bankList[0]?.id) ?? 1;

    if (order.status === 'dikonversi' && res.verifiedNominal > 0) {
      const linkedPiutang = piutangList.find(
        (p) =>
          p.status === 'belum_lunas' &&
          ((order.convertedTransaksiId && p.transaksi_id === order.convertedTransaksiId) ||
            (order.convertedInvoice && p.nomor_invoice === order.convertedInvoice))
      );
      if (linkedPiutang && linkedPiutang.sisa_piutang > 0) {
        const payNominal = Math.min(linkedPiutang.sisa_piutang, res.verifiedNominal);
        payPiutang(linkedPiutang.id, payNominal, resolvedBankId, {
          pengirim_bank: order.pembayaranPending?.pengirimBank || order.pengirimBank,
          pengirim_atas_nama: order.pembayaranPending?.pengirimAtasNama || order.pengirimAtasNama,
          referensi_transfer: order.pembayaranPending?.referensiTransfer || order.referensiTransfer,
          catatan: noteText,
          admin_name: actorName,
        });
        syncedPiutang = true;
      }
    }

    if (!syncedPiutang && res.verifiedNominal > 0) {
      reconciledOrderIdsRef.current.add(order.id);
      addMutasi({
        bank_id: resolvedBankId,
        tanggal: getTodayIso(),
        jenis: 'pemasukan',
        nominal: res.verifiedNominal,
        keterangan: `${res.isLunas ? 'Pembayaran lunas' : 'Verifikasi sementara DP/cicilan'} portal ${order.orderCode} (${order.namaDesa})`,
        referensi: order.pembayaranPending?.referensiTransfer || order.orderCode,
      });
    }

    setVerifyRejectTahap(null);
    setVerifyRejectNote('');
    setVerifyNote('');
    setNotice(
      res.isLunas
        ? `Pembayaran sebesar ${formatRupiah(res.verifiedNominal)} untuk ${order.orderCode} diverifikasi LUNAS${
            syncedPiutang ? ' dan piutang terkait otomatis dilunasi.' : '.'
          }`
        : `Verifikasi sementara berhasil untuk ${order.orderCode}: tercatat +${formatRupiah(
            res.verifiedNominal
          )} (sisa hutang/tagihan ${formatRupiah(res.newSisa)}, belum lunas)${
            syncedPiutang ? ' & cicilan piutang ikut dicatat.' : '.'
          }`
    );
  };

  const handleSubmitTolakBayar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !verifyRejectTahap) return;
    verifikasiPembayaran(
      selectedOrder.id,
      verifyRejectTahap,
      'ditolak',
      currentProfile?.namaLengkap ?? 'Administrator',
      verifyRejectNote.trim() || 'Nominal atau bukti transfer belum sesuai mutasi bank.'
    );
    setNotice(
      `Bukti ${verifyRejectTahap === 'dp' ? 'DP' : 'pelunasan'} pesanan ${selectedOrder.orderCode} ditolak. Pembeli dapat mengajukan konfirmasi ulang.`
    );
    setVerifyRejectTahap(null);
    setVerifyRejectNote('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Pesanan Online Masuk</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Tinjau pengajuan pesanan dari Portal Katalog Desa dan konversi langsung ke transaksi POS
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('transaksi')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          Lihat Penjualan Produk
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {notice && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Menunggu Diproses</div>
          <div className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
            {waitingCount} Order
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Sudah Dikonversi ke POS</div>
          <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
            {convertedCount} Order
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Ditolak</div>
          <div className="text-2xl font-bold text-slate-700 dark:text-slate-200 mt-1 tabular-nums">
            {rejectedCount} Order
          </div>
        </div>
        <div className="bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-600 dark:text-amber-300">Perlu Verifikasi Bayar</div>
          <div className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
            {perluVerifikasiCount} Transfer
          </div>
          <div className="text-[11px] text-slate-500 dark:text-amber-300/80 mt-0.5 font-mono-tabular">
            {perluVerifikasiCount > 0
              ? `${formatRupiah(perluVerifikasiNominal)} menunggu cek mutasi`
              : 'DP / Pelunasan menunggu cek mutasi'}
          </div>
        </div>
        <div
          className={`rounded-xl p-5 border ${
            saldoSaatIni < 0
              ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800'
              : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className={`text-xs font-semibold ${
                saldoSaatIni < 0 ? 'text-rose-800 dark:text-rose-300' : 'text-emerald-800 dark:text-emerald-300'
              }`}
            >
              Saldo Saat Ini (Saldo Bank)
            </div>
            {canAccessRoute('saldo-bank') && (
              <button
                type="button"
                onClick={() => onNavigate('saldo-bank')}
                className={`text-[11px] font-semibold underline underline-offset-2 ${
                  saldoSaatIni < 0
                    ? 'text-rose-700 dark:text-rose-400 hover:text-rose-900 dark:hover:text-rose-200'
                    : 'text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-200'
                }`}
              >
                Detail
              </button>
            )}
          </div>
          <div
            className={`text-2xl font-bold mt-1 font-mono-tabular ${
              saldoSaatIni < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatRupiah(saldoSaatIni)}
          </div>
          <div
            className={`text-[11px] mt-0.5 font-mono-tabular ${
              saldoSaatIni < 0 ? 'text-rose-800/80 dark:text-rose-300/80' : 'text-emerald-800/80 dark:text-emerald-300/80'
            }`}
          >
            {totalSaldoAwal !== 0 ? `Awal ${formatRupiah(totalSaldoAwal)} · ` : ''}
            Masuk +{formatRupiah(totalMasuk)} · Keluar -{formatRupiah(totalKeluar)}
          </div>
          {perluVerifikasiNominal > 0 && (
            <div className="text-[11px] text-amber-700 dark:text-amber-400 font-medium mt-1 font-mono-tabular">
              +{formatRupiah(perluVerifikasiNominal)} menunggu verifikasi
            </div>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'semua', label: 'Semua' },
              { key: 'menunggu', label: 'Menunggu' },
              { key: 'dikonversi', label: 'Dikonversi ke POS' },
              { key: 'ditolak', label: 'Ditolak' },
            ] as { key: 'semua' | PortalOrderStatus; label: string }[]
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                statusFilter === tab.key
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}

          <span className="hidden lg:block h-5 w-px bg-slate-200 dark:bg-slate-700" />

          {(
            [
              { key: 'semua', label: 'Semua Pembayaran' },
              { key: 'perlu_verifikasi', label: 'Perlu Verifikasi Transfer' },
              { key: 'lunas', label: 'Lunas' },
            ] as { key: 'semua' | 'perlu_verifikasi' | 'lunas'; label: string }[]
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setBayarFilter(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                bayarFilter === tab.key
                  ? 'bg-slate-900 dark:bg-slate-700 border-slate-900 dark:border-slate-600 text-white'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {tab.key !== 'semua' && <Banknote className="w-3.5 h-3.5" />}
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
          <select
            value={String(desaFilter)}
            onChange={(e) => {
              const v = e.target.value;
              setDesaFilter(v === 'semua' ? 'semua' : v === 'manual' ? 'manual' : Number(v));
            }}
            className="px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 sm:w-56"
            aria-label="Filter desa berdasarkan kode desa"
          >
            <option value="semua">Semua Desa ({portalOrders.length})</option>
            {desaList.map((d) => (
              <option key={d.id} value={String(d.id)}>
                {getDesaCode(d.nama_desa, d.id)} · {d.nama_desa}
              </option>
            ))}
            <option value="manual">Manual / Non-Master Desa</option>
          </select>

          <div className="relative w-full lg:w-64">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode order, kode desa, invoice..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="table-wrap">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Kode Order</th>
                <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                <th className="py-3 px-4 whitespace-nowrap">Pemesan &amp; WhatsApp</th>
                <th className="py-3 px-4 whitespace-nowrap">Item</th>
                <th className="py-3 px-4 whitespace-nowrap">Rencana Bayar</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Estimasi Total</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                    Belum ada pesanan online desa yang sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                        {order.orderCode}
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 font-mono-tabular">
                        {order.createdAtIso.slice(0, 10)}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{order.namaDesa}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-blue-700 dark:text-blue-400">
                          {resolveDesaCodeFromMaster(order.desaId, order.namaDesa, desaList, order.kodeDesa)}
                        </span>{' '}
                        · {order.kecamatan}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {order.namaPemesan}{' '}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                          · {order.jabatanPemesan}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular flex items-center gap-2 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {order.noWhatsapp}
                        </span>
                        {order.channel === 'pembeli_login' && (
                          <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-medium">
                            <User className="w-3 h-3" />
                            @{order.buyerUsername ?? 'pembeli'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                      {order.items.reduce((s, it) => s + it.qty, 0)} unit ({order.items.length}{' '}
                      jenis)
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700 dark:text-slate-300">
                      <div className="capitalize">
                        {order.metodePembayaran.replace('_', ' / ')}
                        {order.jalurPembayaran === 'TRANSFER_BANK' && (
                          <span className="ml-1 font-semibold text-emerald-700 dark:text-emerald-400">· Transfer</span>
                        )}
                      </div>
                      {order.statusPembayaran && (
                        <div
                          className={`mt-1 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${badgeClassStatusPembayaran(order.statusPembayaran)}`}
                        >
                          <Banknote className="w-3 h-3" />
                          {labelStatusPembayaran(order.statusPembayaran)}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                      {formatRupiah(order.totalEstimasi)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold">
                      {order.status === 'menunggu' ? (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5" />
                          Menunggu
                        </span>
                      ) : order.status === 'dikonversi' ? (
                        <div>
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Masuk POS
                          </span>
                          {order.convertedInvoice && (
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {order.convertedInvoice}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                          <XCircle className="w-3.5 h-3.5" />
                          Ditolak
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={() => openOrderModal(order)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                          order.status === 'menunggu'
                            ? 'bg-blue-600 text-white hover:bg-blue-700'
                            : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        {order.status === 'menunggu' ? 'Proses ke POS' : 'Lihat Detail'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Review & Conversion Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/75 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <div className="text-xs font-mono font-semibold text-blue-700 dark:text-blue-400">
                  {selectedOrder.orderCode} · Kode Desa{' '}
                  {resolveDesaCodeFromMaster(
                    selectedOrder.desaId,
                    selectedOrder.namaDesa,
                    desaList,
                    selectedOrder.kodeDesa
                  )}
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  Detail Pesanan · {selectedOrder.namaDesa}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Pemesan: {selectedOrder.namaPemesan} ({selectedOrder.jabatanPemesan}) · WA{' '}
                  {selectedOrder.noWhatsapp}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Item list */}
            <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold">
                    <th className="py-2.5 px-3">Item</th>
                    <th className="py-2.5 px-3 text-center">Qty</th>
                    <th className="py-2.5 px-3 text-right">Harga</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedOrder.items.map((it) => (
                    <tr key={it.key}>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{it.nama}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 uppercase">
                          {it.sourceType} · {it.kode}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center font-mono-tabular text-slate-700 dark:text-slate-300">
                        {it.qty} {it.satuan}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-700 dark:text-slate-300">
                        {formatRupiah(it.harga)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                        {formatRupiah(it.harga * it.qty)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  {selectedOrder.diskonNominal != null && selectedOrder.diskonNominal > 0 && (
                    <tr className="border-t border-slate-100 dark:border-slate-800 text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/30">
                      <td colSpan={3} className="py-2 px-3 text-right font-medium">
                        Promo {selectedOrder.promoJudul ? `(${selectedOrder.promoJudul})` : ''} -{selectedOrder.diskonPersen ?? 0}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular font-semibold">
                        -{formatRupiah(selectedOrder.diskonNominal)}
                      </td>
                    </tr>
                  )}
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 font-bold">
                    <td colSpan={3} className="py-2.5 px-3 text-right text-slate-700 dark:text-slate-200">
                      Total Estimasi
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-tabular text-slate-900 dark:text-slate-100">
                      {formatRupiah(selectedOrder.totalEstimasi)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {stockWarnings.length > 0 && selectedOrder.status === 'menunggu' && (
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <span className="font-semibold">Perhatian Stok:</span> {stockWarnings.join('; ')}.
                  Segera buat PO pengadaan jika stok gudang perlu ditambah.
                </div>
              </div>
            )}

            {selectedOrder.catatan && (
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-slate-100">Catatan Desa:</span>{' '}
                {selectedOrder.catatan}
              </div>
            )}

            {/* Verifikasi Pembayaran Transfer — DP, Tempo & Cicilan Bertahap */}
            {(selectedOrder.jalurPembayaran === 'TRANSFER_BANK' ||
              selectedOrder.metodePembayaran === 'tempo' ||
              (selectedOrder.totalTerbayar ?? 0) > 0 ||
              selectedOrder.pembayaranPending) &&
              selectedOrder.statusPembayaran && (() => {
                const totalTerbayar = Math.min(
                  selectedOrder.totalEstimasi,
                  Math.max(0, selectedOrder.totalTerbayar ?? 0)
                );
                const sisaTagihan = Math.max(0, selectedOrder.totalEstimasi - totalTerbayar);
                const isPending = isPendingVerifyStatus(selectedOrder.statusPembayaran);
                const isPartial = isVerifiedPartialStatus(selectedOrder.statusPembayaran);
                const activeTahap: 'dp' | 'pelunasan' =
                  selectedOrder.statusPembayaran === 'MENUNGGU_VERIFIKASI_DP' ? 'dp' : 'pelunasan';
                const pendingNom =
                  selectedOrder.pembayaranPending?.nominal ??
                  (activeTahap === 'pelunasan'
                    ? sisaTagihan
                    : Math.min(sisaTagihan, selectedOrder.nominalDp || selectedOrder.totalEstimasi));
                const sisaSetelahVerif = Math.max(0, sisaTagihan - pendingNom);

                return (
                  <div className="border border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/30 rounded-xl p-4 space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                        <Landmark className="w-4 h-4" />
                        Verifikasi Pembayaran &amp; Cicilan Desa
                      </div>
                      <span
                        className={`ml-auto inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${badgeClassStatusPembayaran(selectedOrder.statusPembayaran)}`}
                      >
                        <Banknote className="w-3 h-3" />
                        {labelStatusPembayaran(selectedOrder.statusPembayaran)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                      <div className="bg-white dark:bg-slate-800/80 border border-emerald-100 dark:border-emerald-900 rounded-lg p-2.5">
                        <div className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500">
                          Total Pesanan
                        </div>
                        <div className="mt-0.5 font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                          {formatRupiah(selectedOrder.totalEstimasi)}
                        </div>
                      </div>
                      <div className="bg-white dark:bg-slate-800/80 border border-emerald-100 dark:border-emerald-900 rounded-lg p-2.5">
                        <div className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500">
                          Sudah Terverifikasi
                        </div>
                        <div className="mt-0.5 font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400">
                          {formatRupiah(totalTerbayar)}
                        </div>
                      </div>
                      <div className="bg-white dark:bg-slate-800/80 border border-emerald-100 dark:border-emerald-900 rounded-lg p-2.5">
                        <div className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500">
                          Sisa Hutang / Tagihan
                        </div>
                        <div className="mt-0.5 font-mono-tabular font-bold text-rose-700 dark:text-rose-400">
                          {formatRupiah(sisaTagihan)}
                        </div>
                      </div>
                      {selectedOrder.rekeningAdmin && (
                        <div className="bg-white dark:bg-slate-800/80 border border-emerald-100 dark:border-emerald-900 rounded-lg p-2.5">
                          <div className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500">
                            Rekening Tujuan
                          </div>
                          <div className="mt-0.5 font-semibold text-slate-800 dark:text-slate-200">
                            {selectedOrder.rekeningAdmin.namaBank}
                          </div>
                          <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate">
                            {selectedOrder.rekeningAdmin.nomorRekening}
                          </div>
                        </div>
                      )}
                    </div>

                    {(selectedOrder.pembayaranPending ||
                      selectedOrder.pengirimAtasNama ||
                      selectedOrder.pengirimBank ||
                      selectedOrder.referensiTransfer ||
                      selectedOrder.buktiTransferDataUrl) && (
                      <div className="bg-white dark:bg-slate-800/80 border border-emerald-100 dark:border-emerald-900 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="space-y-0.5">
                          <div className="text-[10px] font-semibold uppercase text-slate-400 dark:text-slate-500">
                            {selectedOrder.pembayaranPending
                              ? `Pengajuan Pembayaran Tahap #${selectedOrder.pembayaranPending.tahapKe} (${selectedOrder.pembayaranPending.jenis.toUpperCase()})`
                              : 'Data Pengirim Transfer'}
                          </div>
                          {selectedOrder.pembayaranPending && (
                            <div className="font-mono-tabular text-sm font-bold text-blue-700 dark:text-blue-400">
                              Nominal Diajukan: {formatRupiah(selectedOrder.pembayaranPending.nominal)}
                              {sisaSetelahVerif > 0
                                ? ` · Sisa Setelah Verifikasi: ${formatRupiah(sisaSetelahVerif)}`
                                : ' · Menutup Seluruh Sisa Tagihan'}
                            </div>
                          )}
                          <div className="font-semibold text-slate-800 dark:text-slate-200">
                            {selectedOrder.pembayaranPending?.pengirimAtasNama || selectedOrder.pengirimAtasNama || '-'}{' '}
                            {selectedOrder.pembayaranPending?.pengirimBank || selectedOrder.pengirimBank
                              ? `(${selectedOrder.pembayaranPending?.pengirimBank || selectedOrder.pengirimBank})`
                              : ''}
                          </div>
                          {(selectedOrder.pembayaranPending?.referensiTransfer || selectedOrder.referensiTransfer) && (
                            <div className="text-slate-600 dark:text-slate-400 font-mono">
                              Ref: {selectedOrder.pembayaranPending?.referensiTransfer || selectedOrder.referensiTransfer}
                            </div>
                          )}
                          {(selectedOrder.pembayaranPending?.catatanTransfer || selectedOrder.catatanTransfer) && (
                            <div className="text-slate-600 dark:text-slate-400">
                              Catatan: {selectedOrder.pembayaranPending?.catatanTransfer || selectedOrder.catatanTransfer}
                            </div>
                          )}
                        </div>
                        {(() => {
                          const safeProofUrl = getSafeImageDataOrHttpUrl(
                            selectedOrder.pembayaranPending?.buktiTransferDataUrl || selectedOrder.buktiTransferDataUrl
                          );
                          if (!safeProofUrl) return null;
                          return (
                            <a
                              href={safeProofUrl}
                              download={
                                selectedOrder.pembayaranPending?.buktiTransferFileName ||
                                selectedOrder.buktiTransferFileName ||
                                `bukti-${selectedOrder.orderCode}.png`
                              }
                              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:bg-slate-50 dark:hover:bg-slate-700"
                              title="Unduh lampiran bukti transfer"
                            >
                              <img
                                src={safeProofUrl}
                                alt="Lampiran bukti transfer"
                                className="w-14 h-14 object-cover rounded"
                              />
                              <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 pr-1">
                                Unduh Bukti
                              </span>
                            </a>
                          );
                        })()}
                      </div>
                    )}

                    {selectedOrder.riwayatPembayaran && selectedOrder.riwayatPembayaran.length > 0 && (
                      <div className="bg-white dark:bg-slate-800/80 border border-emerald-100 dark:border-emerald-900 rounded-lg p-3 space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                          Riwayat Cicilan &amp; Verifikasi ({selectedOrder.riwayatPembayaran.length})
                        </div>
                        <div className="space-y-1.5 max-h-40 overflow-y-auto">
                          {selectedOrder.riwayatPembayaran.map((rp) => (
                            <div
                              key={rp.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 text-[11px]"
                            >
                              <div>
                                <span className="font-semibold text-slate-900 dark:text-slate-100">
                                  #{rp.tahapKe} ({rp.jenis.toUpperCase()}) · {formatRupiah(rp.nominal)}
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  {' '}· {rp.pengirimBank} · Ref {rp.referensiTransfer}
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
                                    ? 'Verifikasi Sementara (Belum Lunas)'
                                    : rp.status === 'ditolak'
                                      ? 'Ditolak'
                                      : 'Menunggu Verifikasi'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Inline rejection box for payment proof */}
                    {verifyRejectTahap && (
                      <form onSubmit={handleSubmitTolakBayar} className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-lg p-3 space-y-2">
                        <label className="block text-xs font-semibold text-rose-800 dark:text-rose-300">
                          Alasan Penolakan Bukti Pembayaran
                        </label>
                        <input
                          type="text"
                          required
                          value={verifyRejectNote}
                          onChange={(e) => setVerifyRejectNote(e.target.value)}
                          placeholder="Contoh: Mutasi transfer belum ditemukan / nominal kurang"
                          className="w-full px-3 py-2 text-xs border border-rose-200 dark:border-rose-800 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setVerifyRejectTahap(null);
                              setVerifyRejectNote('');
                            }}
                            className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                          >
                            Konfirmasi Tolak Bukti
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Tombol verifikasi sementara / lunas */}
                    {!verifyRejectTahap && (
                      <div className="space-y-2">
                        {isPending && (
                          <>
                            <input
                              type="text"
                              value={verifyNote}
                              onChange={(e) => setVerifyNote(e.target.value)}
                              placeholder="Catatan verifikasi admin (opsional, misal: Mutasi BSI tahap 1 cocok)"
                              className="w-full px-3 py-2 text-xs border border-emerald-200 dark:border-emerald-800 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                            />
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => handleVerifikasiSetuju(selectedOrder, activeTahap)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {sisaSetelahVerif > 0
                                  ? `Verifikasi Sementara (${formatRupiah(pendingNom)}) — Sisa ${formatRupiah(sisaSetelahVerif)}`
                                  : `Verifikasi Pelunasan (${formatRupiah(pendingNom)}) — Tandai LUNAS`}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setVerifyRejectTahap(activeTahap);
                                  setVerifyRejectNote('');
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-800 border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Tolak Bukti Transfer
                              </button>
                            </div>
                          </>
                        )}
                        {selectedOrder.statusPembayaran === 'MENUNGGU_PEMBAYARAN_DP' && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Desa belum mengonfirmasi transfer pembayaran. Desa dapat menyetor pembayaran secara penuh atau bertahap melalui Halaman Transfer.
                          </p>
                        )}
                        {isPartial && (
                          <p className="text-[11px] text-blue-700 dark:text-blue-400 font-medium">
                            Terverifikasi sementara sebesar {formatRupiah(totalTerbayar)}. Sisa {formatRupiah(sisaTagihan)} masih tercatat belum lunas sampai desa mengirim pelunasan berikutnya.
                          </p>
                        )}
                        {selectedOrder.statusPembayaran === 'DP_DITOLAK' && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">
                            Bukti transfer ditolak — desa dapat mengajukan konfirmasi ulang lewat Halaman Transfer.
                          </p>
                        )}
                        {selectedOrder.statusPembayaran === 'LUNAS' && (
                          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Pembayaran pesanan ini sudah LUNAS.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

            {selectedOrder.status === 'menunggu' ? (
              <form onSubmit={handleConvertToPos} className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Pengaturan Konversi ke Transaksi / POS
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Desa Tujuan di Sistem
                    </label>
                    <select
                      value={targetDesaId}
                      onChange={(e) => setTargetDesaId(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {desaList.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.nama_desa} ({d.kecamatan})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Rekening Bank Penerima
                    </label>
                    <select
                      value={targetBankId}
                      onChange={(e) => setTargetBankId(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {activeBanks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.nama_bank} ({b.jenis})
                        </option>
                      ))}
                    </select>
                  </div>

                  {(() => {
                    const verifiedFloor = Math.min(
                      selectedOrder.totalEstimasi,
                      Math.max(0, Math.round(selectedOrder.totalTerbayar ?? 0))
                    );
                    const fullyVerified = verifiedFloor >= selectedOrder.totalEstimasi;
                    return (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Metode Pembayaran Resmi
                          </label>
                          <select
                            value={fullyVerified ? 'tunai' : payMethod}
                            disabled={fullyVerified}
                            onChange={(e) => {
                              const next = e.target.value as PortalOrderPaymentMethod;
                              if (verifiedFloor > 0 && next === 'tempo') return;
                              setPayMethod(next);
                              if (next === 'tunai') {
                                setDpAmount(selectedOrder.totalEstimasi);
                              } else if (next === 'tempo') {
                                setDpAmount(0);
                              } else {
                                setDpAmount(verifiedFloor);
                              }
                            }}
                            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/40 disabled:text-slate-500 dark:disabled:text-slate-400"
                          >
                            <option value="tunai">Tunai (Lunas)</option>
                            <option value="dp_pelunasan">DP / Cicilan Bertahap</option>
                            <option value="tempo" disabled={verifiedFloor > 0}>
                              Tempo (Piutang Penuh){verifiedFloor > 0 ? ' — sudah ada pembayaran masuk' : ''}
                            </option>
                          </select>
                        </div>

                        {!fullyVerified && payMethod === 'dp_pelunasan' && (
                          <div>
                            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                              Total Terbayar Terverifikasi Saat Ini (Rp)
                            </label>
                            <input
                              type="number"
                              min={verifiedFloor}
                              max={selectedOrder.totalEstimasi}
                              value={Math.max(verifiedFloor, dpAmount)}
                              onChange={(e) =>
                                setDpAmount(
                                  Math.min(
                                    selectedOrder.totalEstimasi,
                                    Math.max(verifiedFloor, Math.round(Number(e.target.value) || 0))
                                  )
                                )
                              }
                              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                            />
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              Minimal sesuai terverifikasi portal:{' '}
                              <strong className="font-mono-tabular">{formatRupiah(verifiedFloor)}</strong>. Sisa{' '}
                              <strong className="font-mono-tabular">
                                {formatRupiah(Math.max(0, selectedOrder.totalEstimasi - Math.max(verifiedFloor, dpAmount)))}
                              </strong>{' '}
                              otomatis masuk Piutang Desa agar desa dapat terus mencicil.
                            </p>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {payMethod !== 'tunai' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Jatuh Tempo
                      </label>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>

                {(() => {
                  const targetDesa = desaList.find((d) => d.id === targetDesaId);
                  if (!targetDesa) return null;
                  const openPiutangDesa = piutangList
                    .filter((p) => p.desa_id === targetDesaId && p.status === 'belum_lunas')
                    .reduce((s, p) => s + p.sisa_piutang, 0);
                  const addedSisa =
                    payMethod === 'tunai'
                      ? 0
                      : payMethod === 'tempo'
                        ? selectedOrder.totalEstimasi
                        : Math.max(0, selectedOrder.totalEstimasi - dpAmount);
                  if (addedSisa <= 0 || openPiutangDesa + addedSisa <= targetDesa.limit_kredit) return null;
                  return (
                    <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                      <div>
                        <span className="font-semibold">Melebihi Limit Kredit Desa:</span> Total piutang{' '}
                        {targetDesa.nama_desa} akan menjadi{' '}
                        <span className="font-mono-tabular font-bold">
                          {formatRupiah(openPiutangDesa + addedSisa)}
                        </span>{' '}
                        (limit{' '}
                        <span className="font-mono-tabular font-semibold">
                          {formatRupiah(targetDesa.limit_kredit)}
                        </span>
                        ). Pertimbangkan meminta DP lebih besar atau pelunasan terlebih dahulu.
                      </div>
                    </div>
                  );
                })()}

                {showRejectBox && (
                  <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl p-3 space-y-2">
                    <label className="block text-xs font-semibold text-rose-900 dark:text-rose-200">
                      Alasan Penolakan (opsional)
                    </label>
                    {(selectedOrder.totalTerbayar ?? 0) > 0 && (
                      <p className="text-[11px] text-rose-800 dark:text-rose-200 bg-white/80 dark:bg-slate-900/70 border border-rose-200 dark:border-rose-800 rounded-lg px-2.5 py-1.5">
                        Pesanan ini memiliki pembayaran terverifikasi sebesar{' '}
                        <strong className="font-mono-tabular">
                          {formatRupiah(Math.min(selectedOrder.totalEstimasi, selectedOrder.totalTerbayar ?? 0))}
                        </strong>
                        . Menolak pesanan akan otomatis mencatat mutasi refund (pengeluaran kas) sebesar nominal tersebut.
                      </p>
                    )}
                    <input
                      type="text"
                      placeholder="Contoh: Pesanan duplikat atau dibatalkan oleh desa"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-rose-200 dark:border-rose-800 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowRejectBox(false)}
                        className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        onClick={handleRejectOrder}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
                      >
                        Konfirmasi Tolak
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  {!showRejectBox ? (
                    <button
                      type="button"
                      onClick={() => setShowRejectBox(true)}
                      className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      Tolak Pesanan
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    Konversi ke Transaksi &amp; Invoice Resmi
                  </button>
                </div>
              </form>
            ) : (
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Status</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 capitalize">
                    {selectedOrder.status === 'dikonversi'
                      ? 'Sudah Dikonversi ke POS'
                      : 'Ditolak'}
                  </span>
                </div>
                {selectedOrder.convertedInvoice && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Nomor Invoice Resmi</span>
                    <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                      {selectedOrder.convertedInvoice}
                    </span>
                  </div>
                )}
                {selectedOrder.convertedBy && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Diproses Oleh</span>
                    <span className="font-medium text-slate-900 dark:text-slate-100">{selectedOrder.convertedBy}</span>
                  </div>
                )}
                {selectedOrder.rejectionReason && (
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Catatan Penolakan</span>
                    <span className="text-rose-700 dark:text-rose-400">{selectedOrder.rejectionReason}</span>
                  </div>
                )}
                {selectedOrder.status === 'dikonversi' &&
                  selectedOrder.desaId != null &&
                  onOpenTracking && (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          const id = selectedOrder.id;
                          setSelectedOrderId(null);
                          onOpenTracking(id);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        Kelola Pelacakan
                      </button>
                    </div>
                  )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
