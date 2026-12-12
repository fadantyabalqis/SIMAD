import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Info,
  Landmark,
  MinusCircle,
  PlusCircle,
  Save,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatRupiah, useSimad } from '../../context/SimadContext';
import { getTodayIso } from '../../utils/dateHelper';
import { resolveRekeningAdminUtama } from '../../utils/pembayaran';
import { calculateSaldoBankSummary, resolveValidBankId } from '../../utils/saldoBank';

interface KeuanganViewsProps {
  mode: 'bank' | 'saldo-bank';
}

export const KeuanganViews: React.FC<KeuanganViewsProps> = ({ mode }) => {
  const { currentProfile, registeredUsers } = useAuth();
  const {
    desaList,
    bankList,
    mutasiList,
    maintenanceList,
    jadwalList,
    pembayaranTugasList,
    staffMovementList,
    addBank,
    toggleBankStatus,
    addMutasi,
    payTaskAssignment,
    recordAccountingTaskEntry,
    recordStaffMovement,
    settleStaffMovement,
  } = useSimad();

  // Add Bank form
  const [showAddBank, setShowAddBank] = useState(false);
  const [kodeBank, setKodeBank] = useState('');
  const [namaBank, setNamaBank] = useState('');
  const [jenisBank, setJenisBank] = useState<'Operasional' | 'Penampungan' | 'Kas Tunai'>('Operasional');
  const [noRek, setNoRek] = useState('');
  const [atasNama, setAtasNama] = useState('');
  const [saldoAwal, setSaldoAwal] = useState(0);
  const [bankError, setBankError] = useState<string | null>(null);

  const activeBanks = bankList.filter((b) => b.status === 'aktif');

  // Add Mutasi form & ledger filters
  const [showAddMutasi, setShowAddMutasi] = useState(false);
  const [mutasiBankId, setMutasiBankId] = useState<number>(activeBanks[0]?.id ?? bankList[0]?.id ?? 1);
  const [mutasiJenis, setMutasiJenis] = useState<'pemasukan' | 'pengeluaran'>('pemasukan');
  const [mutasiDate, setMutasiDate] = useState<string>(() => getTodayIso());
  const [mutasiNominal, setMutasiNominal] = useState<number>(0);
  const [mutasiKet, setMutasiKet] = useState('');
  const [mutasiBankFilter, setMutasiBankFilter] = useState<'semua' | number>('semua');
  const [mutasiJenisFilter, setMutasiJenisFilter] = useState<'semua' | 'pemasukan' | 'pengeluaran'>('semua');

  // Inline bank selection when settling a pending reimburse claim
  const [settlingClaimId, setSettlingClaimId] = useState<number | null>(null);
  const [settleClaimBankId, setSettleClaimBankId] = useState<number>(
    activeBanks[0]?.id ?? bankList[0]?.id ?? 1
  );

  // Admin <-> Akunting Task Payment & Entry integration state
  const [keuNotice, setKeuNotice] = useState<string | null>(null);
  const [keuError, setKeuError] = useState<string | null>(null);
  const [payingTask, setPayingTask] = useState<{
    sumber: 'website_maintenance' | 'jadwal_kunjungan';
    tugasId: number;
    penerima: string;
    desaName: string;
    judul: string;
  } | null>(null);
  const [taskPayNominal, setTaskPayNominal] = useState<number>(350000);
  const [taskPayBankId, setTaskPayBankId] = useState<number>(activeBanks[0]?.id ?? bankList[0]?.id ?? 1);
  const [taskPayNote, setTaskPayNote] = useState<string>('');

  const [entryTargetId, setEntryTargetId] = useState<number | null>(null);
  const [entryJenis, setEntryJenis] = useState<'pemasukan' | 'pengeluaran'>('pemasukan');
  const [entryNominal, setEntryNominal] = useState<number>(0);
  const [entryBankId, setEntryBankId] = useState<number>(activeBanks[0]?.id ?? bankList[0]?.id ?? 1);
  const [entryDate, setEntryDate] = useState<string>(getTodayIso());
  const [entryKet, setEntryKet] = useState<string>('');

  // Staff reimburse / potongan / penyesuaian form state
  const staffOptions = registeredUsers.filter(
    (u) => u.status === 'aktif' && (u.role === 'programmer' || u.role === 'teknisi')
  );
  const [showStaffMovForm, setShowStaffMovForm] = useState(false);
  const [staffTargetVal, setStaffTargetVal] = useState<string>(
    staffOptions[0] ? `${staffOptions[0].role}:${staffOptions[0].namaLengkap}` : ''
  );
  const [staffMovKategori, setStaffMovKategori] = useState<'reimburse' | 'potongan' | 'penyesuaian'>('reimburse');
  const [staffMovArah, setStaffMovArah] = useState<'masuk' | 'keluar'>('masuk');
  const [staffMovNominal, setStaffMovNominal] = useState<number>(0);
  const [staffMovBankId, setStaffMovBankId] = useState<number>(activeBanks[0]?.id ?? bankList[0]?.id ?? 1);
  const [staffMovKet, setStaffMovKet] = useState<string>('');

  React.useEffect(() => {
    if (staffOptions.length === 0) return;
    const valid = staffOptions.some((u) => `${u.role}:${u.namaLengkap}` === staffTargetVal);
    if (!valid) {
      setStaffTargetVal(`${staffOptions[0].role}:${staffOptions[0].namaLengkap}`);
    }
  }, [staffOptions, staffTargetVal]);

  const getDesaName = (id: number) => desaList.find((d) => d.id === id)?.nama_desa ?? '-';

  const handleBankSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBankError(null);
    const trimmedCode = kodeBank.trim();
    const trimmedName = namaBank.trim();
    if (!trimmedCode || !trimmedName) return;
    if (bankList.some((b) => b.kode_bank.trim().toLowerCase() === trimmedCode.toLowerCase())) {
      setBankError(`Kode bank "${trimmedCode}" sudah terdaftar. Gunakan kode lain.`);
      return;
    }
    addBank({
      kode_bank: trimmedCode,
      nama_bank: trimmedName,
      jenis: jenisBank,
      nomor_rekening: noRek.trim() || '-',
      atas_nama: atasNama.trim() || '-',
      saldo_awal: Math.max(0, Math.round(Number(saldoAwal) || 0)),
      status: 'aktif',
    });
    setKodeBank('');
    setNamaBank('');
    setNoRek('');
    setAtasNama('');
    setSaldoAwal(0);
    setShowAddBank(false);
  };

  const handleMutasiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanNominal = Math.round(Number(mutasiNominal) || 0);
    if (cleanNominal <= 0 || !mutasiKet.trim()) return;
    const validBankId = resolveValidBankId(bankList, mutasiBankId);
    const bankName = bankList.find((b) => b.id === validBankId)?.nama_bank ?? 'Rekening Kas';
    addMutasi({
      bank_id: validBankId,
      tanggal: mutasiDate || getTodayIso(),
      jenis: mutasiJenis,
      nominal: cleanNominal,
      keterangan: mutasiKet.trim(),
      referensi: `KAS-${Date.now().toString().slice(-4)}`,
    });
    setKeuError(null);
    setKeuNotice(
      `Mutasi ${mutasiJenis === 'pemasukan' ? 'pemasukan (+)' : 'pengeluaran (-)'} sebesar ${formatRupiah(
        cleanNominal
      )} pada ${bankName} berhasil dicatat.`
    );
    setMutasiNominal(0);
    setMutasiKet('');
    setMutasiDate(getTodayIso());
    setShowAddMutasi(false);
  };

  if (mode === 'bank') {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Manajemen Bank</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Daftar rekening bank operasional, penampungan pembayaran desa, dan kas tunai
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddBank((v) => !v)}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            {showAddBank ? 'Tutup Form' : '+ Tambah Rekening Bank'}
          </button>
        </div>

        {/* ── Pengaturan Pembayaran Portal (Rekening Admin Utama) ───────────────── */}
        <PengaturanPembayaranPortal />

        {showAddBank && (
          <form onSubmit={handleBankSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Rekening Bank Baru</h2>
            {bankError && (
              <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                {bankError}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kode Bank</label>
                <input
                  type="text"
                  required
                  value={kodeBank}
                  onChange={(e) => setKodeBank(e.target.value)}
                  placeholder="Contoh: MDR-01"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Bank</label>
                <input
                  type="text"
                  required
                  value={namaBank}
                  onChange={(e) => setNamaBank(e.target.value)}
                  placeholder="Contoh: Bank Mandiri"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Jenis</label>
                <select
                  value={jenisBank}
                  onChange={(e) => setJenisBank(e.target.value as typeof jenisBank)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="Operasional">Operasional</option>
                  <option value="Penampungan">Penampungan</option>
                  <option value="Kas Tunai">Kas Tunai</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nomor Rekening</label>
                <input
                  type="text"
                  value={noRek}
                  onChange={(e) => setNoRek(e.target.value)}
                  placeholder="000-00-0000"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Atas Nama</label>
                <input
                  type="text"
                  value={atasNama}
                  onChange={(e) => setAtasNama(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Saldo Awal (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={saldoAwal}
                  onChange={(e) => setSaldoAwal(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                Simpan Rekening
              </button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Kode</th>
                  <th className="py-3 px-4 whitespace-nowrap">Nama Bank</th>
                  <th className="py-3 px-4 whitespace-nowrap">Jenis</th>
                  <th className="py-3 px-4 whitespace-nowrap">Rekening</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {bankList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-slate-400 dark:text-slate-500">
                      Belum ada rekening bank terdaftar.
                    </td>
                  </tr>
                ) : (
                  bankList.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {b.kode_bank}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{b.nama_bank}</td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{b.jenis}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {b.nomor_rekening} · {b.atas_nama}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span className={b.status === 'aktif' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}>
                          {b.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleBankStatus(b.id)}
                          className="px-3 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {b.status === 'aktif' ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // mode === 'saldo-bank'
  const {
    bankBalances,
    totalSaldoAwal,
    totalPemasukan,
    totalPengeluaran,
    totalSaldoBank: totalSaldo,
  } = calculateSaldoBankSummary(bankList, mutasiList);

  const unpaidVerifiedMaintenance = maintenanceList.filter(
    (m) => m.status === 'selesai' && m.payment_status !== 'dibayar'
  );
  const unpaidVerifiedJadwal = jadwalList.filter(
    (j) =>
      j.status === 'selesai' &&
      j.verification_status === 'terverifikasi' &&
      j.payment_status !== 'dibayar'
  );
  const totalUnpaidVerified = unpaidVerifiedMaintenance.length + unpaidVerifiedJadwal.length;
  const totalTaskPaidOut = pembayaranTugasList.reduce((sum, p) => sum + p.nominal, 0);
  const totalTaskLinkedIncome = pembayaranTugasList.reduce(
    (sum, p) => sum + (p.total_pemasukan_terkait ?? 0),
    0
  );
  const totalTaskExtraExpense = pembayaranTugasList.reduce(
    (sum, p) => sum + (p.total_pengeluaran_tambahan ?? 0),
    0
  );
  const resolvedMutasiBankId = resolveValidBankId(bankList, mutasiBankId);
  const selectedMutasiBankBal = bankBalances.find((b) => b.id === resolvedMutasiBankId);
  const previewMutasiNominal = Math.max(0, Math.round(Number(mutasiNominal) || 0));
  const previewMutasiAfter =
    (selectedMutasiBankBal?.saldo_akhir ?? 0) +
    (mutasiJenis === 'pemasukan' ? previewMutasiNominal : -previewMutasiNominal);
  const filteredMutasiList = mutasiList.filter((m) => {
    const mappedBankId = resolveValidBankId(bankList, m.bank_id);
    if (typeof mutasiBankFilter === 'number' && mappedBankId !== mutasiBankFilter) return false;
    if (mutasiJenisFilter !== 'semua' && m.jenis !== mutasiJenisFilter) return false;
    return true;
  });
  const filteredMutasiMasuk = filteredMutasiList
    .filter((m) => m.jenis === 'pemasukan')
    .reduce((s, m) => s + Math.abs(Math.round(Number(m.nominal) || 0)), 0);
  const filteredMutasiKeluar = filteredMutasiList
    .filter((m) => m.jenis === 'pengeluaran')
    .reduce((s, m) => s + Math.abs(Math.round(Number(m.nominal) || 0)), 0);

  const handleConfirmUnpaidTaskPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingTask) return;
    setKeuError(null);
    const res = payTaskAssignment({
      sumber_tugas: payingTask.sumber,
      tugas_id: payingTask.tugasId,
      nominal: taskPayNominal,
      bank_id: taskPayBankId,
      tanggal: getTodayIso(),
      dibayar_oleh: currentProfile?.namaLengkap ?? 'Akunting',
      dibayar_oleh_role: currentProfile?.role === 'akunting' ? 'akunting' : 'admin',
      catatan: taskPayNote,
    });
    if (!res.ok) {
      setKeuError(res.error || 'Gagal mencatat pembayaran tugas.');
      return;
    }
    setKeuNotice(
      `Pembayaran ${res.payment?.referensi ?? ''} kepada ${payingTask.penerima} sebesar ${formatRupiah(
        taskPayNominal
      )} berhasil dicatat sebagai pengeluaran kas.`
    );
    setPayingTask(null);
  };

  const handleSubmitAccountingEntry = (e: React.FormEvent) => {
    e.preventDefault();
    if (entryTargetId == null) return;
    setKeuError(null);
    const res = recordAccountingTaskEntry({
      task_payment_id: entryTargetId,
      jenis: entryJenis,
      nominal: entryNominal,
      bank_id: entryBankId,
      tanggal: entryDate,
      keterangan: entryKet,
      dicatat_oleh: currentProfile?.namaLengkap ?? 'Akunting',
    });
    if (!res.ok) {
      setKeuError(res.error || 'Gagal menyimpan catatan akunting.');
      return;
    }
    setKeuNotice(
      `Catatan ${
        entryJenis === 'pemasukan' ? 'pemasukan (+)' : 'pengeluaran (-)'
      } sebesar ${formatRupiah(entryNominal)} berhasil ditambahkan ke mutasi kas.`
    );
    setEntryTargetId(null);
    setEntryNominal(0);
    setEntryKet('');
  };

  const pendingReimburseClaims = staffMovementList.filter((m) => m.status === 'diproses');

  const handleSubmitStaffMovement = (e: React.FormEvent) => {
    e.preventDefault();
    setKeuError(null);
    setKeuNotice(null);
    const [r, ...rest] = staffTargetVal.split(':');
    const targetRole = r === 'programmer' ? 'programmer' : 'teknisi';
    const targetNama = rest.join(':').trim();
    if (!targetNama) {
      setKeuError('Pilih staf penerima terlebih dahulu.');
      return;
    }
    const procRole = currentProfile?.role === 'akunting' ? 'akunting' : 'admin';

    const res = recordStaffMovement({
      penerima_nama: targetNama,
      penerima_role: targetRole,
      arah: staffMovArah,
      kategori: staffMovKategori,
      nominal: staffMovNominal,
      bank_id: staffMovBankId,
      tanggal: getTodayIso(),
      status: 'dibayar',
      diproses_oleh: currentProfile?.namaLengkap ?? 'Akunting',
      diproses_oleh_role: procRole,
      keterangan: staffMovKet,
      catat_mutasi_bank: true,
    });
    if (!res.ok) {
      setKeuError(res.error || 'Gagal mencatat penyesuaian staff.');
      return;
    }
    setKeuNotice(
      staffMovArah === 'masuk'
        ? `Pengeluaran ${staffMovKategori} sebesar -${formatRupiah(
            staffMovNominal
          )} dicatat keluar dari Kas Bank & masuk (+) ke riwayat ${targetNama}.`
        : `Pemasukan ${staffMovKategori} sebesar +${formatRupiah(
            staffMovNominal
          )} dicatat masuk ke Kas Bank & potongan/keluar (-) pada riwayat ${targetNama}.`
    );
    setStaffMovNominal(0);
    setStaffMovKet('');
    setShowStaffMovForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Saldo Bank &amp; Mutasi Kas</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Posisi saldo kas &amp; bank terkini (Saldo Awal + Pemasukan − Pengeluaran) · Saldo Saat Ini:{' '}
            <strong
              className={`font-mono-tabular ${totalSaldo < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'}`}
            >
              {formatRupiah(totalSaldo)}
            </strong>
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddMutasi((v) => !v)}
          className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          {showAddMutasi ? 'Tutup Form Mutasi' : '+ Tambah Mutasi Kas'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className={`rounded-xl p-4 border ${
            totalSaldo < 0
              ? 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800'
              : 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800'
          }`}
        >
          <div className={`text-xs font-semibold ${totalSaldo < 0 ? 'text-rose-800 dark:text-rose-300' : 'text-emerald-800 dark:text-emerald-300'}`}>
            Saldo Saat Ini (Total Bank)
          </div>
          <div
            className={`text-xl font-bold mt-1 font-mono-tabular ${
              totalSaldo < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatRupiah(totalSaldo)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Pemasukan</div>
          <div className="text-xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 font-mono-tabular">
            +{formatRupiah(totalPemasukan)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Pengeluaran</div>
          <div className="text-xl font-bold text-rose-700 dark:text-rose-400 mt-1 font-mono-tabular">
            -{formatRupiah(totalPengeluaran)}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Saldo Awal</div>
          <div className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 font-mono-tabular">
            {formatRupiah(totalSaldoAwal)}
          </div>
        </div>
      </div>

      {showAddMutasi && (
        <form onSubmit={handleMutasiSubmit} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Catat Mutasi Kas Masuk / Keluar</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Tanggal</label>
              <input
                type="date"
                required
                value={mutasiDate}
                onChange={(e) => setMutasiDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Rekening Bank</label>
              <select
                value={resolvedMutasiBankId}
                onChange={(e) => setMutasiBankId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.nama_bank} ({b.jenis}){b.status === 'nonaktif' ? ' — Nonaktif' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Jenis Mutasi</label>
              <select
                value={mutasiJenis}
                onChange={(e) => setMutasiJenis(e.target.value as 'pemasukan' | 'pengeluaran')}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="pemasukan">Pemasukan (+)</option>
                <option value="pengeluaran">Pengeluaran (-)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nominal (Rp)</label>
              <input
                type="number"
                min={1}
                required
                value={mutasiNominal}
                onChange={(e) => setMutasiNominal(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Keterangan</label>
              <input
                type="text"
                required
                value={mutasiKet}
                onChange={(e) => setMutasiKet(e.target.value)}
                placeholder="Contoh: Biaya transport desa"
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
          </div>
          {selectedMutasiBankBal && (
            <div
              className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-3.5 py-2 text-xs ${
                previewMutasiAfter < 0
                  ? 'bg-rose-50/70 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <span className="font-semibold">Dampak {selectedMutasiBankBal.nama_bank}:</span>
              <span className="font-mono-tabular">
                Saat ini <strong>{formatRupiah(selectedMutasiBankBal.saldo_akhir)}</strong>
              </span>
              <span
                className={`font-mono-tabular font-semibold ${
                  mutasiJenis === 'pemasukan' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {mutasiJenis === 'pemasukan' ? '+' : '−'} {formatRupiah(previewMutasiNominal)}
              </span>
              <span className="font-mono-tabular">
                → Menjadi{' '}
                <strong className={previewMutasiAfter < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}>
                  {formatRupiah(previewMutasiAfter)}
                </strong>
              </span>
              {previewMutasiAfter < 0 && (
                <span className="font-semibold text-rose-700 dark:text-rose-400">
                  (Perhatian: saldo rekening akan minus / defisit)
                </span>
              )}
            </div>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              Simpan Mutasi
            </button>
          </div>
        </form>
      )}

      {/* Rekap Saldo per Rekening */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Ringkasan Saldo per Bank</h2>
        </div>
        <div className="table-wrap">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Bank</th>
                <th className="py-3 px-4 whitespace-nowrap">Jenis</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Saldo Awal</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Pemasukan</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Pengeluaran</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Saldo Akhir</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {bankBalances.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-400 dark:text-slate-500">
                    Belum ada data rekening bank.
                  </td>
                </tr>
              ) : (
                bankBalances.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {b.nama_bank}
                      {b.status === 'nonaktif' && (
                        <span className="ml-1.5 text-[11px] font-normal text-slate-400 dark:text-slate-500">(Nonaktif)</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">{b.jenis}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-slate-900 dark:text-slate-200 whitespace-nowrap">
                      {formatRupiah(b.saldo_awal)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                      +{formatRupiah(b.masuk)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-rose-700 dark:text-rose-400 whitespace-nowrap">
                      -{formatRupiah(b.keluar)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-tabular font-bold whitespace-nowrap ${
                        b.saldo_akhir < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {formatRupiah(b.saldo_akhir)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Integrasi Pembayaran Tugas Teknisi & Programmer (Admin <-> Akunting) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Integrasi Pembayaran Tugas Teknisi &amp; Programmer (Admin &amp; Akunting)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Aktivitas pembayaran yang diproses Admin di Website Maintenance otomatis masuk di sini agar
              Akunting dapat mencatat pemasukan klien dan pengeluaran operasional terkait.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular shrink-0">
            <span className="text-rose-700 dark:text-rose-400 font-semibold">
              Jasa Dibayar: -{formatRupiah(totalTaskPaidOut)}
            </span>
            {totalTaskExtraExpense > 0 && (
              <span className="text-rose-700 dark:text-rose-400 font-semibold">
                Biaya Lain: -{formatRupiah(totalTaskExtraExpense)}
              </span>
            )}
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
              Pemasukan Terkait: +{formatRupiah(totalTaskLinkedIncome)}
            </span>
            <button
              type="button"
              onClick={() => setShowStaffMovForm((v) => !v)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 text-white hover:bg-slate-800 dark:hover:bg-slate-700 whitespace-nowrap font-sans"
            >
              {showStaffMovForm ? 'Tutup Form Staff' : '+ Reimburse / Potongan Staff'}
            </button>
          </div>
        </div>

        {keuNotice && (
          <div className="mx-6 mt-4 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200 font-medium">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              {keuNotice}
            </span>
            <button type="button" onClick={() => setKeuNotice(null)} className="underline shrink-0">
              Tutup
            </button>
          </div>
        )}

        {keuError && (
          <div className="mx-6 mt-4 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
            <span>{keuError}</span>
            <button type="button" onClick={() => setKeuError(null)} className="underline shrink-0">
              Tutup
            </button>
          </div>
        )}

        {/* Tugas terverifikasi Admin yang belum dibayar */}
        {totalUnpaidVerified > 0 && (
          <div className="px-6 py-4 bg-amber-50/60 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800/80 space-y-3">
            <div className="text-xs font-semibold text-amber-900 dark:text-amber-300">
              {totalUnpaidVerified} tugas terverifikasi Admin menunggu pencairan pembayaran:
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {unpaidVerifiedMaintenance.map((m) => (
                <div
                  key={`mnt-${m.id}`}
                  className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      Programmer · {m.programmer} ({getDesaName(m.desa_id)})
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{m.website_url}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPayingTask({
                        sumber: 'website_maintenance',
                        tugasId: m.id,
                        penerima: m.programmer,
                        desaName: getDesaName(m.desa_id),
                        judul: m.website_url,
                      });
                      setTaskPayNominal(500000);
                      setTaskPayNote(`Pembayaran jasa Programmer (${m.programmer}) · ${getDesaName(m.desa_id)}`);
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 shrink-0"
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    Bayar
                  </button>
                </div>
              ))}
              {unpaidVerifiedJadwal.map((j) => (
                <div
                  key={`jdw-${j.id}`}
                  className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      Teknisi · {j.penanggung_jawab} ({getDesaName(j.desa_id)})
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{j.jenis_keperluan}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPayingTask({
                        sumber: 'jadwal_kunjungan',
                        tugasId: j.id,
                        penerima: j.penanggung_jawab,
                        desaName: getDesaName(j.desa_id),
                        judul: j.jenis_keperluan,
                      });
                      setTaskPayNominal(250000);
                      setTaskPayNote(
                        `Pembayaran jasa & transport Teknisi (${j.penanggung_jawab}) · ${getDesaName(j.desa_id)}`
                      );
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 shrink-0"
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    Bayar
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {pendingReimburseClaims.length > 0 && (
          <div className="px-6 py-4 bg-blue-50/50 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-800/80 space-y-3">
            <div className="text-xs font-semibold text-blue-900 dark:text-blue-300">
              {pendingReimburseClaims.length} pengajuan reimburse / klaim lapangan dari Programmer &amp; Teknisi menunggu pembayaran:
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pendingReimburseClaims.map((claim) => {
                const isPicking = settlingClaimId === claim.id;
                const chosenBankId = resolveValidBankId(bankList, settleClaimBankId);
                return (
                  <div
                    key={claim.id}
                    className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-lg p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {claim.penerima_nama} ({claim.penerima_role.toUpperCase()}) · {formatRupiah(claim.nominal)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {claim.referensi} · {claim.keterangan}
                        </div>
                      </div>
                      {!isPicking && (
                        <button
                          type="button"
                          onClick={() => {
                            setSettlingClaimId(claim.id);
                            setSettleClaimBankId(resolveValidBankId(bankList, activeBanks[0]?.id));
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 shrink-0"
                        >
                          <Banknote className="w-3.5 h-3.5" />
                          Bayar Reimburse
                        </button>
                      )}
                    </div>
                    {isPicking && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        <select
                          aria-label="Pilih rekening sumber reimburse"
                          value={chosenBankId}
                          onChange={(e) => setSettleClaimBankId(Number(e.target.value))}
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                        >
                          {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.nama_bank} ({formatRupiah(bankBalances.find((x) => x.id === b.id)?.saldo_akhir ?? 0)})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => {
                            const bankLabel =
                              bankList.find((b) => b.id === chosenBankId)?.nama_bank ?? 'Rekening Kas';
                            const res = settleStaffMovement({
                              movement_id: claim.id,
                              bank_id: chosenBankId,
                              tanggal: getTodayIso(),
                              diproses_oleh: currentProfile?.namaLengkap ?? 'Akunting',
                              diproses_oleh_role:
                                currentProfile?.role === 'akunting' ? 'akunting' : 'admin',
                              catat_mutasi_bank: true,
                            });
                            if (!res.ok) {
                              setKeuError(res.error || 'Gagal mencairkan reimburse.');
                            } else {
                              setKeuError(null);
                              setKeuNotice(
                                `Reimburse ${claim.referensi} sebesar ${formatRupiah(
                                  claim.nominal
                                )} kepada ${claim.penerima_nama} berhasil dibayarkan dari ${bankLabel}.`
                              );
                            }
                            setSettlingClaimId(null);
                          }}
                          className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                        >
                          Konfirmasi Bayar
                        </button>
                        <button
                          type="button"
                          onClick={() => setSettlingClaimId(null)}
                          className="px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                        >
                          Batal
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {showStaffMovForm && (
          <form
            onSubmit={handleSubmitStaffMovement}
            className="mx-6 my-4 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Catat Reimburse, Potongan, atau Penyesuaian Pembayaran Programmer &amp; Teknisi
              </div>
              <button
                type="button"
                onClick={() => setShowStaffMovForm(false)}
                className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:underline"
              >
                Batal
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Programmer / Teknisi
                </label>
                <select
                  value={staffTargetVal}
                  onChange={(e) => setStaffTargetVal(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {staffOptions.map((u) => (
                    <option key={u.uid} value={`${u.role}:${u.namaLengkap}`}>
                      {u.namaLengkap} ({u.role.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Kategori</label>
                <select
                  value={staffMovKategori}
                  onChange={(e) => {
                    const val = e.target.value as 'reimburse' | 'potongan' | 'penyesuaian';
                    setStaffMovKategori(val);
                    if (val === 'potongan') setStaffMovArah('keluar');
                    else if (val === 'reimburse') setStaffMovArah('masuk');
                  }}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="reimburse">Reimburse</option>
                  <option value="potongan">Potongan / Kasbon</option>
                  <option value="penyesuaian">Penyesuaian</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Arah Arus Kas</label>
                <select
                  value={staffMovArah}
                  disabled={staffMovKategori === 'potongan'}
                  onChange={(e) => setStaffMovArah(e.target.value as 'masuk' | 'keluar')}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/40"
                >
                  <option value="masuk">Kas Keluar (-) → Staff Masuk (+)</option>
                  <option value="keluar">Kas Masuk (+) ← Potongan Staff (-)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Nominal (Rp)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={staffMovNominal}
                  onChange={(e) => setStaffMovNominal(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Rekening Bank</label>
                <select
                  value={staffMovBankId}
                  onChange={(e) => setStaffMovBankId(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nama_bank}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <input
                type="text"
                required
                placeholder="Keterangan reimburse / potongan / penyesuaian"
                value={staffMovKet}
                onChange={(e) => setStaffMovKet(e.target.value)}
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 whitespace-nowrap"
              >
                Simpan ke Riwayat Staff &amp; Kas
              </button>
            </div>
          </form>
        )}

        {payingTask && (
          <form
            onSubmit={handleConfirmUnpaidTaskPayment}
            className="mx-6 my-4 p-4 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/30 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Catat Pembayaran &amp; Pengeluaran Jasa · {payingTask.penerima} ({payingTask.desaName})
              </div>
              <button
                type="button"
                onClick={() => setPayingTask(null)}
                className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:underline"
              >
                Batal
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Nominal (Rp)</label>
                <input
                  type="number"
                  min={1000}
                  required
                  value={taskPayNominal}
                  onChange={(e) => setTaskPayNominal(Number(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Rekening Sumber</label>
                <select
                  value={taskPayBankId}
                  onChange={(e) => setTaskPayBankId(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nama_bank} ({b.jenis})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">Keterangan</label>
                <input
                  type="text"
                  required
                  value={taskPayNote}
                  onChange={(e) => setTaskPayNote(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
              >
                Simpan Pembayaran &amp; Mutasi Pengeluaran
              </button>
            </div>
          </form>
        )}

        <div className="table-wrap">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Referensi</th>
                <th className="py-3 px-4 whitespace-nowrap">Tanggal &amp; Bank</th>
                <th className="py-3 px-4 whitespace-nowrap">Penerima &amp; Role</th>
                <th className="py-3 px-4">Desa &amp; Tugas</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Pengeluaran Jasa</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Pemasukan Terkait</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Pengeluaran Lain</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Catat Akunting</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {pembayaranTugasList.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-sm text-slate-400 dark:text-slate-500">
                    Belum ada aktivitas pembayaran tugas dari Admin ke Teknisi/Programmer.
                  </td>
                </tr>
              ) : (
                pembayaranTugasList.map((p) => (
                  <React.Fragment key={p.id}>
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {p.referensi}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        <div className="font-mono-tabular">{p.tanggal}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {bankList.find((b) => b.id === p.bank_id)?.nama_bank ?? '-'}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{p.penerima_nama}</div>
                        <div className="text-[11px] uppercase font-semibold text-blue-700 dark:text-blue-400">
                          {p.penerima_role} · oleh {p.dibayar_oleh} (
                          {p.dibayar_oleh_role === 'akunting' ? 'Akunting' : 'Admin'}
                          )
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{getDesaName(p.desa_id)}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{p.judul_tugas}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                        <div>-{formatRupiah(Math.abs(p.nominal))}</div>
                        <div className="text-[11px] font-sans font-medium text-rose-600 dark:text-rose-400">
                          Keluar · Pengeluaran
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {(p.total_pemasukan_terkait ?? 0) > 0
                          ? `+${formatRupiah(p.total_pemasukan_terkait ?? 0)}`
                          : '-'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                        {(p.total_pengeluaran_tambahan ?? 0) > 0
                          ? `-${formatRupiah(p.total_pengeluaran_tambahan ?? 0)}`
                          : '-'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEntryTargetId(p.id);
                            setEntryJenis('pemasukan');
                            setEntryNominal(0);
                            setEntryBankId(p.bank_id);
                            setEntryDate(getTodayIso());
                            setEntryKet(`Pemasukan layanan ${getDesaName(p.desa_id)} (${p.referensi})`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          Pemasukan
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEntryTargetId(p.id);
                            setEntryJenis('pengeluaran');
                            setEntryNominal(0);
                            setEntryBankId(p.bank_id);
                            setEntryDate(getTodayIso());
                            setEntryKet(`Biaya tambahan ${p.judul_tugas} (${p.referensi})`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 rounded-md hover:bg-rose-100 dark:hover:bg-rose-900/60"
                        >
                          <MinusCircle className="w-3.5 h-3.5" />
                          Pengeluaran
                        </button>
                      </td>
                    </tr>
                    {entryTargetId === p.id && (
                      <tr className="bg-slate-50 dark:bg-slate-800/60">
                        <td colSpan={8} className="px-4 py-3">
                          <form
                            onSubmit={handleSubmitAccountingEntry}
                            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
                          >
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                                Jenis Pencatatan ({p.referensi})
                              </label>
                              <select
                                value={entryJenis}
                                onChange={(e) =>
                                  setEntryJenis(e.target.value as 'pemasukan' | 'pengeluaran')
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                              >
                                <option value="pemasukan">Pemasukan (+)</option>
                                <option value="pengeluaran">Pengeluaran Tambahan (-)</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                                Nominal (Rp)
                              </label>
                              <input
                                type="number"
                                min={1}
                                required
                                value={entryNominal}
                                onChange={(e) => setEntryNominal(Number(e.target.value) || 0)}
                                className="w-full px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                                Rekening Bank
                              </label>
                              <select
                                value={entryBankId}
                                onChange={(e) => setEntryBankId(Number(e.target.value))}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                              >
                                {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.nama_bank}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                                Keterangan Mutasi
                              </label>
                              <input
                                type="text"
                                required
                                value={entryKet}
                                onChange={(e) => setEntryKet(e.target.value)}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="submit"
                                className="px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 whitespace-nowrap"
                              >
                                Simpan Mutasi
                              </button>
                              <button
                                type="button"
                                onClick={() => setEntryTargetId(null)}
                                className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                              >
                                Batal
                              </button>
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Riwayat Mutasi Kas */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Riwayat Mutasi Kas ({filteredMutasiList.length})
            </h2>
            {(mutasiBankFilter !== 'semua' || mutasiJenisFilter !== 'semua') && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-tabular">
                Subtotal filter — Masuk{' '}
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">+{formatRupiah(filteredMutasiMasuk)}</span> · Keluar{' '}
                <span className="text-rose-700 dark:text-rose-400 font-semibold">-{formatRupiah(filteredMutasiKeluar)}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter rekening mutasi"
              value={String(mutasiBankFilter)}
              onChange={(e) =>
                setMutasiBankFilter(e.target.value === 'semua' ? 'semua' : Number(e.target.value))
              }
              className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="semua">Semua Rekening Bank</option>
              {bankList.map((b) => (
                <option key={b.id} value={String(b.id)}>
                  {b.nama_bank} ({b.jenis})
                </option>
              ))}
            </select>
            <select
              aria-label="Filter jenis mutasi"
              value={mutasiJenisFilter}
              onChange={(e) =>
                setMutasiJenisFilter(e.target.value as 'semua' | 'pemasukan' | 'pengeluaran')
              }
              className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="semua">Semua Tipe</option>
              <option value="pemasukan">Pemasukan (+)</option>
              <option value="pengeluaran">Pengeluaran (-)</option>
            </select>
          </div>
        </div>
        <div className="table-wrap">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-3 px-4 whitespace-nowrap">Bank</th>
                <th className="py-3 px-4 whitespace-nowrap">Referensi</th>
                <th className="py-3 px-4 whitespace-nowrap">Arah / Tipe</th>
                <th className="py-3 px-4 whitespace-nowrap">Keterangan</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {filteredMutasiList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-400 dark:text-slate-500">
                    {mutasiList.length === 0
                      ? 'Belum ada riwayat mutasi kas.'
                      : 'Tidak ada mutasi kas yang sesuai filter.'}
                  </td>
                </tr>
              ) : (
                filteredMutasiList.map((m) => {
                  const mappedBankId = resolveValidBankId(bankList, m.bank_id);
                  return (
                  <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {m.tanggal}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {bankList.find((b) => b.id === mappedBankId)?.nama_bank ?? '-'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">{m.referensi}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          m.jenis === 'pemasukan' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {m.jenis === 'pemasukan' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        )}
                        {m.jenis === 'pemasukan' ? 'Masuk (Pemasukan)' : 'Keluar (Pengeluaran)'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-900 dark:text-slate-100">{m.keterangan}</td>
                    <td
                      className={`py-3 px-4 text-right font-mono-tabular font-semibold whitespace-nowrap ${
                        m.jenis === 'pemasukan' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {m.jenis === 'pemasukan' ? '+' : '-'}
                      {formatRupiah(Math.abs(m.nominal))}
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
};

/**
 * Pengaturan Rekening Admin Utama untuk pembayaran portal pembeli.
 * Diatur oleh Admin Utama di sini (Keuangan → Bank); perubahan langsung tercermin
 * di panel keranjang & halaman Pesanan Saya pembeli (tanpa hardcode).
 */
const PengaturanPembayaranPortal: React.FC = () => {
  const { bankList, pengaturanPembayaran, setPengaturanPembayaran } = useSimad();
  const [draftRekeningId, setDraftRekeningId] = useState<number | null>(
    pengaturanPembayaran.rekeningUtamaId
  );
  const [dpPersen, setDpPersen] = useState<number>(pengaturanPembayaran.dpPersenDefault);
  const [notice, setNotice] = useState<string | null>(null);

  React.useEffect(() => {
    setDraftRekeningId(pengaturanPembayaran.rekeningUtamaId);
    setDpPersen(pengaturanPembayaran.dpPersenDefault);
  }, [pengaturanPembayaran.rekeningUtamaId, pengaturanPembayaran.dpPersenDefault]);

  const rekeningAktif = bankList.filter((b) => b.status === 'aktif');
  const clampedDp = Math.min(100, Math.max(1, Math.round(dpPersen || 30)));
  const isDirty =
    draftRekeningId !== pengaturanPembayaran.rekeningUtamaId ||
    clampedDp !== pengaturanPembayaran.dpPersenDefault;

  const live = resolveRekeningAdminUtama(bankList, {
    rekeningUtamaId: draftRekeningId,
    dpPersenDefault: clampedDp,
  });

  const simpan = (e: React.FormEvent) => {
    e.preventDefault();
    setPengaturanPembayaran({
      rekeningUtamaId: draftRekeningId,
      dpPersenDefault: clampedDp,
    });
    setNotice('Pengaturan pembayaran portal tersimpan — langsung berlaku di sisi pembeli.');
    window.setTimeout(() => setNotice(null), 4000);
  };

  return (
    <form onSubmit={simpan} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
            <Landmark className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pengaturan Pembayaran Portal — Rekening Admin Utama
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Rekening &amp; aturan DP ini otomatis dipakai di Katalog Pembeli (skema DP + Pelunasan / Bayar Penuh via transfer bank).
            </p>
          </div>
        </div>
        {isDirty && (
          <span className="rounded-md bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            Perubahan belum disimpan
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Rekening Admin Utama</label>
          <select
            value={draftRekeningId ?? 'auto'}
            onChange={(e) =>
              setDraftRekeningId(e.target.value === 'auto' ? null : Number(e.target.value))
            }
            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          >
            <option value="auto">Otomatis (rekening Operasional aktif pertama)</option>
            {rekeningAktif.map((b) => (
              <option key={b.id} value={b.id}>
                {b.nama_bank} — {b.nomor_rekening} ({b.jenis})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Persentase DP Default (%) — skema DP + Pelunasan
          </label>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={100}
              value={dpPersen}
              onChange={(e) => setDpPersen(Number(e.target.value))}
              className="w-24 px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
            {[30, 50].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setDpPersen(p)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                  dpPersen === p
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                {p}%
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700"
          >
            <Save className="h-4 w-4" />
            Simpan Pengaturan
          </button>
        </div>
      </div>

      {/* Live preview — sama persis dengan yang dilihat pembeli */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wide text-blue-700 dark:text-blue-400">
          <span className="flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5" />
            Pratinjau yang dilihat pembeli
          </span>
          <span className="text-[11px] font-medium normal-case text-slate-500 dark:text-slate-400">
            Sumber:{' '}
            {live.sumber === 'fallback'
              ? 'Fallback default'
              : live.sumber === 'otomatis'
                ? 'Otomatis'
                : 'Pengaturan admin'}
          </span>
        </div>
        {live.sumber === 'fallback' ? (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            Belum ada rekening bank aktif di master data — portal memakai rekening fallback yang aman.
            Tambahkan rekening bank di atas agar pembeli transfer ke rekening resmi Anda.
          </p>
        ) : (
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">{live.namaBank}</strong> ·{' '}
            <span className="font-mono text-slate-800 dark:text-slate-200">{live.nomorRekening}</span> · a.n. {live.atasNama} · DP
            default <strong className="font-mono-tabular text-blue-700 dark:text-blue-400">{live.dpPersen}%</strong>
          </p>
        )}
      </div>

      {notice && (
        <p className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
          {notice}
        </p>
      )}
    </form>
  );
};
