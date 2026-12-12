import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  FileImage,
  Landmark,
  Receipt,
  Search,
  Send,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { formatRupiah, useSimad } from '../../context/SimadContext';
import { usePortalOrders } from '../../context/PortalOrderContext';
import type { PortalOrderRecord } from '../../types/portalOrder';
import type { PiutangItem } from '../../types/simad';
import {
  badgeClassStatusPembayaran,
  isPendingVerifyStatus,
  labelStatusPembayaran,
  nomorRekeningBersih,
  resolveRekeningAdminUtama,
  toRekeningSnapshot,
} from '../../utils/pembayaran';
import {
  downloadBuktiPembayaranPng,
  downloadBuktiPesananPng,
} from '../../utils/receiptGenerator';
import { getDesaCode, normalizePhoneDigits } from '../../utils/invoiceCode';
import { compressImageFileToDataUrl } from '../../utils/imageUpload';

interface TransferPembayaranPanelProps {
  /** Preselected order ID (e.g., from Checkout or Lacak Order) */
  initialOrderId?: number | null;
  /** If provided (logged-in buyer), strictly restrict orders to buyer's bound village or UID */
  buyerUid?: string;
  buyerUsername?: string;
  buyerDesaId?: number | null;
  /** Session-local order IDs submitted by public guest in this browser */
  guestOrderIds?: number[];
  /** Optional callback to navigate back to catalog */
  onBackToCatalog?: () => void;
}

const SENDER_BANKS = [
  'Bank Jateng',
  'BRI',
  'Mandiri',
  'BNI',
  'BCA',
  'BSI',
  'Lainnya',
];

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const el = document.createElement('textarea');
      el.value = value;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
        copied
          ? 'bg-emerald-600 text-white'
          : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
      }`}
    >
      {copied ? <ClipboardCheck className="h-3.5 w-3.5" /> : <ClipboardList className="h-3.5 w-3.5" />}
      {copied ? 'Tersalin' : label}
    </button>
  );
}

export const TransferPembayaranPanel: React.FC<TransferPembayaranPanelProps> = ({
  initialOrderId = null,
  buyerUid,
  buyerUsername,
  buyerDesaId = null,
  guestOrderIds = [],
  onBackToCatalog,
}) => {
  const {
    bankList,
    desaList,
    piutangList,
    pengaturanPembayaran,
    submitPiutangPaymentByDesa,
  } = useSimad();
  const { portalOrders, konfirmasiTransferPembayaran, storageWarning, clearStorageWarning } = usePortalOrders();

  const rekeningDefault = useMemo(
    () => resolveRekeningAdminUtama(bankList, pengaturanPembayaran),
    [bankList, pengaturanPembayaran]
  );

  const isAuthenticatedBuyer = Boolean(buyerUid || buyerDesaId != null);

  // Village receivables belonging strictly to the logged-in buyer's bound village
  const myPiutangList = useMemo(() => {
    if (!isAuthenticatedBuyer || buyerDesaId == null) return [];
    return piutangList
      .filter((p) => p.desa_id === buyerDesaId && p.status !== 'dibatalkan')
      .sort((a, b) => (a.status === b.status ? b.id - a.id : a.status === 'belum_lunas' ? -1 : 1));
  }, [piutangList, isAuthenticatedBuyer, buyerDesaId]);

  const openPiutangCount = useMemo(
    () => myPiutangList.filter((p) => p.status === 'belum_lunas').length,
    [myPiutangList]
  );

  const [paymentSourceTab, setPaymentSourceTab] = useState<'pesanan' | 'piutang'>('pesanan');
  const [selectedPiutangId, setSelectedPiutangId] = useState<number | null>(
    () => myPiutangList[0]?.id ?? null
  );
  const selectedPiutang: PiutangItem | null = useMemo(
    () => myPiutangList.find((p) => p.id === selectedPiutangId) ?? myPiutangList[0] ?? null,
    [myPiutangList, selectedPiutangId]
  );
  const [piutangNominal, setPiutangNominal] = useState<number>(0);
  const [piutangBankTujuanId, setPiutangBankTujuanId] = useState<number>(
    rekeningDefault.rekeningId ?? bankList.find((b) => b.status === 'aktif')?.id ?? 1
  );
  const [piutangPengirimBank, setPiutangPengirimBank] = useState('Bank Jateng');
  const [piutangAtasNama, setPiutangAtasNama] = useState('');
  const [piutangReferensi, setPiutangReferensi] = useState('');
  const [piutangCatatan, setPiutangCatatan] = useState('');
  const [piutangBuktiUrl, setPiutangBuktiUrl] = useState('');
  const [piutangBuktiFile, setPiutangBuktiFile] = useState('');
  const [piutangNotice, setPiutangNotice] = useState<string | null>(null);
  const [piutangError, setPiutangError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedPiutang) {
      const desaName = desaList.find((d) => d.id === selectedPiutang.desa_id)?.nama_desa ?? 'Desa';
      setPiutangNominal(selectedPiutang.sisa_piutang);
      setPiutangAtasNama((prev) => prev || `Bendahara ${desaName}`);
      setPiutangReferensi('');
      setPiutangCatatan('');
      setPiutangBuktiUrl('');
      setPiutangBuktiFile('');
      setPiutangError(null);
    }
  }, [selectedPiutang?.id, selectedPiutang?.sisa_piutang, desaList]);

  // Strict scope: authenticated buyers ONLY ever see their bound village (or their own UID if unbound);
  // public guests ONLY see orders created in this browser session until they verify exact orderCode / WA.
  const availableOrders = useMemo(() => {
    if (isAuthenticatedBuyer) {
      return portalOrders
        .filter((o) => {
          if (buyerDesaId != null) {
            return o.desaId === buyerDesaId;
          }
          return Boolean(buyerUid) && o.buyerUid === buyerUid;
        })
        .sort((a, b) => (a.createdAtIso < b.createdAtIso ? 1 : -1));
    }

    const allowedIds = new Set<number>(guestOrderIds);
    if (initialOrderId != null) {
      allowedIds.add(initialOrderId);
    }
    return portalOrders
      .filter((o) => allowedIds.has(o.id))
      .sort((a, b) => (a.createdAtIso < b.createdAtIso ? 1 : -1));
  }, [portalOrders, isAuthenticatedBuyer, buyerUid, buyerDesaId, guestOrderIds, initialOrderId]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(() => {
    if (initialOrderId != null) return initialOrderId;
    const unpaid = availableOrders.find(
      (o) => o.status !== 'ditolak' && o.statusPembayaran !== 'LUNAS'
    );
    return unpaid?.id ?? availableOrders[0]?.id ?? null;
  });

  useEffect(() => {
    if (initialOrderId != null) {
      setSelectedOrderId(initialOrderId);
    }
  }, [initialOrderId]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return availableOrders;

    if (isAuthenticatedBuyer) {
      // Strictly search within this buyer's isolated village/user orders ONLY
      return availableOrders.filter(
        (o) =>
          o.orderCode.toLowerCase().includes(q) ||
          (o.kodeDesa ?? getDesaCode(o.namaDesa, o.desaId)).toLowerCase().includes(q) ||
          (o.convertedInvoice ?? '').toLowerCase().includes(q) ||
          o.noWhatsapp.toLowerCase().includes(q) ||
          o.namaDesa.toLowerCase().includes(q)
      );
    }

    // Public guest verification: require EXACT full Order Code or EXACT normalized WhatsApp (min 9 digits)
    const waDigits = normalizePhoneDigits(q);
    return portalOrders.filter((o) => {
      if (o.orderCode.toLowerCase() === q) return true;
      if (waDigits.length >= 9 && normalizePhoneDigits(o.noWhatsapp) === waDigits) return true;
      return false;
    });
  }, [searchQuery, availableOrders, isAuthenticatedBuyer, portalOrders]);

  const selectedOrder: PortalOrderRecord | null = useMemo(() => {
    const allowedPool = isAuthenticatedBuyer
      ? availableOrders
      : filteredMatches.length > 0
        ? filteredMatches
        : availableOrders;
    return allowedPool.find((o) => o.id === selectedOrderId) ?? filteredMatches[0] ?? null;
  }, [isAuthenticatedBuyer, availableOrders, filteredMatches, selectedOrderId]);

  // Transfer confirmation form state
  const [pengirimBank, setPengirimBank] = useState('Bank Jateng');
  const [pengirimAtasNama, setPengirimAtasNama] = useState('');
  const [referensiTransfer, setReferensiTransfer] = useState('');
  const [catatanTransfer, setCatatanTransfer] = useState('');
  const [buktiDataUrl, setBuktiDataUrl] = useState<string>('');
  const [buktiFileName, setBuktiFileName] = useState<string>('');
  const [nominalTransferInput, setNominalTransferInput] = useState<number>(0);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (selectedOrder) {
      setPengirimBank(selectedOrder.pengirimBank || 'Bank Jateng');
      setPengirimAtasNama(
        selectedOrder.pengirimAtasNama || `${selectedOrder.namaPemesan} (${selectedOrder.namaDesa})`
      );
      setReferensiTransfer('');
      setCatatanTransfer('');
      setBuktiDataUrl('');
      setBuktiFileName('');
      setSubmitNotice(null);
      setFormError(null);
    }
  }, [selectedOrder?.id]);

  useEffect(() => {
    if (!selectedOrder) {
      setNominalTransferInput(0);
      return;
    }
    const terbayar = Math.min(selectedOrder.totalEstimasi, Math.max(0, selectedOrder.totalTerbayar ?? 0));
    const sisa = Math.max(0, selectedOrder.totalEstimasi - terbayar);
    const defaultNom =
      terbayar === 0 &&
      selectedOrder.metodePembayaran === 'dp_pelunasan' &&
      selectedOrder.nominalDp &&
      selectedOrder.nominalDp > 0
        ? Math.min(sisa, selectedOrder.nominalDp)
        : terbayar === 0 && selectedOrder.metodePembayaran === 'tempo'
          ? Math.max(1, Math.round(sisa * 0.5))
          : sisa;
    setNominalTransferInput(defaultNom);
  }, [selectedOrder?.id, selectedOrder?.totalTerbayar]);

  const activeRekening = selectedOrder?.rekeningAdmin ?? toRekeningSnapshot(rekeningDefault);

  // Determine active transfer stage, remaining debt & amount
  const transferInfo = useMemo(() => {
    if (!selectedOrder) {
      return {
        tahap: 'dp' as const,
        labelTahap: 'Pembayaran Pesanan',
        nominal: 0,
        totalTerbayar: 0,
        sisaTagihan: 0,
        isFlexible: false,
        canSubmit: false,
      };
    }

    const totalTerbayar = Math.min(selectedOrder.totalEstimasi, Math.max(0, selectedOrder.totalTerbayar ?? 0));
    const sisaTagihan = Math.max(0, selectedOrder.totalEstimasi - totalTerbayar);
    const isFlexible = selectedOrder.metodePembayaran !== 'tunai' && sisaTagihan > 0;
    const isPending = isPendingVerifyStatus(selectedOrder.statusPembayaran);

    if (selectedOrder.statusPembayaran === 'LUNAS' || sisaTagihan === 0) {
      return {
        tahap: 'penuh' as const,
        labelTahap: 'Pembayaran Sudah Lunas',
        nominal: selectedOrder.totalEstimasi,
        totalTerbayar,
        sisaTagihan: 0,
        isFlexible: false,
        canSubmit: false,
      };
    }

    if (isPending) {
      const pendingNom = selectedOrder.pembayaranPending?.nominal ?? sisaTagihan;
      return {
        tahap: totalTerbayar === 0 ? ('dp' as const) : ('pelunasan' as const),
        labelTahap: 'Menunggu Verifikasi Pembayaran Admin',
        nominal: pendingNom,
        totalTerbayar,
        sisaTagihan,
        isFlexible: false,
        canSubmit: false,
      };
    }

    const canSubmit = selectedOrder.status !== 'ditolak' && sisaTagihan > 0;

    if (selectedOrder.metodePembayaran === 'tunai' && totalTerbayar === 0) {
      return {
        tahap: 'penuh' as const,
        labelTahap: 'Transfer Pembayaran Penuh (100%)',
        nominal: sisaTagihan,
        totalTerbayar,
        sisaTagihan,
        isFlexible: false,
        canSubmit,
      };
    }

    const chosenNominal = isFlexible
      ? Math.min(sisaTagihan, Math.max(0, Math.round(nominalTransferInput)))
      : sisaTagihan;

    const tahap: 'dp' | 'pelunasan' = totalTerbayar === 0 ? 'dp' : 'pelunasan';
    const labelTahap =
      totalTerbayar > 0
        ? 'Cicilan / Pelunasan Sisa Tagihan'
        : selectedOrder.metodePembayaran === 'tempo'
          ? 'Pembayaran Tempo — Cicilan / Pelunasan'
          : 'Transfer DP / Cicilan Awal';

    return {
      tahap,
      labelTahap,
      nominal: chosenNominal,
      totalTerbayar,
      sisaTagihan,
      isFlexible,
      canSubmit,
    };
  }, [selectedOrder, nominalTransferInput]);

  const handleUploadProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        maxDimension: 960,
        quality: 0.72,
        maxFileSizeMb: 4,
      });
      setBuktiDataUrl(compressed);
      setBuktiFileName(file.name);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal memproses gambar bukti transfer.');
    }
  };

  const handleConfirmTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setFormError(null);
    setSubmitNotice(null);

    if (transferInfo.nominal <= 0 || transferInfo.nominal > transferInfo.sisaTagihan) {
      setFormError(`Nominal pembayaran harus antara Rp 1 dan ${formatRupiah(transferInfo.sisaTagihan)}.`);
      return;
    }
    if (!pengirimBank.trim()) {
      setFormError('Bank Pengirim wajib dipilih.');
      return;
    }
    if (!pengirimAtasNama.trim()) {
      setFormError('Nama Pemilik Rekening Pengirim wajib diisi.');
      return;
    }
    if (!referensiTransfer.trim()) {
      setFormError('Nomor Referensi / Jam Transfer wajib diisi.');
      return;
    }
    if (!buktiDataUrl) {
      setFormError('Bukti Transfer (foto/screenshot struk JPG/PNG) wajib dilampirkan.');
      return;
    }

    konfirmasiTransferPembayaran(selectedOrder.id, transferInfo.tahap, {
      pengirimBank,
      pengirimAtasNama,
      referensiTransfer,
      catatanTransfer,
      buktiTransferDataUrl: buktiDataUrl,
      buktiTransferFileName: buktiFileName || 'bukti-transfer.jpg',
      rekeningAdmin: activeRekening,
      nominalTransfer: transferInfo.nominal,
    });

    const sisaSetelah = Math.max(0, transferInfo.sisaTagihan - transferInfo.nominal);
    setSubmitNotice(
      `Konfirmasi transfer ${formatRupiah(transferInfo.nominal)} untuk ${selectedOrder.orderCode} berhasil dikirim dan menunggu verifikasi Admin SIMAD.${
        sisaSetelah > 0 ? ` Sisa tagihan sebesar ${formatRupiah(sisaSetelah)} masih dapat dibayar pada tahap berikutnya.` : ''
      }`
    );
    setReferensiTransfer('');
    setCatatanTransfer('');
    setBuktiDataUrl('');
    setBuktiFileName('');
  };

  const handleUploadPiutangProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPiutangError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        maxDimension: 960,
        quality: 0.72,
        maxFileSizeMb: 4,
      });
      setPiutangBuktiUrl(compressed);
      setPiutangBuktiFile(file.name);
    } catch (err) {
      setPiutangError(err instanceof Error ? err.message : 'Gagal memproses gambar bukti transfer.');
    }
  };

  const handleSubmitPiutangByDesa = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPiutang) return;
    setPiutangError(null);
    setPiutangNotice(null);

    if (piutangNominal <= 0 || piutangNominal > selectedPiutang.sisa_piutang) {
      setPiutangError(`Nominal pembayaran harus antara Rp 1 dan ${formatRupiah(selectedPiutang.sisa_piutang)}.`);
      return;
    }
    if (!piutangPengirimBank.trim()) {
      setPiutangError('Bank Pengirim wajib dipilih.');
      return;
    }
    if (!piutangAtasNama.trim()) {
      setPiutangError('Nama Pemilik Rekening Pengirim wajib diisi.');
      return;
    }
    if (!piutangReferensi.trim()) {
      setPiutangError('Nomor Referensi / Jam Transfer wajib diisi.');
      return;
    }
    if (!piutangBuktiUrl) {
      setPiutangError('Bukti Transfer (foto/screenshot struk JPG/PNG) wajib dilampirkan.');
      return;
    }

    const res = submitPiutangPaymentByDesa(selectedPiutang.id, {
      nominal: piutangNominal,
      bank_tujuan_id: piutangBankTujuanId,
      pengirim_bank: piutangPengirimBank,
      pengirim_atas_nama: piutangAtasNama,
      referensi_transfer: piutangReferensi,
      catatan: piutangCatatan,
      bukti_data_url: piutangBuktiUrl,
      bukti_file_name: piutangBuktiFile || 'bukti-transfer.jpg',
      oleh_user: buyerUsername ? `@${buyerUsername}` : piutangAtasNama,
    });

    if (!res.ok) {
      setPiutangError(res.error ?? 'Gagal mengirim konfirmasi pembayaran piutang.');
      return;
    }

    const bayarNom = Math.min(piutangNominal, selectedPiutang.sisa_piutang);
    const sisaNanti = Math.max(0, selectedPiutang.sisa_piutang - bayarNom);
    setPiutangNotice(
      `Konfirmasi pembayaran tagihan ${selectedPiutang.nomor_invoice} sebesar ${formatRupiah(bayarNom)} berhasil dikirim dan menunggu verifikasi Admin/Akunting SIMAD.${
        sisaNanti > 0 ? ` Sisa hutang setelah verifikasi nanti: ${formatRupiah(sisaNanti)} (Belum Lunas).` : ''
      }`
    );
    setPiutangReferensi('');
    setPiutangCatatan('');
    setPiutangBuktiUrl('');
    setPiutangBuktiFile('');
  };

  const activeBanks = useMemo(() => bankList.filter((b) => b.status === 'aktif'), [bankList]);
  const selectedPiutangBank =
    activeBanks.find((b) => b.id === piutangBankTujuanId) ?? activeBanks[0] ?? bankList[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Halaman Transfer Pembayaran</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Salin nomor rekening dan nominal transfer dengan tepat, unggah bukti, serta lunasi tagihan pesanan maupun piutang desa.
          </p>
        </div>
        {onBackToCatalog && (
          <button
            type="button"
            onClick={onBackToCatalog}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Kembali ke Katalog
          </button>
        )}
      </div>

      {isAuthenticatedBuyer && buyerDesaId != null && (
        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5">
          <button
            type="button"
            onClick={() => setPaymentSourceTab('pesanan')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              paymentSourceTab === 'pesanan'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Landmark className="h-3.5 w-3.5" />
            Transfer Pesanan Portal
          </button>
          <button
            type="button"
            onClick={() => setPaymentSourceTab('piutang')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              paymentSourceTab === 'piutang'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>Tagihan Piutang Desa</span>
            {openPiutangCount > 0 && (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-mono-tabular font-bold ${
                  paymentSourceTab === 'piutang'
                    ? 'bg-blue-500 text-white'
                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                }`}
              >
                {openPiutangCount}
              </span>
            )}
          </button>
        </div>
      )}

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

      {isAuthenticatedBuyer && buyerDesaId != null && paymentSourceTab === 'piutang' ? (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">1. Pilih Invoice Tagihan / Piutang Desa Anda</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tagihan DP / tempo resmi milik desa Anda yang belum lunas. Pembayaran dilakukan oleh bendahara/perwakilan desa, lalu diverifikasi Admin SIMAD.
              </p>
            </div>

            {myPiutangList.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-10 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
                Desa Anda saat ini tidak memiliki tagihan piutang aktif.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {myPiutangList.map((pt) => {
                  const isSel = selectedPiutang?.id === pt.id;
                  const pending = pt.konfirmasi_bayar;
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() => setSelectedPiutangId(pt.id)}
                      className={`rounded-xl border p-3.5 text-left transition ${
                        isSel
                          ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30 ring-1 ring-blue-600'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">{pt.nomor_invoice}</span>
                        {pt.status === 'lunas' ? (
                          <span className="rounded px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                            Lunas
                          </span>
                        ) : pending?.status === 'menunggu_verifikasi' ? (
                          <span className="rounded px-2 py-0.5 text-[10px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                            Menunggu Verifikasi
                          </span>
                        ) : pending?.status === 'ditolak' ? (
                          <span className="rounded px-2 py-0.5 text-[10px] font-semibold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                            Bukti Ditolak
                          </span>
                        ) : (
                          <span className="rounded px-2 py-0.5 text-[10px] font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300">
                            Belum Lunas
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                        <span>Jatuh Tempo: {pt.tanggal_jatuh_tempo}</span>
                        <span className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                          {formatRupiah(pt.sisa_piutang)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {selectedPiutang && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Invoice Resmi <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{selectedPiutang.nomor_invoice}</span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">
                      Rincian Tagihan Piutang Desa
                    </h3>
                  </div>
                  <span
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                      selectedPiutang.status === 'lunas'
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {selectedPiutang.status === 'lunas' ? 'Lunas' : 'Belum Lunas'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/70 p-3 border border-slate-100 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400">Total Piutang Awal</div>
                    <div className="text-base font-bold font-mono-tabular text-slate-900 dark:text-slate-100 mt-1">
                      {formatRupiah(selectedPiutang.jumlah_awal)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-emerald-50/60 dark:bg-emerald-950/40 p-3 border border-emerald-200 dark:border-emerald-800">
                    <div className="text-emerald-700 dark:text-emerald-400 font-medium">Sudah Terbayar</div>
                    <div className="text-base font-bold font-mono-tabular text-emerald-700 dark:text-emerald-400 mt-1">
                      {formatRupiah(Math.max(0, selectedPiutang.jumlah_awal - selectedPiutang.sisa_piutang))}
                    </div>
                  </div>
                  <div className="rounded-lg bg-rose-50/60 dark:bg-rose-950/40 p-3 border border-rose-200 dark:border-rose-800">
                    <div className="text-rose-700 dark:text-rose-400 font-medium">Sisa Hutang Saat Ini</div>
                    <div className="text-base font-bold font-mono-tabular text-rose-700 dark:text-rose-400 mt-1">
                      {formatRupiah(selectedPiutang.sisa_piutang)}
                    </div>
                  </div>
                </div>

                {selectedPiutangBank && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <Landmark className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                      Rekening Tujuan Pelunasan SIMAD
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{selectedPiutangBank.nama_bank}</div>
                        <div className="font-mono text-lg font-bold tracking-wider text-slate-900 dark:text-slate-100">
                          {selectedPiutangBank.nomor_rekening}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">a.n. {selectedPiutangBank.atas_nama}</div>
                      </div>
                      <CopyButton value={nomorRekeningBersih(selectedPiutangBank.nomor_rekening)} label="Salin No. Rek" />
                    </div>
                  </div>
                )}

                {selectedPiutang.riwayat_bayar && selectedPiutang.riwayat_bayar.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Riwayat Pengajuan Pembayaran Desa</div>
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {selectedPiutang.riwayat_bayar.map((rb) => (
                        <div
                          key={rb.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-xs flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-semibold text-slate-800 dark:text-slate-200">
                              {formatRupiah(rb.nominal)} · {rb.pengirim_bank}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {rb.tanggal_iso.slice(0, 10)} · {rb.catatan_admin || rb.pengirim_atas_nama}
                            </div>
                          </div>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                              rb.status === 'disetujui'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {rb.status === 'disetujui' ? 'Disetujui' : 'Ditolak'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">2. Kirim Konfirmasi &amp; Bukti Pembayaran Desa</h3>

                {piutangNotice && (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>{piutangNotice}</div>
                  </div>
                )}

                {piutangError && (
                  <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
                    {piutangError}
                  </div>
                )}

                {selectedPiutang.status === 'lunas' ? (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Tagihan Piutang Sudah Lunas
                    </div>
                    <p>Seluruh sisa pembayaran invoice {selectedPiutang.nomor_invoice} telah diverifikasi lunas.</p>
                  </div>
                ) : selectedPiutang.konfirmasi_bayar?.status === 'menunggu_verifikasi' ? (
                  <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                    <div className="font-bold flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      Pembayaran Desa Menunggu Verifikasi Admin
                    </div>
                    <p>
                      Pengajuan sebesar{' '}
                      <strong className="font-mono-tabular">{formatRupiah(selectedPiutang.konfirmasi_bayar.nominal)}</strong>{' '}
                      dari <strong>{selectedPiutang.konfirmasi_bayar.pengirim_atas_nama}</strong> ({selectedPiutang.konfirmasi_bayar.pengirim_bank}) sedang diperiksa oleh tim Akunting/Admin SIMAD.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitPiutangByDesa} className="space-y-3.5">
                    {selectedPiutang.konfirmasi_bayar?.status === 'ditolak' && (
                      <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <div>
                          <strong>Pengajuan Sebelumnya Ditolak Admin:</strong>{' '}
                          {selectedPiutang.konfirmasi_bayar.catatan_admin || 'Mohon periksa kembali bukti transfer.'}
                        </div>
                      </div>
                    )}

                    <div className="rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/25 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                          Nominal Cicilan / Pembayaran Kali Ini <span className="text-rose-600 dark:text-rose-400">*</span>
                        </label>
                        <div className="flex flex-wrap gap-1">
                          {[25, 50, 75, 100].map((pct) => {
                            const val =
                              pct === 100
                                ? selectedPiutang.sisa_piutang
                                : Math.max(1, Math.round((selectedPiutang.sisa_piutang * pct) / 100));
                            const isMatch = piutangNominal === val;
                            return (
                              <button
                                key={pct}
                                type="button"
                                onClick={() => setPiutangNominal(val)}
                                className={`rounded-md px-2 py-0.5 text-[11px] font-semibold border transition ${
                                  isMatch
                                    ? 'bg-blue-600 border-blue-600 text-white'
                                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                                }`}
                              >
                                {pct === 100 ? 'Lunasi 100%' : `${pct}%`}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <input
                        type="number"
                        min={1}
                        max={selectedPiutang.sisa_piutang}
                        required
                        value={piutangNominal}
                        onChange={(e) => setPiutangNominal(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-600 dark:text-slate-400">
                          Sisa hutang setelah pembayaran ini:{' '}
                          <strong className="font-mono-tabular text-slate-900 dark:text-slate-100">
                            {formatRupiah(Math.max(0, selectedPiutang.sisa_piutang - Math.max(0, piutangNominal)))}
                          </strong>
                        </span>
                        <span
                          className={`rounded px-2 py-0.5 font-semibold ${
                            piutangNominal >= selectedPiutang.sisa_piutang
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {piutangNominal >= selectedPiutang.sisa_piutang
                            ? 'Pelunasan (Lunas)'
                            : 'Cicilan — Verifikasi Sementara (Belum Lunas)'}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Rekening Tujuan SIMAD <span className="text-rose-600 dark:text-rose-400">*</span>
                      </label>
                      <select
                        required
                        value={piutangBankTujuanId}
                        onChange={(e) => setPiutangBankTujuanId(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                      >
                        {activeBanks.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.nama_bank}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Bank Pengirim <span className="text-rose-600 dark:text-rose-400">*</span>
                        </label>
                        <select
                          required
                          value={piutangPengirimBank}
                          onChange={(e) => setPiutangPengirimBank(e.target.value)}
                          className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          {SENDER_BANKS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Nama Pemilik Rekening Pengirim <span className="text-rose-600 dark:text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={piutangAtasNama}
                          onChange={(e) => setPiutangAtasNama(e.target.value)}
                          placeholder="Contoh: Bendahara Desa"
                          className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Nomor Referensi / Jam Transfer <span className="text-rose-600 dark:text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={piutangReferensi}
                        onChange={(e) => setPiutangReferensi(e.target.value)}
                        placeholder="Contoh: REF-882190 / Pukul 14:25 WIB"
                        className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Lampirkan Bukti Transfer (JPG/PNG) <span className="text-rose-600 dark:text-rose-400">*</span>
                      </label>
                      <label className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200">
                        <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>{piutangBuktiFile ? `File dipilih: ${piutangBuktiFile}` : 'Pilih Foto / Screenshot Struk (Wajib)'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleUploadPiutangProof}
                          className="hidden"
                        />
                      </label>
                      {piutangBuktiUrl && (
                        <div className="mt-2 border border-slate-200 dark:border-slate-700 rounded-lg p-2 flex items-center gap-3 bg-slate-50 dark:bg-slate-800/60">
                          <img
                            src={piutangBuktiUrl}
                            alt="Pratinjau bukti transfer piutang"
                            className="w-12 h-12 object-cover rounded border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <div className="min-w-0 flex-1 text-xs">
                            <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">{piutangBuktiFile}</div>
                            <button
                              type="button"
                              onClick={() => {
                                setPiutangBuktiUrl('');
                                setPiutangBuktiFile('');
                              }}
                              className="text-rose-600 dark:text-rose-400 hover:underline mt-0.5"
                            >
                              Hapus lampiran
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Catatan (Opsional)</label>
                      <input
                        type="text"
                        value={piutangCatatan}
                        onChange={(e) => setPiutangCatatan(e.target.value)}
                        placeholder="Info tambahan untuk Admin Keuangan"
                        className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 transition"
                    >
                      <Send className="w-4 h-4" />
                      Kirim Konfirmasi Pembayaran ({formatRupiah(Math.min(Math.max(0, piutangNominal), selectedPiutang.sisa_piutang))})
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
      {/* Step 1: Cari / Pilih Pesanan */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">1. Pilih Pesanan yang Akan Dibayar</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isAuthenticatedBuyer
                ? 'Hanya pesanan milik desa/akun Anda yang ditampilkan. Cari berdasarkan kode pesanan, kode desa, atau invoice.'
                : 'Demi menjaga privasi antar desa, masukkan Kode Pesanan lengkap (contoh: ORD-SSK01-2026-0001) atau Nomor WhatsApp pemesan lengkap.'}
            </p>
          </div>
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAuthenticatedBuyer
                  ? 'Cari kode pesanan / invoice desa Anda...'
                  : 'Masukkan Kode Order lengkap atau No. WA...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {filteredMatches.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400">
            {searchQuery.trim().length > 0
              ? 'Pesanan tidak ditemukan. Pastikan Anda menuliskan Kode Pesanan lengkap (misal ORD-SSK01-2026-0001) atau No. WhatsApp lengkap.'
              : isAuthenticatedBuyer
                ? 'Belum ada pesanan pada akun/desa Anda.'
                : 'Belum ada pesanan di sesi ini. Ajukan pesanan terlebih dahulu atau masukkan Kode Pesanan lengkap Anda pada kolom di atas.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredMatches.slice(0, 6).map((ord) => {
              const active = selectedOrder?.id === ord.id;
              return (
                <button
                  key={ord.id}
                  type="button"
                  onClick={() => setSelectedOrderId(ord.id)}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    active
                      ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30 ring-1 ring-blue-600'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">{ord.orderCode}</span>
                    {ord.statusPembayaran ? (
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-semibold ${badgeClassStatusPembayaran(
                          ord.statusPembayaran
                        )}`}
                      >
                        {labelStatusPembayaran(ord.statusPembayaran)}
                      </span>
                    ) : (
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 capitalize">
                        {ord.metodePembayaran.replace('_', ' ')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-1.5 truncate">{ord.namaDesa}</div>
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mt-1">
                    <span className="truncate">{ord.namaPemesan}</span>
                    <span className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100 shrink-0">
                      {formatRupiah(ord.totalEstimasi)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {selectedOrder && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Bank Destination, Exact Amount, Steps & Downloads */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Pesanan <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{selectedOrder.orderCode}</span> ·{' '}
                    {selectedOrder.namaDesa}
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">{transferInfo.labelTahap}</h2>
                </div>
                {selectedOrder.statusPembayaran && (
                  <span
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold ${badgeClassStatusPembayaran(
                      selectedOrder.statusPembayaran
                    )}`}
                  >
                    {labelStatusPembayaran(selectedOrder.statusPembayaran)}
                  </span>
                )}
              </div>

              {/* Nominal Box */}
              <div className="rounded-xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/25 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-slate-600 dark:text-slate-400">Nominal Pembayaran Kali Ini</div>
                    <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-blue-700 dark:text-blue-400 mt-1">
                      {formatRupiah(transferInfo.nominal)}
                    </div>
                  </div>
                  <CopyButton value={String(transferInfo.nominal)} label="Salin Nominal" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-blue-100 dark:border-blue-900/50 p-2.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Pesanan</div>
                    <div className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatRupiah(selectedOrder.totalEstimasi)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-emerald-100 dark:border-emerald-900/50 p-2.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Sudah Terverifikasi</div>
                    <div className="font-mono-tabular font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                      {formatRupiah(transferInfo.totalTerbayar)}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-amber-100 dark:border-amber-900/50 p-2.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Sisa Tagihan Saat Ini</div>
                    <div className="font-mono-tabular font-bold text-rose-700 dark:text-rose-400 mt-0.5">
                      {formatRupiah(transferInfo.sisaTagihan)}
                    </div>
                  </div>
                </div>

                {transferInfo.canSubmit && transferInfo.isFlexible && (
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Pilih / Ubah Nominal Transfer (Cicilan / DP / Pelunasan)
                      </label>
                      <div className="flex flex-wrap gap-1">
                        {[25, 50, 75, 100].map((pct) => {
                          const val =
                            pct === 100
                              ? transferInfo.sisaTagihan
                              : Math.max(1, Math.round((transferInfo.sisaTagihan * pct) / 100));
                          const active = nominalTransferInput === val;
                          return (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => setNominalTransferInput(val)}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold border transition ${
                                active
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                              }`}
                            >
                              {pct === 100 ? 'Lunasi 100%' : `${pct}%`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <input
                      type="number"
                      min={1}
                      max={transferInfo.sisaTagihan}
                      value={nominalTransferInput}
                      onChange={(e) => setNominalTransferInput(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-600 dark:text-slate-400">
                        Sisa tagihan setelah pembayaran ini:{' '}
                        <strong className="font-mono-tabular text-slate-900 dark:text-slate-100">
                          {formatRupiah(Math.max(0, transferInfo.sisaTagihan - transferInfo.nominal))}
                        </strong>
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-semibold ${
                          transferInfo.nominal >= transferInfo.sisaTagihan
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                        }`}
                      >
                        {transferInfo.nominal >= transferInfo.sisaTagihan
                          ? 'Pelunasan (Akan Tercatat Lunas)'
                          : 'Cicilan — Verifikasi Sementara (Belum Lunas)'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {selectedOrder.riwayatPembayaran && selectedOrder.riwayatPembayaran.length > 0 && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Riwayat Pembayaran &amp; Cicilan ({selectedOrder.riwayatPembayaran.length})
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {selectedOrder.riwayatPembayaran.map((rp) => (
                      <div
                        key={rp.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            Tahap #{rp.tahapKe} · {formatRupiah(rp.nominal)}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {' '}· {rp.pengirimBank} · Ref {rp.referensiTransfer}
                          </span>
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

              {/* Destination Bank Box */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <Landmark className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  Rekening Tujuan Resmi SIMAD Banjarnegara
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">{activeRekening.namaBank}</div>
                    <div className="font-mono text-xl font-bold tracking-wider text-slate-900 dark:text-slate-100 mt-0.5">
                      {activeRekening.nomorRekening}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">a.n. {activeRekening.atasNama}</div>
                  </div>
                  <CopyButton value={nomorRekeningBersih(activeRekening.nomorRekening)} label="Salin No. Rek" />
                </div>
              </div>

              {/* Quick Guide */}
              <div className="space-y-2 pt-1">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Panduan Transfer Cepat (M-Banking / ATM / Teller)</div>
                <ol className="text-xs text-slate-600 dark:text-slate-400 space-y-1.5 list-decimal pl-4">
                  <li>
                    Pilih menu Transfer ke <strong className="text-slate-800 dark:text-slate-200">{activeRekening.namaBank}</strong> dan tempel nomor rekening{' '}
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{activeRekening.nomorRekening}</span>.
                  </li>
                  <li>
                    Masukkan nominal tepat sebesar{' '}
                    <strong className="font-mono-tabular text-slate-900 dark:text-slate-100">{formatRupiah(transferInfo.nominal)}</strong>{' '}
                    dan tulis berita transfer: <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{selectedOrder.orderCode}</span>.
                  </li>
                  <li>
                    Isi form konfirmasi di sebelah kanan agar tim Keuangan SIMAD segera memverifikasi mutasi masuk.
                  </li>
                </ol>
              </div>

              {/* Direct Download Receipt Buttons */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Butuh arsip SPJ desa atau bukti transaksi tanpa login?
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadBuktiPesananPng(selectedOrder)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Unduh Bukti Pesanan (.png)
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadBuktiPembayaranPng(selectedOrder, activeRekening)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-700 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Bukti Pembayaran (.png)
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Confirmation & Upload Proof */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">2. Konfirmasi &amp; Bukti Transfer</h2>

            {submitNotice && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>{submitNotice}</div>
              </div>
            )}

            {formError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300">
                {formError}
              </div>
            )}

            {selectedOrder.status === 'ditolak' ? (
              <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                <div className="font-bold">Pesanan Ditolak Admin</div>
                <p>Alasan: {selectedOrder.rejectionReason || 'Pesanan dibatalkan.'}</p>
              </div>
            ) : selectedOrder.statusPembayaran === 'LUNAS' ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 space-y-2 text-xs text-emerald-900 dark:text-emerald-200">
                <div className="flex items-center gap-2 font-bold">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Pembayaran Sudah Lunas &amp; Terverifikasi
                </div>
                <p className="text-emerald-800 dark:text-emerald-300">
                  Seluruh tagihan untuk pesanan <strong>{selectedOrder.orderCode}</strong> telah lunas. Anda dapat mengunduh Bukti Pembayaran resmi di sebelah kiri.
                </p>
              </div>
            ) : !transferInfo.canSubmit ? (
              <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-2 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-center gap-2 font-bold">
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Menunggu Verifikasi Mutasi Admin
                </div>
                <p className="text-amber-800 dark:text-amber-300">
                  Konfirmasi transfer Anda sedang diperiksa oleh tim Keuangan/Admin SIMAD. Unduh bukti di sebelah kiri sambil menunggu verifikasi selesai.
                </p>
              </div>
            ) : (
              <form onSubmit={handleConfirmTransfer} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Bank Pengirim <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <select
                    required
                    value={pengirimBank}
                    onChange={(e) => setPengirimBank(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    {SENDER_BANKS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Pemilik Rekening Pengirim <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={pengirimAtasNama}
                    onChange={(e) => setPengirimAtasNama(e.target.value)}
                    placeholder="Contoh: Bendahara Desa Susukan"
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nomor Referensi / Jam Transfer <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={referensiTransfer}
                    onChange={(e) => setReferensiTransfer(e.target.value)}
                    placeholder="Contoh: REF-882190 / Pukul 14:25 WIB"
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Lampirkan Bukti Transfer (JPG/PNG) <span className="text-rose-600 dark:text-rose-400">*</span>
                  </label>
                  <label className="flex items-center justify-center gap-2 px-3 py-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200">
                    <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{buktiFileName ? `File dipilih: ${buktiFileName}` : 'Pilih Foto / Screenshot Struk (Wajib)'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadProof}
                      className="hidden"
                    />
                  </label>
                  {buktiDataUrl && (
                    <div className="mt-2 border border-slate-200 dark:border-slate-700 rounded-lg p-2 flex items-center gap-3 bg-slate-50 dark:bg-slate-800/60">
                      <img
                        src={buktiDataUrl}
                        alt="Pratinjau bukti transfer"
                        className="w-12 h-12 object-cover rounded border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                      <div className="min-w-0 flex-1 text-xs">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate flex items-center gap-1">
                          <FileImage className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          {buktiFileName}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setBuktiDataUrl('');
                            setBuktiFileName('');
                          }}
                          className="text-rose-600 dark:text-rose-400 hover:underline mt-0.5"
                        >
                          Hapus lampiran
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Catatan (Opsional)</label>
                  <input
                    type="text"
                    value={catatanTransfer}
                    onChange={(e) => setCatatanTransfer(e.target.value)}
                    placeholder="Info tambahan untuk Admin Keuangan"
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 transition"
                >
                  <Send className="w-4 h-4" />
                  Kirim Konfirmasi Transfer ({formatRupiah(transferInfo.nominal)})
                </button>
              </form>
            )}

            {selectedOrder.dpDikonfirmasiIso && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Info Terakhir Tersimpan
                </div>
                {selectedOrder.pengirimAtasNama && (
                  <div>
                    Pengirim: <strong className="text-slate-800 dark:text-slate-200">{selectedOrder.pengirimAtasNama}</strong> ({selectedOrder.pengirimBank})
                  </div>
                )}
                {selectedOrder.referensiTransfer && (
                  <div>
                    Referensi: <span className="font-mono text-slate-800 dark:text-slate-200">{selectedOrder.referensiTransfer}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
