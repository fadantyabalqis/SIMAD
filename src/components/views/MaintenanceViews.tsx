import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Lock,
  Send,
  ShieldAlert,
  Square,
  CheckSquare,
  Wrench,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { formatRupiah, useSimad } from '../../context/SimadContext';
import {
  JadwalKunjunganItem,
  MaintenanceChecklist,
  NavRoute,
  WebsiteMaintenanceItem,
} from '../../types/simad';
import { getOffsetDateIso, getTodayIso } from '../../utils/dateHelper';
import { calculateSaldoBankSummary } from '../../utils/saldoBank';
import { getSafeExternalUrl } from '../../utils/sidDirectory';

interface MaintenanceViewsProps {
  mode: 'website-maintenance' | 'jadwal';
  initialMaintDesaId?: number | null;
  onClearInitialMaintDesa?: () => void;
  onNavigate?: (route: NavRoute) => void;
}

const CHECKLIST_LABELS: { key: keyof MaintenanceChecklist; label: string }[] = [
  { key: 'install_website', label: 'Install Website SID' },
  { key: 'setup_info_desa', label: 'Setup Profil & Info Desa' },
  { key: 'import_database', label: 'Import Database Kependudukan' },
  { key: 'menu_standar', label: 'Konfigurasi Menu Standar' },
  { key: 'foto_gambar', label: 'Unggah Foto & Galeri Desa' },
  { key: 'berita_dummy', label: 'Bersihkan Berita Dummy' },
  { key: 'no_404_page', label: 'Verifikasi Bebas Error 404' },
  { key: 'no_505_page', label: 'Verifikasi Bebas Error 500/505' },
  { key: 'sinkron_opendata', label: 'Sinkronisasi OpenData Kab.' },
  { key: 'domain_resmi_kominfo', label: 'Verifikasi Domain Resmi .desa.id' },
];

export const MaintenanceViews: React.FC<MaintenanceViewsProps> = ({
  mode,
  initialMaintDesaId,
  onClearInitialMaintDesa,
  onNavigate,
}) => {
  const {
    desaList,
    bankList,
    mutasiList,
    maintenanceList,
    websiteSyncAlerts,
    jadwalList,
    pembayaranTugasList,
    addMaintenance,
    toggleMaintenanceCheck,
    submitMaintenanceReport,
    verifyMaintenance,
    addJadwal,
    updateJadwalStatus,
    completeJadwal,
    verifyJadwal,
    payTaskAssignment,
  } = useSimad();
  const { currentProfile, registeredUsers } = useAuth();

  const role = currentProfile?.role;
  const isAdmin = role === 'admin';
  const isProgrammer = role === 'programmer';
  const isTeknisi = role === 'teknisi';

  const internalStaff = useMemo(
    () => registeredUsers.filter((u) => u.status === 'aktif' && u.role !== 'pembeli'),
    [registeredUsers]
  );
  const programmerStaff = useMemo(
    () => internalStaff.filter((u) => u.role === 'programmer'),
    [internalStaff]
  );
  const teknisiStaff = useMemo(
    () => internalStaff.filter((u) => u.role === 'teknisi'),
    [internalStaff]
  );
  const activeBanks = useMemo(
    () => bankList.filter((b) => b.status === 'aktif'),
    [bankList]
  );
  const { bankBalances } = useMemo(
    () => calculateSaldoBankSummary(bankList, mutasiList),
    [bankList, mutasiList]
  );
  const defaultBankId = activeBanks[0]?.id ?? bankList[0]?.id ?? 1;

  // ── Website Maintenance States ──────────────────────────────────────────────
  const [adminMaintTab, setAdminMaintTab] = useState<'website' | 'teknisi' | 'riwayat'>('website');
  const [selectedMaintId, setSelectedMaintId] = useState<number | null>(maintenanceList[0]?.id ?? null);
  const [maintFilter, setMaintFilter] = useState<'semua' | WebsiteMaintenanceItem['status']>('semua');
  const [onlyMyTasks, setOnlyMyTasks] = useState(false);
  const [showAddMaint, setShowAddMaint] = useState(false);
  const [newMaint, setNewMaint] = useState({
    desa_id: desaList[0]?.id ?? 1,
    website_url: desaList[0]?.domain ? `https://${desaList[0].domain}` : 'https://',
    programmer: programmerStaff[0]?.namaLengkap ?? '',
    penanggung_jawab: currentProfile?.namaLengkap ?? '',
    assignment_type: 'instalasi_sid' as 'instalasi_sid' | 'maintenance',
    deadline: getOffsetDateIso(14),
    keterangan: '',
  });
  const [showAllWebAlerts, setShowAllWebAlerts] = useState(false);

  const openMaintenanceForDesa = (desaId: number, fallbackReason?: string) => {
    const existing = maintenanceList.find((m) => m.desa_id === desaId && m.status !== 'selesai')
      ?? maintenanceList.find((m) => m.desa_id === desaId);
    setAdminMaintTab('website');
    if (existing) {
      setMaintFilter('semua');
      setOnlyMyTasks(false);
      setSelectedMaintId(existing.id);
      setShowAddMaint(false);
      setMaintNotice(`Membuka tugas maintenance untuk desa terkait.`);
      return;
    }
    const desa = desaList.find((d) => d.id === desaId);
    if (!desa) return;
    setNewMaint({
      desa_id: desa.id,
      website_url: desa.domain ? `https://${desa.domain.replace(/^https?:\/\//i, '')}` : 'https://',
      programmer:
        currentProfile?.role === 'programmer'
          ? currentProfile.namaLengkap
          : programmerStaff[0]?.namaLengkap ?? '',
      penanggung_jawab: currentProfile?.namaLengkap ?? '',
      assignment_type: 'maintenance',
      deadline: getOffsetDateIso(7),
      keterangan:
        fallbackReason ||
        desa.sync_reason ||
        'Perbaikan domain tidak aktif / sinkronisasi website desa pending.',
    });
    setShowAddMaint(true);
    setMaintNotice(
      `Form penugasan perbaikan untuk ${desa.nama_desa} telah disiapkan. Simpan untuk memulai pengerjaan.`
    );
  };

  useEffect(() => {
    if (mode !== 'website-maintenance' || !initialMaintDesaId) return;
    openMaintenanceForDesa(initialMaintDesaId);
    onClearInitialMaintDesa?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, initialMaintDesaId]);

  // Programmer report & Admin verification notes
  const [progReportNote, setProgReportNote] = useState('');
  const [adminVerifyNote, setAdminVerifyNote] = useState('');
  const [maintNotice, setMaintNotice] = useState<string | null>(null);
  const [maintError, setMaintError] = useState<string | null>(null);

  // Payment form state for Website Maintenance & Jadwal Kunjungan
  const [payingTarget, setPayingTarget] = useState<{
    sumber: 'website_maintenance' | 'jadwal_kunjungan';
    id: number;
    penerima: string;
    desaName: string;
    judul: string;
  } | null>(null);
  const [payNominal, setPayNominal] = useState<number>(350000);
  const [payBankId, setPayBankId] = useState<number>(defaultBankId);
  const [payDate, setPayDate] = useState<string>(getTodayIso());
  const [payNote, setPayNote] = useState<string>('');
  const [recordClientIncome, setRecordClientIncome] = useState<boolean>(false);
  const [incomeNominal, setIncomeNominal] = useState<number>(0);
  const [incomeBankId, setIncomeBankId] = useState<number>(defaultBankId);
  const [incomeNote, setIncomeNote] = useState<string>('');

  // Admin verification for technician visit reports
  const [verifyingJadwalId, setVerifyingJadwalId] = useState<number | null>(null);
  const [jadwalVerifyNote, setJadwalVerifyNote] = useState('');

  // ── Jadwal Kunjungan States ─────────────────────────────────────────────────
  const [showAddJadwal, setShowAddJadwal] = useState(false);
  const [completingJadwalId, setCompletingJadwalId] = useState<number | null>(null);
  const [jadwalFinishNote, setJadwalFinishNote] = useState('');
  const [jadwalFilterStatus, setJadwalFilterStatus] = useState<
    'semua' | JadwalKunjunganItem['status']
  >('semua');
  const [newJadwal, setNewJadwal] = useState({
    desa_id: desaList[0]?.id ?? 1,
    tanggal: getOffsetDateIso(3),
    waktu: '09:00 WIB',
    jenis_keperluan: '',
    penanggung_jawab:
      (isTeknisi ? currentProfile?.namaLengkap : teknisiStaff[0]?.namaLengkap) ?? '',
    urgency: 'sedang' as 'tinggi' | 'sedang' | 'rendah',
    catatan: '',
  });

  const getDesaName = (id: number) => desaList.find((d) => d.id === id)?.nama_desa ?? '-';
  const getBankName = (id?: number) => bankList.find((b) => b.id === id)?.nama_bank ?? '-';

  const matchesCurrentStaff = (assignee: string) => {
    if (!currentProfile) return true;
    const target = assignee.trim().toLowerCase();
    if (!target) return false;
    const fullName = currentProfile.namaLengkap.trim().toLowerCase();
    const userHandle = currentProfile.username.trim().toLowerCase();
    if (target === fullName || target === userHandle) return true;
    const firstWord = fullName.split(/\s+/)[0] ?? '';
    if (firstWord.length < 3) return false;
    return target.split(/\s+/).includes(firstWord);
  };

  const openPaymentPanel = (target: {
    sumber: 'website_maintenance' | 'jadwal_kunjungan';
    id: number;
    penerima: string;
    desaName: string;
    judul: string;
  }) => {
    setMaintError(null);
    setMaintNotice(null);
    setPayingTarget(target);
    setPayNominal(target.sumber === 'website_maintenance' ? 500000 : 250000);
    setPayBankId(defaultBankId);
    setPayDate(getTodayIso());
    setPayNote(
      target.sumber === 'website_maintenance'
        ? `Pembayaran jasa Programmer (${target.penerima}) · ${target.desaName}`
        : `Pembayaran jasa & transport Teknisi (${target.penerima}) · ${target.desaName}`
    );
    setRecordClientIncome(false);
    setIncomeNominal(0);
    setIncomeBankId(defaultBankId);
    setIncomeNote(`Penerimaan biaya layanan ${target.desaName}`);
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingTarget) return;
    setMaintError(null);
    const res = payTaskAssignment({
      sumber_tugas: payingTarget.sumber,
      tugas_id: payingTarget.id,
      nominal: payNominal,
      bank_id: payBankId,
      tanggal: payDate,
      dibayar_oleh: currentProfile?.namaLengkap ?? 'Administrator',
      dibayar_oleh_role: currentProfile?.role === 'akunting' ? 'akunting' : 'admin',
      catatan: payNote,
      ...(recordClientIncome && incomeNominal > 0
        ? {
            catat_pemasukan: {
              nominal: incomeNominal,
              bank_id: incomeBankId,
              keterangan: incomeNote,
            },
          }
        : {}),
    });
    if (!res.ok) {
      setMaintError(res.error || 'Gagal memproses pembayaran.');
      return;
    }
    setMaintNotice(
      `Pembayaran ${res.payment?.referensi ?? ''} sebesar ${formatRupiah(
        payNominal
      )} kepada ${payingTarget.penerima} berhasil dicatat dan tersinkron ke Saldo Bank & Akunting.`
    );
    setPayingTarget(null);
  };

  // ════════════════════════════════════════════════════════════════════════════
  // MODE 1: WEBSITE MAINTENANCE (Programmer & Admin)
  // ════════════════════════════════════════════════════════════════════════════
  if (mode === 'website-maintenance') {
    // Teknisi strictly cannot view or check programmer website tasks
    if (isTeknisi) {
      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-amber-600 dark:text-amber-400 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Akses Khusus Tim Website &amp; Admin</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
            Role Teknisi berfokus pada pekerjaan lapangan dan pengelolaan{' '}
            <strong className="text-slate-900 dark:text-slate-100">Jadwal Kunjungan</strong>. Daftar tugas website dan
            checklist 10 tahap programmer tidak tersedia pada akun Teknisi.
          </p>
        </div>
      );
    }

    const filteredMaint = maintenanceList.filter((m) => {
      if (maintFilter !== 'semua' && m.status !== maintFilter) return false;
      if (onlyMyTasks && !matchesCurrentStaff(m.programmer) && !matchesCurrentStaff(m.penanggung_jawab)) {
        return false;
      }
      return true;
    });
    const activeMaint = maintenanceList.find((m) => m.id === selectedMaintId) ?? null;

    // KPI counts for Admin
    const pendingWebVerifyCount = maintenanceList.filter(
      (m) => m.status === 'pending_verification'
    ).length;
    const pendingJadwalVerifyCount = jadwalList.filter(
      (j) => j.status === 'selesai' && j.verification_status !== 'terverifikasi'
    ).length;
    const unpaidVerifiedCount =
      maintenanceList.filter((m) => m.status === 'selesai' && m.payment_status !== 'dibayar').length +
      jadwalList.filter(
        (j) =>
          j.status === 'selesai' &&
          j.verification_status === 'terverifikasi' &&
          j.payment_status !== 'dibayar'
      ).length;
    const totalPaidOut = pembayaranTugasList.reduce((sum, p) => sum + p.nominal, 0);

    const sortedJadwalReports = [...jadwalList].sort((a, b) => {
      const rank = (j: JadwalKunjunganItem) => {
        if (j.status === 'selesai' && j.verification_status !== 'terverifikasi') return 0;
        if (j.status === 'selesai' && j.payment_status !== 'dibayar') return 1;
        if (j.status === 'berlangsung') return 2;
        if (j.status === 'terjadwal') return 3;
        return 4;
      };
      return rank(a) - rank(b);
    });

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Website Maintenance</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              {isProgrammer
                ? 'Pekerjaan teknis website desa & checklist 10 tahap sebelum dilaporkan ke Admin'
                : 'Penerimaan laporan pekerjaan Programmer & Teknisi, inspeksi hasil, verifikasi, dan pembayaran ke Akunting'}
            </p>
          </div>
          {(isAdmin || isProgrammer) && (
            <button
              type="button"
              onClick={() => setShowAddMaint((v) => !v)}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              {showAddMaint ? 'Tutup Form' : '+ Tambah Penugasan'}
            </button>
          )}
        </div>

        {/* Active Website Sync Alerts for Programmer & Admin */}
        {(isProgrammer || (isAdmin && adminMaintTab === 'website')) &&
          websiteSyncAlerts.some((a) => !a.resolved) && (() => {
            const activeAlerts = websiteSyncAlerts.filter((a) => !a.resolved);
            const displayedAlerts = showAllWebAlerts ? activeAlerts : activeAlerts.slice(0, 4);
            return (
              <section className="bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-amber-200 dark:border-amber-800/80 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-amber-950 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                    <span>
                      Peringatan Website Desa Pending / Tidak Sinkron ({activeAlerts.length})
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    {activeAlerts.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setShowAllWebAlerts((v) => !v)}
                        className="font-medium text-amber-900 dark:text-amber-200 hover:underline whitespace-nowrap"
                      >
                        {showAllWebAlerts
                          ? 'Ringkas'
                          : `Tampilkan semua (${activeAlerts.length})`}
                      </button>
                    )}
                    {onNavigate && (
                      <button
                        type="button"
                        onClick={() => onNavigate('tracking-desa')}
                        className="font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                      >
                        Buka Tracking Desa
                      </button>
                    )}
                  </div>
                </div>
                <div className="divide-y divide-amber-200/70 dark:divide-amber-900/50 bg-white/80 dark:bg-slate-900/70">
                  {displayedAlerts.map((alert) => {
                    const safeUrl = getSafeExternalUrl(alert.domain);
                    return (
                      <div
                        key={alert.id}
                        className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{alert.nama_desa}</span>
                            <span className="text-slate-500 dark:text-slate-400">Kec. {alert.kecamatan}</span>
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                              >
                                {alert.domain}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          <p className="text-xs text-amber-900 dark:text-amber-200 mt-0.5">
                            {alert.alasan}{' '}
                            <span className="text-slate-400 dark:text-slate-500 tabular-nums">· {alert.created_at}</span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openMaintenanceForDesa(alert.desa_id, alert.alasan)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-700 text-white hover:bg-amber-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          Tindaklanjuti
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })()}

        {/* Admin Summary Strip */}
        {isAdmin && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Laporan Website Siap Dicek</div>
              <div className="text-2xl font-bold text-blue-700 dark:text-blue-400 mt-1 font-mono-tabular">
                {pendingWebVerifyCount}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Menunggu verifikasi Admin</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Laporan Kunjungan Teknisi</div>
              <div className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1 font-mono-tabular">
                {pendingJadwalVerifyCount}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Kunjungan selesai siap diverifikasi</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Menunggu Pembayaran</div>
              <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1 font-mono-tabular">
                {unpaidVerifiedCount}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Tugas terverifikasi belum dibayar</div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Jasa Dibayarkan</div>
              <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 font-mono-tabular">
                {formatRupiah(totalPaidOut)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {pembayaranTugasList.length} transaksi tercatat ke Akunting
              </div>
            </div>
          </div>
        )}

        {/* Admin Role Tabs */}
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
            <button
              type="button"
              onClick={() => setAdminMaintTab('website')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                adminMaintTab === 'website'
                  ? 'bg-slate-900 dark:bg-blue-600 border-slate-900 dark:border-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Laporan Website (Programmer)
              {pendingWebVerifyCount > 0 && (
                <span className="font-mono-tabular text-[11px] opacity-90">
                  ({pendingWebVerifyCount})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setAdminMaintTab('teknisi')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                adminMaintTab === 'teknisi'
                  ? 'bg-slate-900 dark:bg-blue-600 border-slate-900 dark:border-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              Laporan Kunjungan Lapangan (Teknisi)
              {pendingJadwalVerifyCount > 0 && (
                <span className="font-mono-tabular text-[11px] opacity-90">
                  ({pendingJadwalVerifyCount})
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setAdminMaintTab('riwayat')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                adminMaintTab === 'riwayat'
                  ? 'bg-slate-900 dark:bg-blue-600 border-slate-900 dark:border-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Banknote className="w-3.5 h-3.5" />
              Riwayat Pembayaran ({pembayaranTugasList.length})
            </button>
          </div>
        )}

        {maintNotice && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-sm text-emerald-800 dark:text-emerald-200">
            <span className="inline-flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              {maintNotice}
            </span>
            <button
              type="button"
              onClick={() => setMaintNotice(null)}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {maintError && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-sm text-rose-700 dark:text-rose-300">
            <span className="inline-flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {maintError}
            </span>
            <button
              type="button"
              onClick={() => setMaintError(null)}
              className="text-xs font-semibold hover:underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Shared Admin Payment Panel */}
        {isAdmin && payingTarget && (
          <form
            onSubmit={handleConfirmPayment}
            className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Proses Pembayaran {payingTarget.sumber === 'website_maintenance' ? 'Programmer' : 'Teknisi'} ·{' '}
                  {payingTarget.penerima}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {payingTarget.desaName} — {payingTarget.judul} · Otomatis tercatat sebagai pengeluaran kas ke Akunting
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingTarget(null)}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 self-start"
              >
                Batal
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Nominal Jasa / Pembayaran (Rp)
                </label>
                <input
                  type="number"
                  min={1000}
                  required
                  value={payNominal}
                  onChange={(e) => setPayNominal(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Rekening Sumber Dana</label>
                <select
                  value={payBankId}
                  onChange={(e) => setPayBankId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => {
                    const saldo = bankBalances.find((bb) => bb.id === b.id)?.saldo_akhir ?? b.saldo_awal;
                    return (
                      <option key={b.id} value={b.id}>
                        {b.nama_bank} ({b.jenis}) · Saldo {formatRupiah(saldo)}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Tanggal Pembayaran</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Keterangan Pengeluaran</label>
                <input
                  type="text"
                  required
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="rounded-lg border border-rose-200/80 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/30 px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-rose-800 dark:text-rose-300 font-medium">
                Kas Admin/Akunting: <strong className="font-mono-tabular">Keluar -{formatRupiah(Math.abs(payNominal))}</strong> (mengurangi saldo rekening)
              </span>
              <span className="text-emerald-800 dark:text-emerald-300 font-medium">
                {payingTarget.sumber === 'website_maintenance' ? 'Programmer' : 'Teknisi'} ({payingTarget.penerima}):{' '}
                <strong className="font-mono-tabular">Masuk +{formatRupiah(Math.abs(payNominal))}</strong>
              </span>
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={recordClientIncome}
                  onChange={(e) => setRecordClientIncome(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                Sekaligus catat pemasukan dari desa/klien terkait tugas ini ke mutasi Akunting (opsional)
              </label>

              {recordClientIncome && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Nominal Pemasukan (Rp)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      required={recordClientIncome}
                      value={incomeNominal}
                      onChange={(e) => setIncomeNominal(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Rekening Penerima
                    </label>
                    <select
                      value={incomeBankId}
                      onChange={(e) => setIncomeBankId(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {(activeBanks.length > 0 ? activeBanks : bankList).map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.nama_bank} ({b.jenis})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Keterangan Pemasukan
                    </label>
                    <input
                      type="text"
                      value={incomeNote}
                      onChange={(e) => setIncomeNote(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <Banknote className="w-4 h-4" />
                Bayar &amp; Catat ke Mutasi Akunting
              </button>
            </div>
          </form>
        )}

        {/* Add Maintenance Form */}
        {showAddMaint && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addMaintenance({
                ...newMaint,
                website_url: newMaint.website_url.trim(),
                programmer: newMaint.programmer.trim(),
                penanggung_jawab: newMaint.penanggung_jawab.trim(),
                keterangan: newMaint.keterangan.trim() || 'Penugasan website SID desa',
              });
              setShowAddMaint(false);
              setNewMaint({
                ...newMaint,
                keterangan: '',
              });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Penugasan Website / Maintenance</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Desa Tujuan</label>
                <select
                  value={newMaint.desa_id}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    const desa = desaList.find((d) => d.id === id);
                    setNewMaint({
                      ...newMaint,
                      desa_id: id,
                      website_url: desa?.domain ? `https://${desa.domain}` : newMaint.website_url,
                    });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  {desaList.map((d) => (
                    <option key={d.id} value={d.id}>{d.nama_desa}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">URL Website</label>
                <input
                  type="text"
                  required
                  placeholder="https://desa.desa.id"
                  value={newMaint.website_url}
                  onChange={(e) => setNewMaint({ ...newMaint, website_url: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Jenis Penugasan</label>
                <select
                  value={newMaint.assignment_type}
                  onChange={(e) =>
                    setNewMaint({
                      ...newMaint,
                      assignment_type: e.target.value as typeof newMaint.assignment_type,
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                >
                  <option value="instalasi_sid">Instalasi SID Baru</option>
                  <option value="maintenance">Maintenance Rutin</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Programmer</label>
                <input
                  type="text"
                  required
                  list="simad-programmer-options"
                  value={newMaint.programmer}
                  onChange={(e) => setNewMaint({ ...newMaint, programmer: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
                <datalist id="simad-programmer-options">
                  {programmerStaff.map((u) => (
                    <option key={u.uid} value={u.namaLengkap}>
                      PROGRAMMER · @{u.username}
                    </option>
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Penanggung Jawab</label>
                <input
                  type="text"
                  required
                  list="simad-staff-options"
                  value={newMaint.penanggung_jawab}
                  onChange={(e) => setNewMaint({ ...newMaint, penanggung_jawab: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
                <datalist id="simad-staff-options">
                  {internalStaff.map((u) => (
                    <option key={u.uid} value={u.namaLengkap}>
                      {u.role.toUpperCase()} · @{u.username}
                    </option>
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Target Deadline</label>
                <input
                  type="date"
                  required
                  value={newMaint.deadline}
                  onChange={(e) => setNewMaint({ ...newMaint, deadline: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Keterangan Tugas</label>
                <input
                  type="text"
                  placeholder="Contoh: Setup OpenSID terbaru dan migrasi berita lama"
                  value={newMaint.keterangan}
                  onChange={(e) => setNewMaint({ ...newMaint, keterangan: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700"
              >
                Simpan Penugasan
              </button>
            </div>
          </form>
        )}

        {/* TAB 1 (or Programmer default view): Website Tasks & 10-Stage Checklist */}
        {(!isAdmin || adminMaintTab === 'website') && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'semua', label: 'Semua Status' },
                    { id: 'maintenance', label: 'Dalam Proses' },
                    { id: 'pending_verification', label: 'Dilaporkan / Siap Verifikasi' },
                    { id: 'selesai', label: 'Terverifikasi' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMaintFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      maintFilter === tab.id
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              {currentProfile && (
                <button
                  type="button"
                  onClick={() => setOnlyMyTasks((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    onlyMyTasks
                      ? 'bg-slate-900 dark:bg-blue-600 border-slate-900 dark:border-blue-600 text-white'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {onlyMyTasks ? 'Menampilkan Tugas Saya' : 'Filter Tugas Saya'}
                </button>
              )}
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="table-wrap">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4 whitespace-nowrap">Nama Desa</th>
                      <th className="py-3 px-4 whitespace-nowrap">Website</th>
                      <th className="py-3 px-4 whitespace-nowrap">Programmer</th>
                      <th className="py-3 px-4 whitespace-nowrap">Jenis</th>
                      <th className="py-3 px-4 whitespace-nowrap">Deadline</th>
                      <th className="py-3 px-4 whitespace-nowrap">Progress</th>
                      <th className="py-3 px-4 whitespace-nowrap">Status &amp; Pembayaran</th>
                      <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {filteredMaint.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                          Tidak ada penugasan maintenance pada status ini.
                        </td>
                      </tr>
                    ) : (
                      filteredMaint.map((m) => {
                        const vals = Object.values(m.checklist);
                        const done = vals.filter(Boolean).length;
                        const pct = Math.round((done / vals.length) * 100);
                        const isMine = matchesCurrentStaff(m.programmer);
                        return (
                          <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {getDesaName(m.desa_id)}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs text-blue-700 dark:text-blue-400 whitespace-nowrap">
                              {m.website_url}
                            </td>
                            <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              <span>{m.programmer}</span>
                              {isProgrammer && isMine && (
                                <span className="ml-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                                  (Tugas Saya)
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {m.assignment_type === 'instalasi_sid' ? 'Instalasi SID' : 'Maintenance Rutin'}
                            </td>
                            <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {m.deadline}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <div className="w-20 h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                  <div className="h-full bg-blue-600" style={{ width: `${pct}%` }} />
                                </div>
                                <span className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                                  {done}/10
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                              <div
                                className={
                                  m.status === 'selesai'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : m.status === 'pending_verification'
                                      ? 'text-blue-700 dark:text-blue-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                }
                              >
                                {m.status === 'selesai'
                                  ? 'Terverifikasi Admin'
                                  : m.status === 'pending_verification'
                                    ? 'Siap Verifikasi Admin'
                                    : 'Dalam Proses'}
                              </div>
                              {m.status === 'selesai' && (
                                <div
                                  className={`text-[11px] mt-0.5 font-mono-tabular ${
                                    m.payment_status === 'dibayar'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {m.payment_status === 'dibayar'
                                    ? `Dibayar · ${formatRupiah(m.payment_amount ?? 0)}`
                                    : 'Belum Dibayar'}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedMaintId(m.id);
                                  setMaintError(null);
                                }}
                                className={`px-3 py-1.5 text-xs font-medium rounded-lg ${
                                  selectedMaintId === m.id
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-800 dark:hover:bg-slate-700'
                                }`}
                              >
                                {isAdmin ? 'Periksa Laporan' : 'Buka Checklist'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {activeMaint && (() => {
              const vals = Object.values(activeMaint.checklist);
              const doneCount = vals.filter(Boolean).length;
              const allChecked = doneCount === vals.length;
              const isOwnProgrammerTask = isProgrammer && matchesCurrentStaff(activeMaint.programmer);
              // Only the assigned programmer (when status !== 'selesai') can toggle checklist items.
              // Admin CANNOT check/toggle programmer tasks!
              const canToggleChecklist = isOwnProgrammerTask && activeMaint.status !== 'selesai';

              return (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        Checklist 10 Tahap Website · {getDesaName(activeMaint.desa_id)}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {activeMaint.keterangan} · Programmer:{' '}
                        <strong className="text-slate-700 dark:text-slate-200">{activeMaint.programmer}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-mono-tabular font-semibold text-slate-700 dark:text-slate-300">
                      <span>Progres: {doneCount}/10 tahap</span>
                    </div>
                  </div>

                  {/* Role-specific guidance banner */}
                  {isAdmin ? (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-4 py-2.5 flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                      <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>
                        <strong className="text-slate-900 dark:text-slate-100">Mode Inspeksi Admin:</strong> Checklist 10 tahap bersifat baca-saja dan hanya
                        diisi oleh Programmer. Admin bertugas memeriksa laporan selesai, memverifikasi, serta
                        memproses pembayaran.
                      </span>
                    </div>
                  ) : isProgrammer && !isOwnProgrammerTask ? (
                    <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 flex items-center gap-2.5 text-xs text-amber-800 dark:text-amber-200">
                      <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>
                        Penugasan ini ditangani oleh <strong>{activeMaint.programmer}</strong>. Anda hanya
                        dapat menceklis dan melaporkan tugas website milik Anda sendiri.
                      </span>
                    </div>
                  ) : null}

                  {/* 10-Stage Checklist Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {CHECKLIST_LABELS.map((item) => {
                      const checked = activeMaint.checklist[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          disabled={!canToggleChecklist}
                          onClick={() => toggleMaintenanceCheck(activeMaint.id, item.key)}
                          className={`p-3 rounded-lg border text-left flex items-start gap-2.5 transition-colors ${
                            checked
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                              : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          } ${
                            canToggleChecklist
                              ? 'hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer'
                              : 'opacity-85 cursor-not-allowed'
                          }`}
                        >
                          {checked ? (
                            <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                          )}
                          <span className="text-xs font-medium leading-snug">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Report & Verification Workflow Footer */}
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    {activeMaint.reported_at && (
                      <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 px-4 py-3 text-xs text-blue-900 dark:text-blue-200 space-y-1">
                        <div className="font-semibold">
                          Laporan Programmer · {activeMaint.reported_by || activeMaint.programmer} ({activeMaint.reported_at})
                        </div>
                        <div className="text-blue-800 dark:text-blue-300">
                          {activeMaint.laporan_catatan || 'Seluruh 10 tahap checklist selesai dikerjakan.'}
                        </div>
                      </div>
                    )}

                    {/* Programmer Action: Submit Report when 10/10 done */}
                    {isProgrammer && activeMaint.status === 'maintenance' && isOwnProgrammerTask && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Catatan Laporan Pekerjaan untuk Admin
                          </label>
                          <input
                            type="text"
                            value={progReportNote}
                            onChange={(e) => setProgReportNote(e.target.value)}
                            placeholder="Contoh: Seluruh 10 tahap SID & SSL aktif, siap diperiksa Admin."
                            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={!allChecked}
                          onClick={() => {
                            const res = submitMaintenanceReport(
                              activeMaint.id,
                              currentProfile?.namaLengkap ?? activeMaint.programmer,
                              progReportNote
                            );
                            if (!res.ok) {
                              setMaintError(res.error || 'Gagal mengirim laporan.');
                              return;
                            }
                            setProgReportNote('');
                            setMaintNotice(
                              `Laporan penyelesaian website ${getDesaName(activeMaint.desa_id)} berhasil dikirim ke Admin.`
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 whitespace-nowrap"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {allChecked
                            ? 'Tandai Siap & Laporkan ke Admin'
                            : `Lengkapi ${doneCount}/10 Checklist`}
                        </button>
                      </div>
                    )}

                    {isProgrammer && activeMaint.status === 'pending_verification' && (
                      <div className="text-xs font-medium text-blue-700 dark:text-blue-400">
                        Status: Sudah dilaporkan ke Admin — menunggu pengecekan &amp; verifikasi Admin.
                      </div>
                    )}

                    {/* Admin Action: Inspect & Verify Report (cannot check checklist) */}
                    {isAdmin && activeMaint.status !== 'selesai' && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Catatan Pengecekan / Verifikasi Admin (Opsional)
                          </label>
                          <input
                            type="text"
                            value={adminVerifyNote}
                            onChange={(e) => setAdminVerifyNote(e.target.value)}
                            placeholder={
                              activeMaint.status === 'pending_verification'
                                ? 'Contoh: Website sudah dicek, domain aktif & siap bayar jasa programmer'
                                : 'Menunggu Programmer menyelesaikan & melaporkan 10/10 checklist'
                            }
                            disabled={activeMaint.status !== 'pending_verification'}
                            className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 disabled:bg-slate-100 dark:disabled:bg-slate-800/40"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={activeMaint.status !== 'pending_verification'}
                          onClick={() => {
                            verifyMaintenance(
                              activeMaint.id,
                              currentProfile?.namaLengkap ?? 'Administrator',
                              adminVerifyNote
                            );
                            setAdminVerifyNote('');
                            setMaintNotice(
                              `Laporan website ${getDesaName(
                                activeMaint.desa_id
                              )} telah diverifikasi. Anda dapat memproses pembayaran ke ${activeMaint.programmer}.`
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Verifikasi Laporan Selesai
                        </button>
                      </div>
                    )}

                    {/* Verified & Payment Status Bar */}
                    {activeMaint.status === 'selesai' && (
                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                          <div className="font-semibold">
                            Terverifikasi oleh {activeMaint.verified_by || 'Administrator'} (
                            {activeMaint.verified_at || '-'})
                          </div>
                          {activeMaint.catatan_verifikasi && (
                            <div className="text-emerald-800 dark:text-emerald-300">{activeMaint.catatan_verifikasi}</div>
                          )}
                          {activeMaint.payment_status === 'dibayar' ? (
                            <div className="font-mono-tabular font-semibold text-emerald-800 dark:text-emerald-300 pt-0.5">
                              Pembayaran Lunas: {formatRupiah(activeMaint.payment_amount ?? 0)} · Ref:{' '}
                              {activeMaint.payment_ref} · Bank: {getBankName(activeMaint.payment_bank_id)} (
                              {activeMaint.payment_date})
                            </div>
                          ) : (
                            <div className="font-medium text-amber-800 dark:text-amber-300 pt-0.5">
                              Status Pembayaran: Belum dibayar — siap diproses oleh Admin / Akunting
                            </div>
                          )}
                        </div>

                        {isAdmin && activeMaint.payment_status !== 'dibayar' && (
                          <button
                            type="button"
                            onClick={() =>
                              openPaymentPanel({
                                sumber: 'website_maintenance',
                                id: activeMaint.id,
                                penerima: activeMaint.programmer,
                                desaName: getDesaName(activeMaint.desa_id),
                                judul: activeMaint.website_url,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 whitespace-nowrap shrink-0"
                          >
                            <Banknote className="w-4 h-4" />
                            Proses Pembayaran Programmer
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </>
        )}

        {/* TAB 2 (Admin only): Technician Field Visit Reports synced from Jadwal Kunjungan */}
        {isAdmin && adminMaintTab === 'teknisi' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
              Data pada tab ini terhubung langsung dari modul{' '}
              <strong className="text-slate-900 dark:text-slate-100">Jadwal Kunjungan Teknisi</strong>. Ketika teknisi
              menandai kunjungan selesai, Admin dapat memeriksa hasil laporan, memverifikasi, dan
              memproses pembayaran yang otomatis masuk ke catatan Akunting.
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="table-wrap">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                      <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                      <th className="py-3 px-4 whitespace-nowrap">Teknisi</th>
                      <th className="py-3 px-4">Keperluan &amp; Laporan Lapangan</th>
                      <th className="py-3 px-4 whitespace-nowrap">Status</th>
                      <th className="py-3 px-4 whitespace-nowrap">Pembayaran</th>
                      <th className="py-3 px-4 whitespace-nowrap text-right">Tindak Lanjut Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {sortedJadwalReports.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                          Belum ada laporan atau jadwal kunjungan teknisi.
                        </td>
                      </tr>
                    ) : (
                      sortedJadwalReports.map((j) => {
                        const isDone = j.status === 'selesai';
                        const isVerified = j.verification_status === 'terverifikasi';
                        const isPaid = j.payment_status === 'dibayar';
                        return (
                          <React.Fragment key={j.id}>
                            <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                              <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {j.tanggal}
                                <div className="text-slate-500 dark:text-slate-400">{j.waktu}</div>
                              </td>
                              <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {getDesaName(j.desa_id)}
                              </td>
                              <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {j.penanggung_jawab}
                              </td>
                              <td className="py-3 px-4 text-slate-700 dark:text-slate-300 min-w-[240px]">
                                <div className="font-medium text-slate-900 dark:text-slate-100">{j.jenis_keperluan}</div>
                                {j.laporan_selesai ? (
                                  <div className="text-xs text-emerald-800 dark:text-emerald-400 mt-1">
                                    Laporan Teknisi ({j.completed_at || j.tanggal}): {j.laporan_selesai}
                                  </div>
                                ) : j.catatan ? (
                                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{j.catatan}</div>
                                ) : null}
                                {j.catatan_verifikasi && (
                                  <div className="text-[11px] text-blue-700 dark:text-blue-400 mt-0.5">
                                    Verifikasi Admin: {j.catatan_verifikasi}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                                {!isDone ? (
                                  <span
                                    className={
                                      j.status === 'berlangsung' ? 'text-amber-700 dark:text-amber-400' : 'text-blue-700 dark:text-blue-400'
                                    }
                                  >
                                    {j.status === 'berlangsung' ? 'Sedang Berlangsung' : 'Terjadwal'}
                                  </span>
                                ) : isVerified ? (
                                  <span className="text-emerald-700 dark:text-emerald-400">Terverifikasi Admin</span>
                                ) : (
                                  <span className="text-amber-700 dark:text-amber-400">Selesai · Perlu Verifikasi</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-xs font-mono-tabular whitespace-nowrap">
                                {isPaid ? (
                                  <div className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                    Dibayar · {formatRupiah(j.payment_amount ?? 0)}
                                    <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                      {j.payment_ref} · {j.payment_date}
                                    </div>
                                  </div>
                                ) : isVerified ? (
                                  <span className="text-amber-700 dark:text-amber-400 font-medium">Siap Dibayar</span>
                                ) : (
                                  <span className="text-slate-400 dark:text-slate-500">Menunggu Verifikasi</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                                {!isDone && (
                                  <span className="text-xs text-slate-400 dark:text-slate-500">Menunggu Teknisi</span>
                                )}
                                {isDone && !isVerified && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setVerifyingJadwalId(
                                        verifyingJadwalId === j.id ? null : j.id
                                      );
                                      setJadwalVerifyNote('');
                                    }}
                                    className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                                  >
                                    Verifikasi Laporan
                                  </button>
                                )}
                                {isDone && isVerified && !isPaid && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openPaymentPanel({
                                        sumber: 'jadwal_kunjungan',
                                        id: j.id,
                                        penerima: j.penanggung_jawab,
                                        desaName: getDesaName(j.desa_id),
                                        judul: j.jenis_keperluan,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                                  >
                                    <Banknote className="w-3.5 h-3.5" />
                                    Bayar Teknisi
                                  </button>
                                )}
                                {isPaid && (
                                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                    Tersinkron Akunting
                                  </span>
                                )}
                              </td>
                            </tr>
                            {verifyingJadwalId === j.id && (
                              <tr className="bg-emerald-50/40 dark:bg-emerald-950/25">
                                <td colSpan={7} className="px-4 py-3">
                                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                    <input
                                      type="text"
                                      value={jadwalVerifyNote}
                                      onChange={(e) => setJadwalVerifyNote(e.target.value)}
                                      placeholder="Catatan verifikasi Admin (opsional, misal: Berita acara & foto kunjungan valid)"
                                      className="flex-1 px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        verifyJadwal(
                                          j.id,
                                          currentProfile?.namaLengkap ?? 'Administrator',
                                          jadwalVerifyNote
                                        );
                                        setVerifyingJadwalId(null);
                                        setMaintNotice(
                                          `Laporan kunjungan ${j.penanggung_jawab} di ${getDesaName(
                                            j.desa_id
                                          )} berhasil diverifikasi.`
                                        );
                                      }}
                                      className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 whitespace-nowrap"
                                    >
                                      Konfirmasi Verifikasi
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3 (Admin only): Payment History synced with Accounting */}
        {isAdmin && adminMaintTab === 'riwayat' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Riwayat Pembayaran Teknisi &amp; Programmer
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Seluruh pembayaran yang diproses Admin otomatis terhubung ke menu Saldo Bank &amp; Mutasi
                  Kas milik Akunting.
                </p>
              </div>
            </div>
            <div className="table-wrap">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4 whitespace-nowrap">Referensi</th>
                    <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                    <th className="py-3 px-4 whitespace-nowrap">Penerima &amp; Role</th>
                    <th className="py-3 px-4">Desa &amp; Tugas</th>
                    <th className="py-3 px-4 whitespace-nowrap">Bank Sumber</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">Pengeluaran Jasa</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">Pemasukan Terkait</th>
                    <th className="py-3 px-4 whitespace-nowrap">Diproses Oleh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {pembayaranTugasList.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                        Belum ada pembayaran tugas teknisi atau programmer yang tercatat.
                      </td>
                    </tr>
                  ) : (
                    pembayaranTugasList.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {p.referensi}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {p.tanggal}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{p.penerima_nama}</div>
                          <div className="text-[11px] uppercase font-semibold text-blue-700 dark:text-blue-400">
                            {p.penerima_role}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{getDesaName(p.desa_id)}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">{p.judul_tugas}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {getBankName(p.bank_id)}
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
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{p.dibayar_oleh}</div>
                          <div className="text-[11px] uppercase font-semibold text-blue-700 dark:text-blue-400">
                            {p.dibayar_oleh_role === 'akunting' ? 'Akunting' : 'Admin'}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ════════════════════════════════════════════════════════════════════════════
  // MODE 2: JADWAL KUNJUNGAN TEKNISI (Teknisi & Admin Monitoring)
  // ════════════════════════════════════════════════════════════════════════════
  if (isProgrammer) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-amber-600 dark:text-amber-400 mx-auto" />
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Akses Khusus Teknisi &amp; Admin</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto">
          Role Programmer berfokus pada pekerjaan website dan checklist 10 tahap di menu{' '}
          <strong className="text-slate-900 dark:text-slate-100">Website Maintenance</strong>.
        </p>
      </div>
    );
  }

  const displayedJadwal = jadwalList.filter((j) => {
    if (onlyMyTasks && !matchesCurrentStaff(j.penanggung_jawab)) return false;
    if (jadwalFilterStatus !== 'semua' && j.status !== jadwalFilterStatus) return false;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Jadwal Kunjungan Teknisi</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Penjadwalan kunjungan lapangan, instalasi jaringan, dan pelatihan operator desa
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {currentProfile && isTeknisi && (
            <button
              type="button"
              onClick={() => setOnlyMyTasks((v) => !v)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                onlyMyTasks
                  ? 'bg-slate-900 dark:bg-blue-600 border-slate-900 dark:border-blue-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {onlyMyTasks ? 'Menampilkan Tugas Saya' : 'Filter Tugas Saya'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddJadwal((v) => !v)}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            {showAddJadwal ? 'Tutup Form' : '+ Tambah Jadwal'}
          </button>
        </div>
      </div>

      {isAdmin && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 px-4 py-3 text-xs text-blue-900 dark:text-blue-200">
          <strong>Terhubung dengan Pemantauan Admin:</strong> Seluruh jadwal kunjungan &amp; hasil
          lapangan yang diselesaikan Teknisi langsung muncul di sini dan di tab{' '}
          <strong>Laporan Kunjungan Lapangan (Website Maintenance)</strong> untuk diverifikasi serta
          dibayar.
        </div>
      )}

      {maintNotice && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-sm text-emerald-800 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {maintNotice}
          </span>
          <button
            type="button"
            onClick={() => setMaintNotice(null)}
            className="text-xs font-semibold hover:underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'semua', label: 'Semua Jadwal' },
            { id: 'terjadwal', label: 'Terjadwal' },
            { id: 'berlangsung', label: 'Berlangsung' },
            { id: 'selesai', label: 'Selesai' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setJadwalFilterStatus(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              jadwalFilterStatus === tab.id
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {showAddJadwal && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addJadwal({ ...newJadwal, status: 'terjadwal' });
            setShowAddJadwal(false);
            setNewJadwal({ ...newJadwal, jenis_keperluan: '', catatan: '' });
            setMaintNotice('Jadwal kunjungan baru berhasil ditambahkan dan tersinkron ke Admin.');
          }}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Jadwal Kunjungan</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Desa Tujuan</label>
              <select
                value={newJadwal.desa_id}
                onChange={(e) => setNewJadwal({ ...newJadwal, desa_id: Number(e.target.value) })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {desaList.map((d) => (
                  <option key={d.id} value={d.id}>{d.nama_desa}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Tanggal Kunjungan</label>
              <input
                type="date"
                required
                value={newJadwal.tanggal}
                onChange={(e) => setNewJadwal({ ...newJadwal, tanggal: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Waktu</label>
              <input
                type="text"
                required
                placeholder="09:00 WIB"
                value={newJadwal.waktu}
                onChange={(e) => setNewJadwal({ ...newJadwal, waktu: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Keperluan Kunjungan</label>
              <input
                type="text"
                required
                placeholder="Instalasi / Pelatihan / Servis"
                value={newJadwal.jenis_keperluan}
                onChange={(e) => setNewJadwal({ ...newJadwal, jenis_keperluan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Teknisi Penanggung Jawab</label>
              <input
                type="text"
                required
                list="simad-jadwal-staff-options"
                placeholder="Nama teknisi / PIC"
                value={newJadwal.penanggung_jawab}
                onChange={(e) => setNewJadwal({ ...newJadwal, penanggung_jawab: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
              <datalist id="simad-jadwal-staff-options">
                {teknisiStaff.map((u) => (
                  <option key={u.uid} value={u.namaLengkap}>
                    TEKNISI · @{u.username}
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Prioritas / Urgency</label>
              <select
                value={newJadwal.urgency}
                onChange={(e) =>
                  setNewJadwal({
                    ...newJadwal,
                    urgency: e.target.value as 'tinggi' | 'sedang' | 'rendah',
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="tinggi">Tinggi</option>
                <option value="sedang">Sedang</option>
                <option value="rendah">Rendah</option>
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Catatan Lapangan (Opsional)</label>
              <input
                type="text"
                placeholder="Perlengkapan yang harus dibawa atau info kontak di desa"
                value={newJadwal.catatan}
                onChange={(e) => setNewJadwal({ ...newJadwal, catatan: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700"
            >
              Simpan Jadwal
            </button>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="table-wrap">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Tanggal Kunjungan</th>
                <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                <th className="py-3 px-4 whitespace-nowrap">Jenis &amp; Keperluan</th>
                <th className="py-3 px-4 whitespace-nowrap">Penanggung Jawab</th>
                <th className="py-3 px-4 whitespace-nowrap">Urgency</th>
                <th className="py-3 px-4 whitespace-nowrap">Status &amp; Verifikasi</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {displayedJadwal.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                    Tidak ada jadwal kunjungan yang cocok dengan filter ini.
                  </td>
                </tr>
              ) : (
                displayedJadwal.map((j) => {
                  const isOwnVisit = matchesCurrentStaff(j.penanggung_jawab);
                  const canFieldAct = isTeknisi ? isOwnVisit : false;
                  return (
                    <React.Fragment key={j.id}>
                      <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                        <td className="py-3 px-4 font-mono-tabular text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {j.tanggal} · {j.waktu}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {getDesaName(j.desa_id)}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          <div>{j.jenis_keperluan}</div>
                          {j.catatan && <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{j.catatan}</div>}
                          {j.laporan_selesai && (
                            <div className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                              Laporan: {j.laporan_selesai}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          <span>{j.penanggung_jawab}</span>
                          {isTeknisi && isOwnVisit && (
                            <span className="ml-1.5 text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                              (Saya)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium capitalize whitespace-nowrap">
                          <span
                            className={
                              j.urgency === 'tinggi'
                                ? 'text-rose-700 dark:text-rose-400'
                                : j.urgency === 'sedang'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-600 dark:text-slate-400'
                            }
                          >
                            {j.urgency}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                          <span
                            className={
                              j.status === 'selesai'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : j.status === 'berlangsung'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-blue-700 dark:text-blue-400'
                            }
                          >
                            {j.status === 'berlangsung'
                              ? 'Berlangsung'
                              : j.status === 'selesai'
                                ? 'Selesai'
                                : 'Terjadwal'}
                          </span>
                          {j.status === 'selesai' && (
                            <div className="text-[11px] mt-0.5 text-slate-500 dark:text-slate-400">
                              {j.verification_status === 'terverifikasi'
                                ? j.payment_status === 'dibayar'
                                  ? `Terverifikasi · Dibayar ${formatRupiah(j.payment_amount ?? 0)}`
                                  : 'Terverifikasi Admin · Belum Dibayar'
                                : 'Menunggu Verifikasi Admin'}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          {isTeknisi ? (
                            canFieldAct ? (
                              <>
                                {j.status === 'terjadwal' && (
                                  <button
                                    type="button"
                                    onClick={() => updateJadwalStatus(j.id, 'berlangsung')}
                                    className="px-2.5 py-1 text-xs font-medium bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 rounded-md hover:bg-blue-100 dark:hover:bg-blue-900/60"
                                  >
                                    Mulai
                                  </button>
                                )}
                                {j.status !== 'selesai' ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCompletingJadwalId(
                                        completingJadwalId === j.id ? null : j.id
                                      );
                                      setJadwalFinishNote(j.catatan || '');
                                    }}
                                    className="px-3 py-1 text-xs font-medium bg-emerald-600 text-white rounded-md hover:bg-emerald-700"
                                  >
                                    Tandai Selesai
                                  </button>
                                ) : (
                                  <span className="text-xs text-slate-500 dark:text-slate-400">
                                    {j.verification_status === 'terverifikasi'
                                      ? 'Sudah Diverifikasi Admin'
                                      : 'Dilaporkan ke Admin'}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-xs text-slate-400 dark:text-slate-500">
                                Tugas {j.penanggung_jawab}
                              </span>
                            )
                          ) : (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {j.status === 'selesai'
                                ? j.verification_status === 'terverifikasi'
                                  ? j.payment_status === 'dibayar'
                                    ? 'Selesai & Dibayar'
                                    : 'Siap Bayar di Website Maintenance'
                                  : 'Siap Verifikasi di Website Maintenance'
                                : 'Pantauan Aktif'}
                            </span>
                          )}
                        </td>
                      </tr>
                      {completingJadwalId === j.id && (
                        <tr className="bg-emerald-50/50 dark:bg-emerald-950/30">
                          <td colSpan={7} className="px-4 py-3">
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <input
                                type="text"
                                value={jadwalFinishNote}
                                onChange={(e) => setJadwalFinishNote(e.target.value)}
                                placeholder="Ringkasan hasil pekerjaan lapangan untuk dilaporkan ke Admin..."
                                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  completeJadwal(
                                    j.id,
                                    currentProfile?.namaLengkap ?? j.penanggung_jawab,
                                    jadwalFinishNote
                                  );
                                  setCompletingJadwalId(null);
                                  setMaintNotice(
                                    `Kunjungan di ${getDesaName(
                                      j.desa_id
                                    )} ditandai selesai dan langsung terkirim ke Admin.`
                                  );
                                }}
                                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 whitespace-nowrap"
                              >
                                Konfirmasi &amp; Laporkan Selesai
                              </button>
                              <button
                                type="button"
                                onClick={() => setCompletingJadwalId(null)}
                                className="px-3 py-1.5 text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                              >
                                Batal
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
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
