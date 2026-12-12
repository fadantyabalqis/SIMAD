import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  Filter,
  PlusCircle,
  RotateCcw,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatRupiah, useSimad } from '../../context/SimadContext';
import { StaffPaymentMovementItem } from '../../types/simad';
import { getTodayIso } from '../../utils/dateHelper';
import { resolveValidBankId } from '../../utils/saldoBank';

interface TaskPaymentRow {
  key: string;
  sumber: 'website_maintenance' | 'jadwal_kunjungan';
  tugasId: number;
  desaName: string;
  judulTugas: string;
  pelaksanaNama: string;
  pelaksanaRole: 'programmer' | 'teknisi';
  tanggalSelesai: string;
  tanggalVerifikasi: string;
  verifiedBy: string;
  tanggalBayar: string;
  nominal: number | null;
  statusPembayaran: 'belum_diverifikasi' | 'menunggu_pembayaran' | 'dibayar';
  diprosesOleh: string;
  diprosesRole: 'admin' | 'akunting' | '-';
  referensi: string;
}

export const StaffPaymentHistoryView: React.FC = () => {
  const { currentProfile, registeredUsers } = useAuth();
  const {
    desaList,
    bankList,
    maintenanceList,
    jadwalList,
    pembayaranTugasList,
    staffMovementList,
    recordStaffMovement,
    settleStaffMovement,
  } = useSimad();

  const role = currentProfile?.role;
  const isProgrammer = role === 'programmer';
  const isTeknisi = role === 'teknisi';
  const isFinanceOrAdmin = role === 'admin' || role === 'akunting';

  const [activeTab, setActiveTab] = useState<'pembayaran_tugas' | 'riwayat_mutasi'>('pembayaran_tugas');
  const [onlyMine, setOnlyMine] = useState<boolean>(isProgrammer || isTeknisi);
  const [roleFilter, setRoleFilter] = useState<'semua' | 'programmer' | 'teknisi'>('semua');

  // Filter untuk Daftar Pembayaran Tugas
  const [taskStatusFilter, setTaskStatusFilter] = useState<
    'semua' | 'dibayar' | 'menunggu_pembayaran' | 'belum_diverifikasi'
  >('semua');
  const [taskDateFrom, setTaskDateFrom] = useState('');
  const [taskDateTo, setTaskDateTo] = useState('');

  // Filter untuk Riwayat Masuk & Keluar
  const [arahFilter, setArahFilter] = useState<'semua' | 'masuk' | 'keluar'>('semua');
  const [kategoriFilter, setKategoriFilter] = useState<
    'semua' | StaffPaymentMovementItem['kategori']
  >('semua');
  const [statusFilter, setStatusFilter] = useState<'semua' | StaffPaymentMovementItem['status']>(
    'semua'
  );
  const [movDateFrom, setMovDateFrom] = useState('');
  const [movDateTo, setMovDateTo] = useState('');

  // Form untuk Catat Penyesuaian / Potongan / Reimburse (Admin/Akunting) atau Klaim Pengeluaran Lapangan (Teknisi/Programmer)
  const [showAddMovement, setShowAddMovement] = useState(false);
  const [movNotice, setMovNotice] = useState<string | null>(null);
  const [movError, setMovError] = useState<string | null>(null);

  const staffOptions = useMemo(
    () =>
      registeredUsers.filter(
        (u) => u.status === 'aktif' && (u.role === 'programmer' || u.role === 'teknisi')
      ),
    [registeredUsers]
  );

  const activeBanks = useMemo(() => bankList.filter((b) => b.status === 'aktif'), [bankList]);
  const defaultStaff =
    (isProgrammer || isTeknisi ? currentProfile : staffOptions[0]) ?? staffOptions[0];

  const [formStaffNama, setFormStaffNama] = useState<string>(
    defaultStaff?.namaLengkap ?? ''
  );
  const [formStaffRole, setFormStaffRole] = useState<'programmer' | 'teknisi'>(
    defaultStaff?.role === 'programmer' ? 'programmer' : 'teknisi'
  );
  const [formKategori, setFormKategori] = useState<'reimburse' | 'potongan' | 'penyesuaian'>(
    'reimburse'
  );
  const [formArah, setFormArah] = useState<'masuk' | 'keluar'>(isFinanceOrAdmin ? 'masuk' : 'keluar');
  const [formNominal, setFormNominal] = useState<number>(0);
  const [formBankId, setFormBankId] = useState<number>(
    activeBanks[0]?.id ?? bankList[0]?.id ?? 1
  );
  const [formDate, setFormDate] = useState<string>(getTodayIso());
  const [formCatatBank, setFormCatatBank] = useState<boolean>(isFinanceOrAdmin);
  const [formKeterangan, setFormKeterangan] = useState<string>('');
  const [settlingId, setSettlingId] = useState<number | null>(null);
  const [settleBankId, setSettleBankId] = useState<number>(
    activeBanks[0]?.id ?? bankList[0]?.id ?? 1
  );

  useEffect(() => {
    if (!isFinanceOrAdmin || staffOptions.length === 0) return;
    const exists = staffOptions.some(
      (u) => u.namaLengkap === formStaffNama && u.role === formStaffRole
    );
    if (!exists) {
      setFormStaffNama(staffOptions[0].namaLengkap);
      setFormStaffRole(staffOptions[0].role === 'programmer' ? 'programmer' : 'teknisi');
    }
  }, [isFinanceOrAdmin, staffOptions, formStaffNama, formStaffRole]);

  const getDesaName = (id?: number) =>
    id != null ? desaList.find((d) => d.id === id)?.nama_desa ?? '-' : '-';
  const getBankName = (id?: number) =>
    id != null ? bankList.find((b) => b.id === id)?.nama_bank ?? '-' : '-';

  const matchesCurrentStaff = (nama: string) => {
    if (!currentProfile) return true;
    const target = nama.trim().toLowerCase();
    if (!target) return false;
    const fullName = currentProfile.namaLengkap.trim().toLowerCase();
    const userHandle = currentProfile.username.trim().toLowerCase();
    if (target === fullName || target === userHandle) return true;
    const firstWord = fullName.split(/\s+/)[0] ?? '';
    if (firstWord.length < 3) return false;
    return target.split(/\s+/).includes(firstWord);
  };

  const resolveProcessorRole = (
    name?: string,
    explicit?: 'admin' | 'akunting'
  ): 'admin' | 'akunting' | '-' => {
    if (explicit) return explicit;
    if (!name) return '-';
    const matched = registeredUsers.find(
      (u) => u.namaLengkap.toLowerCase() === name.trim().toLowerCase()
    );
    if (matched?.role === 'akunting') return 'akunting';
    if (matched?.role === 'admin' || name.toLowerCase().includes('admin')) return 'admin';
    return 'admin';
  };

  // Build unified list of task payment records (from completed/reported/verified/paid tasks)
  const taskPaymentRows = useMemo<TaskPaymentRow[]>(() => {
    const payByTaskKey = new Map(
      pembayaranTugasList.map((p) => [`${p.sumber_tugas}:${p.tugas_id}`, p])
    );

    const maintRows: TaskPaymentRow[] = maintenanceList
      .filter((m) => m.status === 'pending_verification' || m.status === 'selesai')
      .map((m) => {
        const pay = payByTaskKey.get(`website_maintenance:${m.id}`);
        const statusPembayaran: TaskPaymentRow['statusPembayaran'] =
          m.payment_status === 'dibayar'
            ? 'dibayar'
            : m.status === 'selesai'
              ? 'menunggu_pembayaran'
              : 'belum_diverifikasi';
        return {
          key: `mnt-${m.id}`,
          sumber: 'website_maintenance',
          tugasId: m.id,
          desaName: getDesaName(m.desa_id),
          judulTugas: `${
            m.assignment_type === 'instalasi_sid' ? 'Instalasi SID' : 'Maintenance Website'
          } · ${m.website_url}`,
          pelaksanaNama: m.programmer,
          pelaksanaRole: 'programmer',
          tanggalSelesai: m.reported_at || '-',
          tanggalVerifikasi: m.verified_at || '-',
          verifiedBy: m.verified_by || '-',
          tanggalBayar: pay?.tanggal || m.payment_date || '-',
          nominal: pay?.nominal ?? m.payment_amount ?? null,
          statusPembayaran,
          diprosesOleh: pay?.dibayar_oleh || m.payment_by || '-',
          diprosesRole:
            statusPembayaran === 'dibayar'
              ? resolveProcessorRole(pay?.dibayar_oleh || m.payment_by, pay?.dibayar_oleh_role)
              : '-',
          referensi: pay?.referensi || m.payment_ref || '-',
        };
      });

    const jadwalRows: TaskPaymentRow[] = jadwalList
      .filter((j) => j.status === 'selesai')
      .map((j) => {
        const pay = payByTaskKey.get(`jadwal_kunjungan:${j.id}`);
        const isVerified = j.verification_status === 'terverifikasi';
        const statusPembayaran: TaskPaymentRow['statusPembayaran'] =
          j.payment_status === 'dibayar'
            ? 'dibayar'
            : isVerified
              ? 'menunggu_pembayaran'
              : 'belum_diverifikasi';
        return {
          key: `jdw-${j.id}`,
          sumber: 'jadwal_kunjungan',
          tugasId: j.id,
          desaName: getDesaName(j.desa_id),
          judulTugas: j.jenis_keperluan,
          pelaksanaNama: j.penanggung_jawab,
          pelaksanaRole: 'teknisi',
          tanggalSelesai: j.completed_at || j.tanggal,
          tanggalVerifikasi: j.verified_at || '-',
          verifiedBy: j.verified_by || '-',
          tanggalBayar: pay?.tanggal || j.payment_date || '-',
          nominal: pay?.nominal ?? j.payment_amount ?? null,
          statusPembayaran,
          diprosesOleh: pay?.dibayar_oleh || j.payment_by || '-',
          diprosesRole:
            statusPembayaran === 'dibayar'
              ? resolveProcessorRole(pay?.dibayar_oleh || j.payment_by, pay?.dibayar_oleh_role)
              : '-',
          referensi: pay?.referensi || j.payment_ref || '-',
        };
      });

    return [...maintRows, ...jadwalRows].sort((a, b) => {
      const rank = (r: TaskPaymentRow) =>
        r.statusPembayaran === 'dibayar' ? 0 : r.statusPembayaran === 'menunggu_pembayaran' ? 1 : 2;
      return rank(a) - rank(b);
    });
  }, [maintenanceList, jadwalList, pembayaranTugasList, desaList, registeredUsers]);

  // Role-scoped task rows
  const roleScopedTasks = useMemo(() => {
    return taskPaymentRows.filter((row) => {
      if (isProgrammer) {
        if (row.pelaksanaRole !== 'programmer') return false;
        if (onlyMine && !matchesCurrentStaff(row.pelaksanaNama)) return false;
        return true;
      }
      if (isTeknisi) {
        if (row.pelaksanaRole !== 'teknisi') return false;
        if (onlyMine && !matchesCurrentStaff(row.pelaksanaNama)) return false;
        return true;
      }
      if (roleFilter !== 'semua' && row.pelaksanaRole !== roleFilter) return false;
      return true;
    });
  }, [taskPaymentRows, isProgrammer, isTeknisi, onlyMine, roleFilter, currentProfile]);

  const filteredTaskRows = useMemo(() => {
    return roleScopedTasks.filter((row) => {
      if (taskStatusFilter !== 'semua' && row.statusPembayaran !== taskStatusFilter) return false;
      const cmpDate = row.tanggalBayar !== '-' ? row.tanggalBayar : row.tanggalVerifikasi !== '-' ? row.tanggalVerifikasi : row.tanggalSelesai;
      if (taskDateFrom && cmpDate !== '-' && cmpDate < taskDateFrom) return false;
      if (taskDateTo && cmpDate !== '-' && cmpDate > taskDateTo) return false;
      return true;
    });
  }, [roleScopedTasks, taskStatusFilter, taskDateFrom, taskDateTo]);

  // Role-scoped movement ledger (Masuk & Keluar)
  const roleScopedMovements = useMemo(() => {
    return staffMovementList.filter((mv) => {
      if (isProgrammer) {
        if (mv.penerima_role !== 'programmer') return false;
        if (onlyMine && !matchesCurrentStaff(mv.penerima_nama)) return false;
        return true;
      }
      if (isTeknisi) {
        if (mv.penerima_role !== 'teknisi') return false;
        if (onlyMine && !matchesCurrentStaff(mv.penerima_nama)) return false;
        return true;
      }
      if (roleFilter !== 'semua' && mv.penerima_role !== roleFilter) return false;
      return true;
    });
  }, [staffMovementList, isProgrammer, isTeknisi, onlyMine, roleFilter, currentProfile]);

  // Arah arus kas sesuai peran yang sedang login:
  // - Programmer/Teknisi (penerima): pembayaran tugas & reimburse = MASUK (+), potongan/biaya talangan = KELUAR (-)
  // - Admin/Akunting (pembayar / kas kantor): pembayaran tugas & reimburse = KELUAR (-), potongan/kasbon kembali = MASUK (+), klaim masih diproses = belum berdampak ke kas
  const getViewerDirection = (
    mv: StaffPaymentMovementItem
  ): 'masuk' | 'keluar' | 'belum_berdampak' => {
    const staffDir: 'masuk' | 'keluar' =
      mv.kategori === 'pembayaran_tugas' ? 'masuk' : mv.arah;
    if (!isFinanceOrAdmin) return staffDir;
    if (mv.arah_kas_kantor) return mv.arah_kas_kantor;
    if (mv.status === 'diproses' || (mv.bank_id == null && mv.kategori !== 'pembayaran_tugas')) {
      return 'belum_berdampak';
    }
    return staffDir === 'masuk' ? 'keluar' : 'masuk';
  };

  const filteredMovements = useMemo(() => {
    return roleScopedMovements.filter((mv) => {
      const dir = getViewerDirection(mv);
      if (arahFilter !== 'semua' && dir !== arahFilter) return false;
      if (kategoriFilter !== 'semua' && mv.kategori !== kategoriFilter) return false;
      if (statusFilter !== 'semua' && mv.status !== statusFilter) return false;
      if (movDateFrom && mv.tanggal < movDateFrom) return false;
      if (movDateTo && mv.tanggal > movDateTo) return false;
      return true;
    });
  }, [
    roleScopedMovements,
    arahFilter,
    kategoriFilter,
    statusFilter,
    movDateFrom,
    movDateTo,
    isFinanceOrAdmin,
  ]);

  // KPI metrics (mengikuti perspektif pihak yang melihat)
  const totalMasuk = roleScopedMovements
    .filter((m) => getViewerDirection(m) === 'masuk')
    .reduce((sum, m) => sum + Math.abs(m.nominal), 0);
  const totalKeluar = roleScopedMovements
    .filter((m) => getViewerDirection(m) === 'keluar')
    .reduce((sum, m) => sum + Math.abs(m.nominal), 0);
  const saldoBersih = totalMasuk - totalKeluar;
  const waitingPaymentCount = roleScopedTasks.filter(
    (t) => t.statusPembayaran === 'menunggu_pembayaran'
  ).length;
  const paidTaskCount = roleScopedTasks.filter((t) => t.statusPembayaran === 'dibayar').length;

  if (!isProgrammer && !isTeknisi && !isFinanceOrAdmin) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-600 dark:text-rose-400 mx-auto" />
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Akses Terbatas</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Halaman Pembayaran &amp; Riwayat hanya tersedia untuk Programmer, Teknisi, Admin, dan Akunting.
        </p>
      </div>
    );
  }

  const handleSubmitMovement = (e: React.FormEvent) => {
    e.preventDefault();
    setMovError(null);
    setMovNotice(null);

    const targetNama =
      isProgrammer || isTeknisi ? currentProfile?.namaLengkap ?? formStaffNama : formStaffNama;
    const targetRole: 'programmer' | 'teknisi' = isProgrammer
      ? 'programmer'
      : isTeknisi
        ? 'teknisi'
        : formStaffRole;

    const effectiveArah: 'masuk' | 'keluar' = isFinanceOrAdmin
      ? formKategori === 'potongan'
        ? 'keluar'
        : formArah
      : 'keluar';

    const res = recordStaffMovement({
      penerima_nama: targetNama,
      penerima_role: targetRole,
      arah: effectiveArah,
      kategori: formKategori,
      nominal: formNominal,
      bank_id: formBankId,
      tanggal: formDate,
      status: isFinanceOrAdmin ? 'dibayar' : 'diproses',
      diproses_oleh: currentProfile?.namaLengkap ?? 'Administrator',
      diproses_oleh_role:
        currentProfile?.role === 'akunting'
          ? 'akunting'
          : currentProfile?.role === 'programmer'
            ? 'programmer'
            : currentProfile?.role === 'teknisi'
              ? 'teknisi'
              : 'admin',
      keterangan: formKeterangan,
      catat_mutasi_bank: isFinanceOrAdmin ? formCatatBank : false,
    });

    if (!res.ok) {
      setMovError(res.error || 'Gagal menyimpan catatan mutasi pembayaran.');
      return;
    }

    setMovNotice(
      isFinanceOrAdmin
        ? effectiveArah === 'masuk'
          ? `Catatan ${formKategori} sebesar ${formatRupiah(
              formNominal
            )} disimpan: Dana Masuk (+) untuk ${targetNama}${
              formCatatBank ? ' & Pengeluaran Kas Kantor (-) · Saldo Bank berkurang otomatis' : ' (catatan non-kas internal)'
            }.`
          : `Catatan ${formKategori} sebesar ${formatRupiah(
              formNominal
            )} disimpan: Potongan / Keluar (-) untuk ${targetNama}${
              formCatatBank ? ' & Masuk (+) ke Kas Kantor · Saldo Bank tersinkron' : ' (catatan non-kas internal)'
            }.`
        : `Pengajuan pengeluaran/reimburse sebesar ${formatRupiah(
            formNominal
          )} berhasil dicatat dengan status Diproses (menunggu pembayaran Admin/Akunting).`
    );
    setFormNominal(0);
    setFormKeterangan('');
    setShowAddMovement(false);
    setActiveTab('riwayat_mutasi');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Pembayaran &amp; Riwayat</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {isProgrammer
              ? 'Daftar pembayaran tugas website dari Admin / Akunting serta riwayat dana masuk & keluar Programmer'
              : isTeknisi
                ? 'Daftar pembayaran kunjungan lapangan dari Admin / Akunting serta riwayat dana masuk & keluar Teknisi'
                : 'Pantauan pembayaran tugas serta catatan dana masuk, reimburse, potongan, dan penyesuaian untuk Programmer & Teknisi'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(isProgrammer || isTeknisi) && (
            <button
              type="button"
              onClick={() => setOnlyMine((v) => !v)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                onlyMine
                  ? 'bg-slate-900 dark:bg-slate-700 border-slate-900 dark:border-slate-600 text-white'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {onlyMine ? 'Menampilkan Akun Saya' : 'Filter Akun Saya'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMovError(null);
              setShowAddMovement((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
          >
            <PlusCircle className="w-4 h-4" />
            {showAddMovement
              ? 'Tutup Form'
              : isFinanceOrAdmin
                ? '+ Catat Reimburse / Potongan'
                : '+ Catat Pengeluaran / Reimburse'}
          </button>
        </div>
      </div>

      {/* KPI Strip (perspektif arus kas sesuai role: Admin/Akunting = kas keluar; Programmer/Teknisi = dana masuk) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {isFinanceOrAdmin ? (
          <>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Total Pengeluaran ke Staff (Keluar)</span>
                <ArrowUpRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1.5 font-mono-tabular">
                -{formatRupiah(totalKeluar)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {paidTaskCount} honor tugas &amp; reimburse dibayarkan
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Total Dana Masuk (Potongan / Kasbon)</span>
                <ArrowDownLeft className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1.5 font-mono-tabular">
                +{formatRupiah(totalMasuk)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Potongan atau pengembalian kasbon dari staff
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Dampak Bersih ke Kas Kantor</span>
                <Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div
                className={`text-2xl font-bold mt-1.5 font-mono-tabular ${
                  saldoBersih < 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : saldoBersih > 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {saldoBersih > 0 ? '+' : ''}
                {formatRupiah(saldoBersih)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Pemasukan potongan dikurangi pengeluaran honor
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Total Dana Masuk (Penerimaan)</span>
                <ArrowDownLeft className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1.5 font-mono-tabular">
                +{formatRupiah(totalMasuk)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {paidTaskCount} tugas sudah dibayarkan
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Total Dana Keluar / Potongan</span>
                <ArrowUpRight className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1.5 font-mono-tabular">
                -{formatRupiah(totalKeluar)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Potongan, penyesuaian, atau pengeluaran lapangan
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Saldo Bersih Diterima</span>
                <Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>
              <div
                className={`text-2xl font-bold mt-1.5 font-mono-tabular ${
                  saldoBersih < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {formatRupiah(saldoBersih)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Dana masuk dikurangi dana keluar</div>
            </div>
          </>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Menunggu Pembayaran Admin/Akunting</span>
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1.5 font-mono-tabular">
            {waitingPaymentCount} Tugas
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Sudah diverifikasi Admin &amp; siap dibayar
          </div>
        </div>
      </div>

      {movNotice && (
        <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200 font-medium">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {movNotice}
          </span>
          <button type="button" onClick={() => setMovNotice(null)} className="underline shrink-0">
            Tutup
          </button>
        </div>
      )}

      {movError && (
        <div className="bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl px-4 py-3 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
          <span>{movError}</span>
          <button type="button" onClick={() => setMovError(null)} className="underline shrink-0">
            Tutup
          </button>
        </div>
      )}

      {/* Form Catat Masuk / Keluar / Reimburse / Potongan */}
      {showAddMovement && (
        <form
          onSubmit={handleSubmitMovement}
          className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isFinanceOrAdmin
                  ? 'Catat Reimburse, Potongan, atau Penyesuaian Staff'
                  : 'Catat Pengeluaran Lapangan / Klaim Reimburse'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isFinanceOrAdmin
                  ? 'Tercatat langsung pada riwayat pembayaran masuk/keluar Programmer atau Teknisi.'
                  : 'Pengeluaran operasional lapangan dicatat sebagai dana keluar dengan status Diproses hingga diganti Admin/Akunting.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {isFinanceOrAdmin && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Programmer / Teknisi
                </label>
                <select
                  value={`${formStaffRole}:${formStaffNama}`}
                  onChange={(e) => {
                    const [r, ...rest] = e.target.value.split(':');
                    setFormStaffRole(r === 'programmer' ? 'programmer' : 'teknisi');
                    setFormStaffNama(rest.join(':'));
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {staffOptions.map((u) => (
                    <option key={u.uid} value={`${u.role}:${u.namaLengkap}`}>
                      {u.namaLengkap} ({u.role.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Kategori</label>
              <select
                value={formKategori}
                onChange={(e) => {
                  const val = e.target.value as 'reimburse' | 'potongan' | 'penyesuaian';
                  setFormKategori(val);
                  if (val === 'potongan') setFormArah('keluar');
                  else if (val === 'reimburse') setFormArah(isFinanceOrAdmin ? 'masuk' : 'keluar');
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="reimburse">Reimburse / Biaya Lapangan</option>
                {isFinanceOrAdmin && <option value="potongan">Potongan / Kasbon</option>}
                <option value="penyesuaian">Penyesuaian</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Jenis Aliran Dana</label>
              <select
                value={isFinanceOrAdmin ? formArah : 'keluar'}
                disabled={!isFinanceOrAdmin || formKategori === 'potongan'}
                onChange={(e) => setFormArah(e.target.value as 'masuk' | 'keluar')}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/40"
              >
                {isFinanceOrAdmin && (
                  <option value="masuk">Kas Keluar (-) → Masuk (+) ke Staff</option>
                )}
                <option value="keluar">
                  {isFinanceOrAdmin
                    ? 'Kas Masuk (+) ← Potongan (-) Staff'
                    : 'Dana Keluar (-) / Klaim Talangan Lapangan'}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nominal (Rp)</label>
              <input
                type="number"
                min={1}
                required
                value={formNominal}
                onChange={(e) => setFormNominal(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Tanggal</label>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            {isFinanceOrAdmin && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Rekening Bank (Jika Sinkron Kas)
                </label>
                <select
                  value={formBankId}
                  onChange={(e) => setFormBankId(Number(e.target.value))}
                  disabled={!formCatatBank}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/40"
                >
                  {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nama_bank} ({b.jenis})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={isFinanceOrAdmin ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-3'}>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Keterangan</label>
              <input
                type="text"
                required
                placeholder="Contoh: Reimburse BBM kunjungan Desa Karangkobar / Potongan kasbon"
                value={formKeterangan}
                onChange={(e) => setFormKeterangan(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
          </div>

          {isFinanceOrAdmin && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={formCatatBank}
                onChange={(e) => setFormCatatBank(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              Sekaligus catat ke Mutasi Kas &amp; Saldo Bank (Akunting)
            </label>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddMovement(false)}
              className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
            >
              Simpan Riwayat
            </button>
          </div>
        </form>
      )}

      {/* Role filter for Admin/Akunting + Main Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('pembayaran_tugas')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              activeTab === 'pembayaran_tugas'
                ? 'bg-slate-900 dark:bg-blue-600 border-slate-900 dark:border-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Banknote className="w-3.5 h-3.5" />
            Daftar Pembayaran Tugas ({roleScopedTasks.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('riwayat_mutasi')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
              activeTab === 'riwayat_mutasi'
                ? 'bg-slate-900 dark:bg-blue-600 border-slate-900 dark:border-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            Riwayat Pembayaran Masuk &amp; Keluar ({roleScopedMovements.length})
          </button>
        </div>

        {isFinanceOrAdmin && (
          <div className="flex items-center gap-1.5">
            {(['semua', 'programmer', 'teknisi'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize border ${
                  roleFilter === r
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {r === 'semua' ? 'Semua Role' : r}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: Daftar Pembayaran Tugas (Admin & Akunting) */}
      {activeTab === 'pembayaran_tugas' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 mr-1">
                <Filter className="w-3.5 h-3.5" />
                Status:
              </span>
              {(
                [
                  { id: 'semua', label: 'Semua' },
                  { id: 'dibayar', label: 'Sudah Dibayar' },
                  { id: 'menunggu_pembayaran', label: 'Terverifikasi · Menunggu Bayar' },
                  { id: 'belum_diverifikasi', label: 'Menunggu Verifikasi Admin' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setTaskStatusFilter(st.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    taskStatusFilter === st.id
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
              <input
                type="date"
                aria-label="Dari tanggal"
                value={taskDateFrom}
                onChange={(e) => setTaskDateFrom(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              <span className="text-xs text-slate-400 dark:text-slate-500">s/d</span>
              <input
                type="date"
                aria-label="Sampai tanggal"
                value={taskDateTo}
                onChange={(e) => setTaskDateTo(e.target.value)}
                className="px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
              {(taskStatusFilter !== 'semua' || taskDateFrom || taskDateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setTaskStatusFilter('semua');
                    setTaskDateFrom('');
                    setTaskDateTo('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="table-wrap">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4 whitespace-nowrap">Tugas &amp; Desa</th>
                    {(!onlyMine || isFinanceOrAdmin) && (
                      <th className="py-3 px-4 whitespace-nowrap">Pelaksana</th>
                    )}
                    <th className="py-3 px-4 whitespace-nowrap">Tanggal Verifikasi</th>
                    <th className="py-3 px-4 whitespace-nowrap">Tanggal Bayar</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">Nominal</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status Pembayaran</th>
                    <th className="py-3 px-4 whitespace-nowrap">Diproses Oleh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredTaskRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={!onlyMine || isFinanceOrAdmin ? 7 : 6}
                        className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        Belum ada tugas selesai / pembayaran yang sesuai filter saat ini.
                      </td>
                    </tr>
                  ) : (
                    filteredTaskRows.map((row) => (
                      <tr key={row.key} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{row.desaName}</div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{row.judulTugas}</div>
                          {row.referensi !== '-' && (
                            <div className="text-[11px] font-mono text-slate-400 dark:text-slate-500 mt-0.5">
                              Ref: {row.referensi}
                            </div>
                          )}
                        </td>
                        {(!onlyMine || isFinanceOrAdmin) && (
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{row.pelaksanaNama}</div>
                            <div className="text-[11px] uppercase font-semibold text-blue-700 dark:text-blue-400">
                              {row.pelaksanaRole}
                            </div>
                          </td>
                        )}
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono-tabular text-xs text-slate-700 dark:text-slate-300">
                            {row.tanggalVerifikasi}
                          </div>
                          {row.verifiedBy !== '-' && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">Oleh {row.verifiedBy}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.tanggalBayar}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold whitespace-nowrap">
                          {row.nominal != null ? (
                            isFinanceOrAdmin ? (
                              <div>
                                <span className="text-rose-700 dark:text-rose-400">
                                  -{formatRupiah(Math.abs(row.nominal))}
                                </span>
                                <div className="text-[11px] font-sans font-medium text-rose-600 dark:text-rose-400">
                                  Keluar · Pengeluaran
                                </div>
                              </div>
                            ) : (
                              <div>
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  +{formatRupiah(Math.abs(row.nominal))}
                                </span>
                                <div className="text-[11px] font-sans font-medium text-emerald-600 dark:text-emerald-400">
                                  Masuk · Penerimaan
                                </div>
                              </div>
                            )
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                          {row.statusPembayaran === 'dibayar' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Dibayar
                            </span>
                          ) : row.statusPembayaran === 'menunggu_pembayaran' ? (
                            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                              <Clock className="w-3.5 h-3.5" />
                              Siap Dibayar Admin/Akunting
                            </span>
                          ) : (
                            <span className="text-blue-700 dark:text-blue-400">Menunggu Verifikasi Admin</span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {row.statusPembayaran === 'dibayar' ? (
                            <div>
                              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                                {row.diprosesOleh}
                              </div>
                              <div className="text-[11px] uppercase font-semibold text-blue-700 dark:text-blue-400">
                                {row.diprosesRole === 'akunting' ? 'Akunting' : 'Admin'}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">Menunggu proses</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Riwayat Pembayaran Masuk & Keluar */}
      {activeTab === 'riwayat_mutasi' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <Filter className="w-3.5 h-3.5" />
                  Jenis:
                </span>
                {(
                  [
                    { id: 'semua', label: 'Semua Masuk & Keluar' },
                    {
                      id: 'masuk',
                      label: isFinanceOrAdmin ? 'Kas Masuk (+) / Potongan' : 'Dana Masuk (+)',
                    },
                    {
                      id: 'keluar',
                      label: isFinanceOrAdmin ? 'Kas Keluar (-) / Pengeluaran' : 'Dana Keluar (-)',
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setArahFilter(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      arahFilter === t.id
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter kategori"
                  value={kategoriFilter}
                  onChange={(e) =>
                    setKategoriFilter(e.target.value as typeof kategoriFilter)
                  }
                  className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="semua">Semua Kategori</option>
                  <option value="pembayaran_tugas">Pembayaran Tugas</option>
                  <option value="reimburse">Reimburse</option>
                  <option value="potongan">Potongan</option>
                  <option value="penyesuaian">Penyesuaian</option>
                </select>

                <select
                  aria-label="Filter status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="semua">Semua Status</option>
                  <option value="dibayar">Dibayar</option>
                  <option value="diproses">Diproses</option>
                  <option value="selesai">Selesai</option>
                </select>

                <input
                  type="date"
                  aria-label="Tanggal mulai"
                  value={movDateFrom}
                  onChange={(e) => setMovDateFrom(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
                <span className="text-xs text-slate-400 dark:text-slate-500">s/d</span>
                <input
                  type="date"
                  aria-label="Tanggal akhir"
                  value={movDateTo}
                  onChange={(e) => setMovDateTo(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />

                {(arahFilter !== 'semua' ||
                  kategoriFilter !== 'semua' ||
                  statusFilter !== 'semua' ||
                  movDateFrom ||
                  movDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setArahFilter('semua');
                      setKategoriFilter('semua');
                      setStatusFilter('semua');
                      setMovDateFrom('');
                      setMovDateTo('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="table-wrap">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4 whitespace-nowrap">Tanggal &amp; Referensi</th>
                    {(!onlyMine || isFinanceOrAdmin) && (
                      <th className="py-3 px-4 whitespace-nowrap">Penerima</th>
                    )}
                    <th className="py-3 px-4 whitespace-nowrap">Jenis &amp; Kategori</th>
                    <th className="py-3 px-4">Keterangan &amp; Tugas</th>
                    <th className="py-3 px-4 whitespace-nowrap">Status</th>
                    <th className="py-3 px-4 whitespace-nowrap">Diproses Oleh</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td
                        colSpan={!onlyMine || isFinanceOrAdmin ? 7 : 6}
                        className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        Belum ada riwayat pembayaran masuk atau keluar yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map((mv) => {
                      const viewerDir = getViewerDirection(mv);
                      return (
                      <tr key={mv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono-tabular text-xs font-medium text-slate-900 dark:text-slate-100">
                            {mv.tanggal}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{mv.referensi}</div>
                        </td>
                        {(!onlyMine || isFinanceOrAdmin) && (
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{mv.penerima_nama}</div>
                            <div className="text-[11px] uppercase font-semibold text-blue-700 dark:text-blue-400">
                              {mv.penerima_role}
                            </div>
                          </td>
                        )}
                        <td className="py-3 px-4 whitespace-nowrap">
                          {viewerDir === 'belum_berdampak' ? (
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                mv.status === 'diproses' ? 'text-amber-700 dark:text-amber-400' : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              <Clock className="w-3.5 h-3.5" />
                              {mv.status === 'diproses'
                                ? 'Klaim Staff (Belum Dibayar)'
                                : mv.diproses_oleh_role === 'programmer' ||
                                    mv.diproses_oleh_role === 'teknisi'
                                  ? 'Klaim Talangan (Sudah Diganti)'
                                  : 'Catatan Non-Kas'}
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-semibold ${
                                viewerDir === 'masuk' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {viewerDir === 'masuk' ? (
                                <ArrowDownLeft className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              )}
                              {viewerDir === 'masuk'
                                ? isFinanceOrAdmin
                                  ? 'Masuk (Potongan/Kas)'
                                  : 'Masuk (Penerimaan)'
                                : isFinanceOrAdmin
                                  ? 'Keluar (Pengeluaran)'
                                  : 'Keluar'}
                            </span>
                          )}
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize mt-0.5">
                            {mv.kategori.replace('_', ' ')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          <div className="text-slate-900 dark:text-slate-100">{mv.keterangan}</div>
                          {(mv.desa_id != null || mv.judul_tugas || mv.bank_id != null) && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {mv.desa_id != null ? `${getDesaName(mv.desa_id)} · ` : ''}
                              {mv.judul_tugas ? `${mv.judul_tugas} · ` : ''}
                              {mv.bank_id != null ? `Via ${getBankName(mv.bank_id)}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold capitalize whitespace-nowrap">
                          <span
                            className={
                              mv.status === 'dibayar' || mv.status === 'selesai'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }
                          >
                            {mv.status === 'dibayar'
                              ? 'Dibayar'
                              : mv.status === 'diproses'
                                ? 'Diproses'
                                : 'Selesai'}
                          </span>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {mv.status === 'diproses' ? (
                            <div className="space-y-1">
                              <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                                Menunggu Admin / Akunting
                              </div>
                              {isFinanceOrAdmin &&
                                (settlingId === mv.id ? (
                                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                    <select
                                      aria-label="Rekening pencairan klaim"
                                      value={resolveValidBankId(bankList, settleBankId)}
                                      onChange={(e) => setSettleBankId(Number(e.target.value))}
                                      className="px-2 py-1 text-[11px] border border-slate-300 dark:border-slate-700 rounded-md bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                                    >
                                      {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                                        <option key={b.id} value={b.id}>
                                          {b.nama_bank}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const chosenBank = resolveValidBankId(bankList, settleBankId);
                                        const bankLabel = getBankName(chosenBank);
                                        const res = settleStaffMovement({
                                          movement_id: mv.id,
                                          bank_id: chosenBank,
                                          tanggal: getTodayIso(),
                                          diproses_oleh: currentProfile?.namaLengkap ?? 'Administrator',
                                          diproses_oleh_role:
                                            currentProfile?.role === 'akunting' ? 'akunting' : 'admin',
                                          catat_mutasi_bank: true,
                                        });
                                        if (!res.ok) {
                                          setMovError(res.error || 'Gagal memproses reimburse.');
                                        } else {
                                          setMovError(null);
                                          setMovNotice(
                                            `Pengajuan ${mv.referensi} sebesar ${formatRupiah(
                                              mv.nominal
                                            )} kepada ${mv.penerima_nama} berhasil dibayarkan dari ${bankLabel}.`
                                          );
                                        }
                                        setSettlingId(null);
                                      }}
                                      className="px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                                    >
                                      Bayar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSettlingId(null)}
                                      className="px-1.5 py-1 text-[11px] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSettlingId(mv.id);
                                      setSettleBankId(resolveValidBankId(bankList, activeBanks[0]?.id));
                                    }}
                                    className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                                  >
                                    Bayar &amp; Sinkron Kas
                                  </button>
                                ))}
                            </div>
                          ) : (
                            <div>
                              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                                {mv.diproses_oleh}
                              </div>
                              <div className="text-[11px] uppercase font-semibold text-blue-700 dark:text-blue-400">
                                {mv.diproses_oleh_role === 'akunting'
                                  ? 'Akunting'
                                  : mv.diproses_oleh_role === 'programmer'
                                    ? 'Programmer'
                                    : mv.diproses_oleh_role === 'teknisi'
                                      ? 'Teknisi'
                                      : 'Admin'}
                              </div>
                            </div>
                          )}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono-tabular font-bold whitespace-nowrap ${
                            viewerDir === 'belum_berdampak'
                              ? 'text-slate-600 dark:text-slate-400'
                              : viewerDir === 'masuk'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {viewerDir === 'belum_berdampak'
                            ? formatRupiah(Math.abs(mv.nominal))
                            : `${viewerDir === 'masuk' ? '+' : '-'}${formatRupiah(
                                Math.abs(mv.nominal)
                              )}`}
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
      )}
    </div>
  );
};
