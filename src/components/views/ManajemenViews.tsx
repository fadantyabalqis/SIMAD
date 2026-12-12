import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { formatRupiah, SimadState, useSimad } from '../../context/SimadContext';
import { usePortalOrders } from '../../context/PortalOrderContext';
import {
  STAFF_MODULE_KEYS,
  MODULE_DEFINITIONS,
  ROLE_DEFAULT_MODULES,
  useAuth,
} from '../../context/AuthContext';
import { PortalOrderRecord } from '../../types/portalOrder';
import {
  ModuleGroupKey,
  PromoBannerItem,
  SimadCloudUser,
  UserAccessStatus,
  UserRole,
} from '../../types/simad';
import { buildPeriodeLabel, exportLaporanExcel } from '../../utils/excelExport';
import { getDesaCode } from '../../utils/invoiceCode';
import { purgeAllBrowserCaches } from '../../utils/cacheManager';
import { compressImageFileToDataUrl } from '../../utils/imageUpload';
import {
  getCurrentMonthYearLabelId,
  getOffsetDateIso,
  getTodayIso,
} from '../../utils/dateHelper';
import {
  evaluatePromoImageQuality,
  getSafePromoImageUrl,
  probeImageDimensions,
  PROMO_BANNER_GUIDE_TEXT,
  PromoBannerBackdrop,
  PromoImageQuality,
} from '../PromoBannerBackdrop';
import { LaporanPrintTemplate } from './LaporanPrintTemplate';
import { PWAInstallButton } from '../PWAInstallButton';
import { DeleteProfileSection } from '../DeleteProfileSection';

interface ManajemenViewsProps {
  mode: 'user' | 'promo-banner' | 'laporan' | 'backup' | 'profile';
}

function formatDateTime(ms: number) {
  if (!ms) return '-';
  return new Date(ms).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ManajemenViews: React.FC<ManajemenViewsProps> = ({ mode }) => {
  const state = useSimad();
  const {
    promoList,
    transaksiList,
    pembelianList,
    piutangList,
    desaList,
    vendorList,
    addPromo,
    updatePromo,
    togglePromoStatus,
    deletePromo,
    resetAllData,
    restoreSnapshot,
  } = state;
  const { portalOrders, restorePortalOrders, resetPortalOrders } = usePortalOrders();

  const {
    currentProfile,
    isAdmin,
    isMainAdmin,
    registeredUsers,
    securityLogs,
    adminCreateUser,
    adminUpdateUserAccess,
    adminResetUserPassword,
    adminResetUserPin,
    adminDeleteUser,
    exportAuthSnapshot,
    restoreAuthSnapshot,
    resetAuthAccounts,
    updateOwnProfile,
    changeOwnPassword,
    setPersonalPin,
    disablePersonalPin,
    lockSession,
    logoutToLogin,
  } = useAuth();

  // Admin user access management state
  const [userSearch, setUserSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'semua' | UserAccessStatus>('semua');
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserForm, setNewUserForm] = useState({
    namaLengkap: '',
    username: '',
    email: '',
    noHp: '',
    password: '',
    role: 'teknisi' as UserRole,
    desaId: 'none',
  });
  const [editingUser, setEditingUser] = useState<SimadCloudUser | null>(null);
  const [draftRole, setDraftRole] = useState<UserRole>('teknisi');
  const [draftStatus, setDraftStatus] = useState<UserAccessStatus>('pending');
  const [draftModules, setDraftModules] = useState<ModuleGroupKey[]>([]);
  const [draftPhone, setDraftPhone] = useState('');
  const [draftDesaId, setDraftDesaId] = useState<string>('none');
  const [draftNewPassword, setDraftNewPassword] = useState('');
  const [accessNotice, setAccessNotice] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);

  // Personal profile & PIN security state
  const [profileName, setProfileName] = useState('');
  const [profileUsername, setProfileUsername] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [pinNew, setPinNew] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  useEffect(() => {
    if (currentProfile) {
      setProfileName(currentProfile.namaLengkap);
      setProfileUsername(currentProfile.username);
      setProfileEmail(currentProfile.email);
      setProfilePhone(currentProfile.noHp);
    }
  }, [currentProfile]);

  const [showAddPromo, setShowAddPromo] = useState(false);
  const [newPromo, setNewPromo] = useState({
    judul: '',
    subjudul: '',
    periode: getCurrentMonthYearLabelId(),
    target_layanan: 'Website Desa',
    diskon_persen: 10,
    gambar_url: '',
  });
  const [editingPromo, setEditingPromo] = useState<PromoBannerItem | null>(null);
  const [promoUploadBusy, setPromoUploadBusy] = useState(false);
  const [promoUploadError, setPromoUploadError] = useState<string | null>(null);
  const [promoNotice, setPromoNotice] = useState<string | null>(null);
  const [promoImageQuality, setPromoImageQuality] = useState<PromoImageQuality | null>(null);
  const [promoImageLoadError, setPromoImageLoadError] = useState(false);

  const activePromoDraftUrl = showAddPromo
    ? newPromo.gambar_url
    : editingPromo
      ? (editingPromo.gambar_url ?? '')
      : '';

  useEffect(() => {
    const trimmed = activePromoDraftUrl.trim();
    if (!trimmed) {
      setPromoImageQuality(null);
      setPromoImageLoadError(false);
      return;
    }
    const safeUrl = getSafePromoImageUrl(trimmed);
    if (!safeUrl) {
      setPromoImageQuality(null);
      setPromoImageLoadError(true);
      return;
    }
    let cancelled = false;
    void probeImageDimensions(safeUrl).then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setPromoImageQuality(null);
        setPromoImageLoadError(true);
      } else {
        setPromoImageLoadError(false);
        setPromoImageQuality(evaluatePromoImageQuality(res.width, res.height));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePromoDraftUrl]);

  const handlePromoImageFile = async (
    file: File | undefined,
    onSuccess: (dataUrl: string) => void
  ) => {
    if (!file) return;
    setPromoUploadBusy(true);
    setPromoUploadError(null);
    setPromoImageLoadError(false);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxDimension: 1600,
        quality: 0.85,
        maxFileSizeMb: 5,
      });
      onSuccess(dataUrl);
    } catch (err) {
      setPromoUploadError(err instanceof Error ? err.message : 'Gagal memproses foto banner.');
    } finally {
      setPromoUploadBusy(false);
    }
  };

  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);

  // Responsive Laporan Terpadu filters
  const [reportDateFrom, setReportDateFrom] = useState('');
  const [reportDateTo, setReportDateTo] = useState('');
  const [reportPayFilter, setReportPayFilter] = useState<'semua' | 'lunas' | 'dp' | 'belum_bayar'>('semua');
  const [reportDesaFilter, setReportDesaFilter] = useState<'semua' | number>('semua');
  const [reportSearch, setReportSearch] = useState('');
  const [reportTab, setReportTab] = useState<'semua' | 'penjualan' | 'pembelian' | 'piutang'>('semua');
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const getDesaName = (id: number) => desaList.find((d) => d.id === id)?.nama_desa ?? '-';

  if (mode === 'user') {
    if (!isAdmin) {
      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-rose-600 dark:text-rose-400 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Akses Terbatas</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Hanya Admin Utama atau akun dengan role Admin yang dapat mengelola hak akses pengguna terdaftar.
          </p>
        </div>
      );
    }

    const filteredUsers = registeredUsers.filter((u) => {
      if (statusFilter !== 'semua' && u.status !== statusFilter) return false;
      const q = userSearch.trim().toLowerCase();
      if (
        q &&
        !u.namaLengkap.toLowerCase().includes(q) &&
        !u.username.toLowerCase().includes(q) &&
        !u.email.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    const pendingCount = registeredUsers.filter((u) => u.status === 'pending').length;
    const activeCount = registeredUsers.filter((u) => u.status === 'aktif').length;
    const pinActiveCount = registeredUsers.filter((u) => u.pinEnabled).length;

    const openEditDrawer = (u: SimadCloudUser) => {
      setEditingUser(u);
      setDraftRole(u.role);
      setDraftStatus(u.status);
      setDraftModules(
        u.allowedModules.length > 0
          ? u.role === 'pembeli'
            ? ['portal_pembeli']
            : u.allowedModules.filter((m) => m !== 'portal_pembeli')
          : ROLE_DEFAULT_MODULES[u.role]
      );
      setDraftPhone(u.noHp);
      setDraftDesaId(u.desaId != null ? String(u.desaId) : 'none');
      setDraftNewPassword('');
      setAccessNotice(null);
      setAccessError(null);
    };

    const toggleModule = (mod: ModuleGroupKey) => {
      setDraftModules((prev) => (prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]));
    };

    const handleSaveAccess = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingUser) return;
      setAccessError(null);
      setAccessNotice(null);
      const trimmedNewPassword = draftNewPassword.trim();
      if (trimmedNewPassword.length > 0 && trimmedNewPassword.length < 4) {
        setAccessError('Password baru minimal 4 karakter.');
        return;
      }
      const boundDesa =
        draftRole === 'pembeli' && draftDesaId !== 'none'
          ? desaList.find((d) => d.id === Number(draftDesaId))
          : undefined;
      const accessRes = await adminUpdateUserAccess(editingUser.uid, {
        role: draftRole,
        status: draftStatus,
        allowedModules: draftModules,
        noHp: draftPhone,
        desaId: draftRole === 'pembeli' ? (boundDesa ? boundDesa.id : null) : null,
        desaName: boundDesa?.nama_desa,
      });
      if (!accessRes.ok) {
        setAccessError(accessRes.error || 'Gagal memperbarui hak akses pengguna.');
        return;
      }
      if (trimmedNewPassword.length >= 4) {
        const pwRes = await adminResetUserPassword(editingUser.uid, trimmedNewPassword);
        if (!pwRes.ok) {
          setAccessError(pwRes.error || 'Hak akses tersimpan, namun reset password gagal.');
          return;
        }
      }
      setAccessNotice(`Hak akses untuk ${editingUser.namaLengkap} berhasil diperbarui.`);
      setEditingUser(null);
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Manajemen User &amp; Hak Akses</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Kelola persetujuan akun terdaftar, role operasional, modul yang diizinkan, serta reset password/PIN
            </p>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-auto">
            {isMainAdmin && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                <ShieldCheck className="w-4 h-4" />
                Admin Utama
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setAccessError(null);
                setShowAddUser((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700"
            >
              <UserPlus className="w-4 h-4" />
              {showAddUser ? 'Tutup Form' : 'Tambah User'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Akun Terdaftar</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">{registeredUsers.length}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Menunggu Persetujuan</div>
            <div className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-nums">{pendingCount}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Pengguna Aktif</div>
            <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">{activeCount}</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">PIN Keamanan Aktif</div>
            <div className="text-2xl font-bold text-blue-700 dark:text-blue-400 mt-1 tabular-nums">{pinActiveCount}</div>
          </div>
        </div>

        {accessNotice && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 flex items-center justify-between text-sm text-emerald-800 dark:text-emerald-200">
            <span className="inline-flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              {accessNotice}
            </span>
            <button type="button" onClick={() => setAccessNotice(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {accessError && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-4 py-3 flex items-center justify-between text-sm text-rose-700 dark:text-rose-300">
            <span>{accessError}</span>
            <button type="button" onClick={() => setAccessError(null)}>
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {showAddUser && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAccessError(null);
              const boundDesa =
                newUserForm.role === 'pembeli' && newUserForm.desaId !== 'none'
                  ? desaList.find((d) => d.id === Number(newUserForm.desaId))
                  : undefined;
              const res = await adminCreateUser({
                namaLengkap: newUserForm.namaLengkap,
                username: newUserForm.username,
                email: newUserForm.email,
                noHp: newUserForm.noHp,
                password: newUserForm.password,
                role: newUserForm.role,
                status: 'aktif',
                allowedModules: ROLE_DEFAULT_MODULES[newUserForm.role],
                ...(boundDesa ? { desaId: boundDesa.id, desaName: boundDesa.nama_desa } : {}),
              });
              if (!res.ok) {
                setAccessError(res.error || 'Gagal menambah user.');
                return;
              }
              setAccessNotice(`Akun @${newUserForm.username} berhasil ditambahkan.`);
              setShowAddUser(false);
              setNewUserForm({ namaLengkap: '', username: '', email: '', noHp: '', password: '', role: 'teknisi', desaId: 'none' });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Tambah Pengguna Baru</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Lengkap</label>
                <input type="text" required placeholder="Nama Lengkap" value={newUserForm.namaLengkap} onChange={(e) => setNewUserForm({ ...newUserForm, namaLengkap: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Username</label>
                <input type="text" required placeholder="username" value={newUserForm.username} onChange={(e) => setNewUserForm({ ...newUserForm, username: e.target.value })} className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Email</label>
                <input type="email" placeholder="nama@desa.id" value={newUserForm.email} onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">No. HP / WhatsApp</label>
                <input type="text" placeholder="0812..." value={newUserForm.noHp} onChange={(e) => setNewUserForm({ ...newUserForm, noHp: e.target.value })} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Password Awal (min. 4)</label>
                <input type="password" required minLength={4} placeholder="••••••" value={newUserForm.password} onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Role Operasional</label>
                <select value={newUserForm.role} onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value as UserRole })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                  <option value="admin">Admin</option>
                  <option value="teknisi">Teknisi</option>
                  <option value="akunting">Akunting</option>
                  <option value="programmer">Programmer</option>
                  <option value="pembeli">Pembeli / Akun Desa</option>
                </select>
              </div>
              {newUserForm.role === 'pembeli' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Desa Terikat (Isolasi Pesanan)</label>
                  <select value={newUserForm.desaId} onChange={(e) => setNewUserForm({ ...newUserForm, desaId: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100">
                    <option value="none">Akun Pribadi (Non-Desa)</option>
                    {desaList.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {getDesaCode(d.nama_desa, d.id)} · {d.nama_desa}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="flex justify-end">
              <button type="submit" className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Simpan User</button>
            </div>
          </form>
        )}

        {/* Access Control Editor Panel */}
        {editingUser && (
          <form onSubmit={handleSaveAccess} className="bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Atur Akses Pengguna · {editingUser.namaLengkap}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {editingUser.email} · UID: <span className="font-mono">{editingUser.uid}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg self-start text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Tutup Panel
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Role Pengguna</label>
                <select
                  value={draftRole}
                  disabled={editingUser.isMainAdmin}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setDraftRole(nextRole);
                    setDraftModules(ROLE_DEFAULT_MODULES[nextRole]);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/40"
                >
                  <option value="admin">Admin</option>
                  <option value="teknisi">Teknisi</option>
                  <option value="akunting">Akunting</option>
                  <option value="programmer">Programmer</option>
                  <option value="pembeli">Pembeli</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Status Akses</label>
                <select
                  value={draftStatus}
                  disabled={editingUser.isMainAdmin}
                  onChange={(e) => setDraftStatus(e.target.value as UserAccessStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:bg-slate-100 dark:disabled:bg-slate-800/40"
                >
                  <option value="pending">Pending (Menunggu Persetujuan)</option>
                  <option value="aktif">Aktif (Diizinkan Masuk)</option>
                  <option value="nonaktif">Nonaktif (Diblokir)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">No. HP / WhatsApp</label>
                <input
                  type="text"
                  maxLength={30}
                  value={draftPhone}
                  onChange={(e) => setDraftPhone(e.target.value)}
                  placeholder="0812..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Reset Password Baru (Opsional)</label>
                <input
                  type="text"
                  value={draftNewPassword}
                  onChange={(e) => setDraftNewPassword(e.target.value)}
                  placeholder="Kosongkan jika tidak ubah"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              {draftRole === 'pembeli' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Desa Terikat (Isolasi Pesanan)</label>
                  <select
                    value={draftDesaId}
                    onChange={(e) => setDraftDesaId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="none">Akun Pribadi (Non-Desa)</option>
                    {desaList.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        {getDesaCode(d.nama_desa, d.id)} · {d.nama_desa}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Hak Akses Modul SIMAD</label>
                {!editingUser.isMainAdmin && draftRole !== 'pembeli' && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraftModules(
                        draftRole === 'teknisi' || draftRole === 'programmer'
                          ? ['master_data', 'maintenance']
                          : STAFF_MODULE_KEYS
                      )
                    }
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
                  >
                    {draftRole === 'teknisi' || draftRole === 'programmer'
                      ? 'Set Default Teknisi/Programmer'
                      : 'Pilih Semua Modul Pengurus'}
                  </button>
                )}
              </div>
              {(draftRole === 'teknisi' || draftRole === 'programmer') && (
                <p className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2 mb-3">
                  Kebijakan Role: Akun <strong>Teknisi</strong> dan <strong>Programmer</strong> hanya
                  mengakses modul <strong>Master Data &amp; Peta</strong> dan{' '}
                  <strong>Maintenance &amp; Jadwal</strong> (serta menu <strong>Profile &amp; Keamanan</strong>).
                  Dashboard, Statistik, Transaksi, Keuangan, dan Manajemen lainnya disembunyikan otomatis.
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {MODULE_DEFINITIONS.filter((mod) =>
                  draftRole === 'pembeli' ? mod.key === 'portal_pembeli' : mod.key !== 'portal_pembeli'
                ).map((mod) => {
                  const isRestrictedRole = draftRole === 'teknisi' || draftRole === 'programmer';
                  const allowedForRestricted =
                    mod.key === 'master_data' || mod.key === 'maintenance';
                  const lockedByRole = isRestrictedRole && !allowedForRestricted;
                  const checked =
                    !lockedByRole && (editingUser.isMainAdmin || draftModules.includes(mod.key));
                  return (
                    <label
                      key={mod.key}
                      className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors ${
                        lockedByRole
                          ? 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 opacity-60 cursor-not-allowed'
                          : checked
                            ? 'bg-blue-50/70 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 cursor-pointer'
                            : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={editingUser.isMainAdmin || lockedByRole}
                        onChange={() => toggleModule(mod.key)}
                        className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">{mod.label}</span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {lockedByRole ? 'Diblokir untuk role Teknisi/Programmer' : mod.description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {editingUser.pinEnabled && (
                  <button
                    type="button"
                    onClick={async () => {
                      setAccessError(null);
                      setAccessNotice(null);
                      const res = await adminResetUserPin(editingUser.uid);
                      if (!res.ok) {
                        setAccessError(res.error || 'Gagal mereset PIN pengguna.');
                        return;
                      }
                      setAccessNotice(`PIN keamanan untuk ${editingUser.namaLengkap} telah direset.`);
                      setEditingUser((prev) => (prev ? { ...prev, pinEnabled: false } : null));
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/70 rounded-lg"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Reset PIN
                  </button>
                )}
                {!editingUser.isMainAdmin && editingUser.uid !== currentProfile?.uid && (
                  <button
                    type="button"
                    onClick={async () => {
                      setAccessError(null);
                      setAccessNotice(null);
                      const res = await adminDeleteUser(editingUser.uid);
                      if (!res.ok) {
                        setAccessError(res.error || 'Gagal menghapus akun pengguna.');
                        return;
                      }
                      setAccessNotice(`Akun @${editingUser.username} telah dihapus.`);
                      setEditingUser(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus User
                  </button>
                )}
              </div>

              <button
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700"
              >
                <Check className="w-4 h-4" />
                Simpan Hak Akses
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
          <input
            type="text"
            value={userSearch}
            onChange={(e) => setUserSearch(e.target.value)}
            placeholder="Cari nama, username, atau email pengguna..."
            className="w-full md:max-w-sm px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {(['semua', 'pending', 'aktif', 'nonaktif'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize ${
                  statusFilter === st ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {/* Registered Users Table */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Pengguna</th>
                  <th className="py-3 px-4 whitespace-nowrap">Role</th>
                  <th className="py-3 px-4 whitespace-nowrap">Modul Diizinkan</th>
                  <th className="py-3 px-4 whitespace-nowrap">Keamanan PIN</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap">Login Terakhir</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Aksi Admin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredUsers.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {u.namaLengkap}
                        {u.isMainAdmin && (
                          <span className="ml-2 text-[11px] font-semibold text-blue-700 dark:text-blue-400">· Admin Utama</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {u.email} · @{u.username}
                        {u.role === 'pembeli' && u.desaId != null && (
                          <span className="ml-1 font-mono text-blue-700 dark:text-blue-400">
                            · {getDesaCode(u.desaName || getDesaName(u.desaId), u.desaId)} ({u.desaName || getDesaName(u.desaId)})
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-700 dark:text-slate-300 whitespace-nowrap font-medium">{u.role}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {u.isMainAdmin
                        ? `Semua Modul Pengurus (${STAFF_MODULE_KEYS.length})`
                        : `${u.allowedModules.length} modul`}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {u.pinEnabled ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                          <Lock className="w-3.5 h-3.5" />
                          PIN Aktif
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">Belum disetel</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap capitalize">
                      {u.status === 'aktif' && <span className="text-emerald-700 dark:text-emerald-400">Aktif</span>}
                      {u.status === 'pending' && <span className="text-amber-600 dark:text-amber-400">Pending</span>}
                      {u.status === 'nonaktif' && <span className="text-rose-600 dark:text-rose-400">Nonaktif</span>}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDateTime(u.lastLoginAtMs)}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      {u.status === 'pending' && (
                        <button
                          type="button"
                          onClick={async () => {
                            setAccessError(null);
                            setAccessNotice(null);
                            const res = await adminUpdateUserAccess(u.uid, {
                              role: u.role,
                              status: 'aktif',
                              allowedModules: ROLE_DEFAULT_MODULES[u.role],
                            });
                            if (!res.ok) {
                              setAccessError(res.error || 'Gagal menyetujui akun pengguna.');
                              return;
                            }
                            setAccessNotice(`${u.namaLengkap} disetujui dan diaktifkan.`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700 rounded-md"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Setujui
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditDrawer(u)}
                        className="px-3 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        Kelola Akses
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      Tidak ada pengguna terdaftar yang sesuai filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Security Audit Log */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Log Aktivitas Keamanan &amp; Akses</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Rekam jejak login, perubahan PIN pribadi, dan pembaruan izin akses</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-4 whitespace-nowrap">Waktu</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Aktor</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Jenis</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {securityLogs.slice(0, 15).map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-2.5 px-4 font-mono-tabular text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDateTime(log.createdAtMs)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{log.actorName}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">{log.action}</td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{log.summary}</td>
                  </tr>
                ))}
                {securityLogs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500 dark:text-slate-400">
                      Belum ada catatan aktivitas keamanan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'promo-banner') {
    const renderPromoBannerImageEditor = (
      draft: {
        judul: string;
        subjudul: string;
        periode: string;
        target_layanan: string;
        diskon_persen: number;
        gambar_url?: string;
        status?: 'aktif' | 'nonaktif';
      },
      onChangeImage: (nextUrl: string) => void,
      isEditMode: boolean
    ) => {
      const rawUrl = draft.gambar_url ?? '';
      const hasUrlInput = rawUrl.trim().length > 0;
      const isInactivePreview = draft.status === 'nonaktif';

      return (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Preview &amp; Foto Background Banner {isEditMode ? '' : '(Opsional)'}
            </label>
            {promoImageQuality && !promoImageLoadError && (
              <span
                className={`text-[11px] font-mono-tabular font-medium px-2 py-0.5 rounded border ${
                  promoImageQuality.warning
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-800'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                }`}
              >
                {promoImageQuality.width}×{promoImageQuality.height} px
              </span>
            )}
          </div>

          {/* Live full-bleed responsive banner preview */}
          <div className="relative overflow-hidden rounded-xl border border-slate-800/80 text-white min-h-[188px] sm:min-h-[208px] lg:aspect-[24/7] max-h-[260px] flex items-center">
            <PromoBannerBackdrop src={rawUrl} variant="hero" inactive={isInactivePreview} />

            <div className="relative z-10 w-full p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 font-semibold backdrop-blur-xs border ${
                      isInactivePreview
                        ? 'bg-white/10 border-white/20 text-slate-200'
                        : 'bg-amber-400/20 border-amber-300/40 text-amber-200'
                    }`}
                  >
                    <Sparkles className="h-3 w-3" />
                    {isInactivePreview ? 'Nonaktif' : 'Promo Aktif'}
                  </span>
                  <span className="text-slate-100/90 font-medium">
                    Periode: <strong className="text-white">{draft.periode.trim() || 'Periode berlaku'}</strong>
                  </span>
                  <span className="text-white/40">·</span>
                  <span className="text-sky-200 font-medium">
                    Target: {draft.target_layanan.trim() || 'Layanan / Produk'}
                  </span>
                </div>
                <div className="text-base sm:text-lg lg:text-xl font-bold text-white leading-snug drop-shadow-xs">
                  {draft.judul.trim() || 'Judul Promo Banner Anda'}
                </div>
                <p className="text-xs sm:text-sm text-slate-100/90 leading-relaxed max-w-2xl line-clamp-2">
                  {draft.subjudul.trim() || 'Keterangan singkat benefit atau syarat promo akan tampil langsung di atas foto background.'}
                </p>
              </div>

              <div className="flex flex-row md:flex-col items-center md:items-end justify-between gap-2.5 shrink-0 border-t md:border-t-0 md:border-l border-white/20 pt-3 md:pt-0 md:pl-5">
                <div className="text-left md:text-right">
                  <div className="text-[10px] uppercase tracking-wider text-slate-200/85 font-semibold">
                    Potongan Harga
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-amber-300">
                    -{draft.diskon_persen || 0}%
                  </div>
                </div>
                <span className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600/95 text-white shadow-sm whitespace-nowrap">
                  Lihat Produk Terkait
                </span>
              </div>
            </div>

            {(!hasUrlInput || promoImageLoadError) && (
              <span className="absolute bottom-2 right-3 z-10 text-[10px] font-medium text-white/60">
                Latar gelap standar
              </span>
            )}
          </div>

          {/* Controls & guidance */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {promoUploadBusy
                    ? 'Memproses foto...'
                    : hasUrlInput
                      ? 'Ganti Foto'
                      : 'Unggah Foto'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={promoUploadBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    void handlePromoImageFile(file, onChangeImage);
                  }}
                  className="hidden"
                />
              </label>
              {hasUrlInput && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeImage('');
                    setPromoUploadError(null);
                    setPromoImageLoadError(false);
                    setPromoImageQuality(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Foto
                </button>
              )}
            </div>
            <input
              type="text"
              placeholder="Atau tempel tautan gambar (https://...)"
              value={rawUrl.startsWith('data:image/') ? '' : rawUrl}
              onChange={(e) => onChangeImage(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
            />
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">{PROMO_BANNER_GUIDE_TEXT}</p>

          {promoImageLoadError && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                Gambar tidak dapat dimuat dari tautan tersebut (pastikan diawali https:// dan mengarah langsung ke file gambar). Jika tetap disimpan, banner akan memakai latar gelap standar.
              </span>
            </div>
          )}

          {!promoImageLoadError && promoImageQuality?.warning && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{promoImageQuality.warning}</span>
            </div>
          )}

          {promoUploadError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{promoUploadError}</p>
          )}
        </div>
      );
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Manajemen Promo Banner</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">Atur banner promo dengan latar foto penuh untuk portal klien desa</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowAddPromo((v) => !v);
              setEditingPromo(null);
              setPromoUploadError(null);
              setPromoNotice(null);
            }}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700"
          >
            {showAddPromo ? 'Tutup Form' : '+ Tambah Promo'}
          </button>
        </div>

        {promoNotice && (
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 font-medium flex items-center justify-between gap-3">
            <span>{promoNotice}</span>
            <button
              type="button"
              onClick={() => setPromoNotice(null)}
              className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-200"
              aria-label="Tutup notifikasi promo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {showAddPromo && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addPromo({
                judul: newPromo.judul.trim(),
                subjudul: newPromo.subjudul.trim(),
                periode: newPromo.periode.trim(),
                target_layanan: newPromo.target_layanan.trim(),
                diskon_persen: newPromo.diskon_persen,
                gambar_url: getSafePromoImageUrl(newPromo.gambar_url),
                status: 'aktif',
              });
              setShowAddPromo(false);
              setPromoUploadError(null);
              setPromoNotice(`Promo "${newPromo.judul.trim()}" berhasil diterbitkan.`);
              setNewPromo({
                judul: '',
                subjudul: '',
                periode: getCurrentMonthYearLabelId(),
                target_layanan: 'Website Desa',
                diskon_persen: 10,
                gambar_url: '',
              });
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Terbitkan Promo Banner Baru</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Judul Promo</label>
                <input type="text" required placeholder="Contoh: Paket Hemat Desa Digital" value={newPromo.judul} onChange={(e) => setNewPromo({ ...newPromo, judul: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subjudul / Keterangan</label>
                <input type="text" required placeholder="Detail syarat atau benefit promo" value={newPromo.subjudul} onChange={(e) => setNewPromo({ ...newPromo, subjudul: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Periode Berlaku</label>
                <input type="text" required placeholder={getCurrentMonthYearLabelId()} value={newPromo.periode} onChange={(e) => setNewPromo({ ...newPromo, periode: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Target Layanan / Produk</label>
                <input type="text" required placeholder="Website Desa / Perangkat IT" value={newPromo.target_layanan} onChange={(e) => setNewPromo({ ...newPromo, target_layanan: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Diskon (%)</label>
                <input type="number" min={1} max={90} required value={newPromo.diskon_persen} onChange={(e) => setNewPromo({ ...newPromo, diskon_persen: Number(e.target.value) || 0 })} className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100" />
              </div>
            </div>

            {renderPromoBannerImageEditor(
              { ...newPromo, status: 'aktif' },
              (nextUrl) => setNewPromo((prev) => ({ ...prev, gambar_url: nextUrl })),
              false
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddPromo(false);
                  setPromoUploadError(null);
                }}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={promoUploadBusy}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
              >
                Terbitkan Promo
              </button>
            </div>
          </form>
        )}

        {editingPromo && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updatePromo(editingPromo.id, {
                judul: editingPromo.judul.trim(),
                subjudul: editingPromo.subjudul.trim(),
                periode: editingPromo.periode.trim(),
                target_layanan: editingPromo.target_layanan.trim(),
                diskon_persen: editingPromo.diskon_persen,
                gambar_url: getSafePromoImageUrl(editingPromo.gambar_url),
              });
              setPromoNotice(`Promo "${editingPromo.judul.trim()}" berhasil diperbarui.`);
              setEditingPromo(null);
              setPromoUploadError(null);
            }}
            className="bg-white dark:bg-slate-900 border-2 border-blue-200 dark:border-blue-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Edit Promo Banner</h2>
              <button
                type="button"
                onClick={() => {
                  setEditingPromo(null);
                  setPromoUploadError(null);
                }}
                className="p-1 rounded-md text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Tutup form edit promo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Judul Promo</label>
                <input
                  type="text"
                  required
                  value={editingPromo.judul}
                  onChange={(e) => setEditingPromo({ ...editingPromo, judul: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subjudul / Keterangan</label>
                <input
                  type="text"
                  required
                  value={editingPromo.subjudul}
                  onChange={(e) => setEditingPromo({ ...editingPromo, subjudul: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Periode Berlaku</label>
                <input
                  type="text"
                  required
                  value={editingPromo.periode}
                  onChange={(e) => setEditingPromo({ ...editingPromo, periode: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Target Layanan / Produk</label>
                <input
                  type="text"
                  required
                  value={editingPromo.target_layanan}
                  onChange={(e) => setEditingPromo({ ...editingPromo, target_layanan: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Diskon (%)</label>
                <input
                  type="number"
                  min={1}
                  max={90}
                  required
                  value={editingPromo.diskon_persen}
                  onChange={(e) =>
                    setEditingPromo({ ...editingPromo, diskon_persen: Number(e.target.value) || 0 })
                  }
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {renderPromoBannerImageEditor(
              editingPromo,
              (nextUrl) =>
                setEditingPromo((prev) => (prev ? { ...prev, gambar_url: nextUrl } : prev)),
              true
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingPromo(null);
                  setPromoUploadError(null);
                }}
                className="px-4 py-2 rounded-lg text-sm font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={promoUploadBusy}
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {promoList.map((p) => {
            const isBeingEdited = editingPromo?.id === p.id;
            const isInactive = p.status !== 'aktif';
            const hasPhoto = Boolean(getSafePromoImageUrl(p.gambar_url));
            return (
              <div
                key={p.id}
                className={`bg-white dark:bg-slate-900 border rounded-xl overflow-hidden flex flex-col justify-between ${
                  isBeingEdited ? 'border-blue-500 ring-2 ring-blue-500/30' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Full-bleed background promo card */}
                <div className="relative overflow-hidden text-white min-h-[196px] sm:min-h-[214px] aspect-[16/7] max-h-[270px] flex items-center">
                  <PromoBannerBackdrop src={p.gambar_url} variant="hero" inactive={isInactive} />

                  <div className="relative z-10 w-full p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-2 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`inline-flex items-center gap-1 rounded px-2.5 py-0.5 font-semibold backdrop-blur-xs border ${
                            isInactive
                              ? 'bg-white/10 border-white/25 text-slate-200'
                              : 'bg-amber-400/20 border-amber-300/40 text-amber-200'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" />
                          {isInactive ? 'Nonaktif' : 'Promo Aktif'}
                        </span>
                        <span className="text-slate-100/90 font-medium">
                          {p.periode}
                        </span>
                        <span className="text-white/40">·</span>
                        <span className="text-sky-200 font-medium">
                          {p.target_layanan}
                        </span>
                      </div>
                      <h3 className="text-base sm:text-lg font-bold text-white leading-snug drop-shadow-xs">
                        {p.judul}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-100/90 leading-relaxed line-clamp-2">
                        {p.subjudul}
                      </p>
                    </div>

                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 border-t sm:border-t-0 sm:border-l border-white/20 pt-3 sm:pt-0 sm:pl-5">
                      <div className="text-left sm:text-right">
                        <div className="text-[10px] uppercase tracking-wider text-slate-200/85 font-semibold">
                          Potongan Harga
                        </div>
                        <div className="text-2xl sm:text-3xl font-bold font-mono-tabular text-amber-300 drop-shadow-xs">
                          -{p.diskon_persen}%
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Admin action footer */}
                <div className="px-4 sm:px-5 py-3 bg-white dark:bg-slate-900 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className={`font-medium ${!isInactive ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                      {!isInactive ? 'Tayang di Portal Desa' : 'Nonaktif'}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {hasPhoto ? 'Background foto' : 'Latar gelap standar'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddPromo(false);
                        setPromoUploadError(null);
                        setPromoNotice(null);
                        setEditingPromo({ ...p, gambar_url: p.gambar_url ?? '' });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/40 text-blue-700 dark:text-blue-400"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => togglePromoStatus(p.id)}
                      className="px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                    >
                      {!isInactive ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deletePromo(p.id);
                        if (editingPromo?.id === p.id) {
                          setEditingPromo(null);
                        }
                      }}
                      className="px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-md"
                    >
                      Hapus
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (mode === 'laporan') {
    const qReport = reportSearch.trim().toLowerCase();
    const transaksiById = new Map(transaksiList.map((t) => [t.id, t]));
    const transaksiByInvoice = new Map(transaksiList.map((t) => [t.nomor_invoice, t]));

    const filteredTransaksi = transaksiList
      .filter((t) => {
        if (t.status_transaksi === 'dibatalkan') return false;
        if (reportDateFrom && t.tanggal < reportDateFrom) return false;
        if (reportDateTo && t.tanggal > reportDateTo) return false;
        if (reportPayFilter !== 'semua' && t.status_pembayaran !== reportPayFilter) return false;
        if (reportDesaFilter !== 'semua' && t.desa_id !== reportDesaFilter) return false;
        if (qReport) {
          const desaName = getDesaName(t.desa_id).toLowerCase();
          const itemMatch = t.items.some((it) => it.nama_item.toLowerCase().includes(qReport));
          const hit =
            t.nomor_invoice.toLowerCase().includes(qReport) ||
            desaName.includes(qReport) ||
            (t.catatan || '').toLowerCase().includes(qReport) ||
            itemMatch;
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => (b.tanggal === a.tanggal ? b.id - a.id : b.tanggal.localeCompare(a.tanggal)));

    const filteredPembelian = pembelianList
      .filter((po) => {
        if (reportDateFrom && po.tanggal_po < reportDateFrom) return false;
        if (reportDateTo && po.tanggal_po > reportDateTo) return false;
        if (qReport) {
          const vendorName = (
            vendorList.find((v) => v.id === po.vendor_id)?.nama_vendor ?? ''
          ).toLowerCase();
          const itemMatch = po.items.some((it) => it.nama_produk.toLowerCase().includes(qReport));
          const hit =
            po.nomor_po.toLowerCase().includes(qReport) ||
            vendorName.includes(qReport) ||
            (po.catatan || '').toLowerCase().includes(qReport) ||
            itemMatch;
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => (b.tanggal_po === a.tanggal_po ? b.id - a.id : b.tanggal_po.localeCompare(a.tanggal_po)));

    const filteredTransaksiIds = new Set(filteredTransaksi.map((t) => t.id));
    const hasTxScopeFilter =
      Boolean(reportDateFrom) ||
      Boolean(reportDateTo) ||
      reportPayFilter !== 'semua' ||
      reportDesaFilter !== 'semua';
    const hasFilter = hasTxScopeFilter || Boolean(qReport);

    const filteredPiutang = piutangList.filter((p) => {
      if (p.status === 'dibatalkan') return false;
      const linkedTx = transaksiById.get(p.transaksi_id) ?? transaksiByInvoice.get(p.nomor_invoice);
      if (linkedTx?.status_transaksi === 'dibatalkan') return false;
      if (reportDesaFilter !== 'semua' && p.desa_id !== reportDesaFilter) return false;
      if (hasTxScopeFilter && !filteredTransaksiIds.has(p.transaksi_id)) return false;
      if (qReport) {
        const desaName = getDesaName(p.desa_id).toLowerCase();
        const itemMatch = linkedTx?.items.some((it) => it.nama_item.toLowerCase().includes(qReport)) ?? false;
        const hit =
          p.nomor_invoice.toLowerCase().includes(qReport) ||
          desaName.includes(qReport) ||
          (linkedTx?.catatan || '').toLowerCase().includes(qReport) ||
          itemMatch;
        if (!hit) return false;
      }
      return true;
    });

    const totalPenjualan = filteredTransaksi.reduce((s, t) => s + t.total_amount, 0);
    const totalTerbayar = filteredTransaksi.reduce((s, t) => s + t.dp_amount, 0);
    const totalSisaTransaksi = filteredTransaksi.reduce((s, t) => s + t.sisa_amount, 0);
    const totalPembelian = filteredPembelian.reduce((s, p) => s + p.total_amount, 0);
    const totalPembelianLunas = filteredPembelian
      .filter((p) => p.status_pembayaran === 'lunas')
      .reduce((s, p) => s + p.total_amount, 0);
    const totalPembelianBelum = totalPembelian - totalPembelianLunas;
    const totalPiutang = filteredPiutang.reduce((s, p) => s + p.sisa_piutang, 0);
    const totalPiutangAwal = filteredPiutang.reduce((s, p) => s + p.jumlah_awal, 0);
    const totalPiutangTerbayar = filteredPiutang.reduce(
      (s, p) => s + Math.max(0, p.jumlah_awal - p.sisa_piutang),
      0
    );
    const periodeLabel = buildPeriodeLabel(reportDateFrom, reportDateTo);

    const todayIso = getTodayIso();
    const sevenDaysAgo = getOffsetDateIso(-6);
    const currentMonthStart = `${todayIso.slice(0, 7)}-01`;
    const isSevenDaysActive = reportDateFrom === sevenDaysAgo && reportDateTo === todayIso;
    const isMonthActive = reportDateFrom === currentMonthStart && reportDateTo === todayIso;

    const applyPresetAll = () => {
      setReportDateFrom('');
      setReportDateTo('');
    };

    const applyPresetSevenDays = () => {
      setReportDateFrom(sevenDaysAgo);
      setReportDateTo(todayIso);
    };

    const applyPresetThisMonth = () => {
      setReportDateFrom(currentMonthStart);
      setReportDateTo(todayIso);
    };

    const resetAllFilters = () => {
      setReportDateFrom('');
      setReportDateTo('');
      setReportPayFilter('semua');
      setReportDesaFilter('semua');
      setReportSearch('');
    };

    const handleExportExcel = async () => {
      setIsExportingExcel(true);
      setExportError(null);
      try {
        await exportLaporanExcel({
          transaksiList: filteredTransaksi,
          allTransaksiList: transaksiList,
          pembelianList: filteredPembelian,
          piutangList: filteredPiutang,
          desaList,
          vendorList,
          dateFrom: reportDateFrom,
          dateTo: reportDateTo,
          paymentStatus: reportPayFilter,
          desaFilterId: reportDesaFilter,
          exportedBy: currentProfile?.namaLengkap ?? 'Administrator',
        });
      } catch (err) {
        setExportError(
          err instanceof Error ? err.message : 'Gagal membuat file Excel. Silakan coba lagi.'
        );
      } finally {
        setIsExportingExcel(false);
      }
    };

    const handlePrintReport = () => {
      window.print();
    };

    return (
      <>
        <div className="space-y-6 print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Laporan Terpadu</h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Rekapitulasi penjualan, pembelian vendor, dan piutang desa — periode{' '}
                <span className="font-semibold text-slate-800 dark:text-slate-200">{periodeLabel}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePrintReport}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-800 dark:hover:bg-slate-700 border border-transparent dark:border-slate-700 whitespace-nowrap shrink-0"
              >
                <Printer className="w-4 h-4" />
                Print Laporan
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={isExportingExcel}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {isExportingExcel ? 'Menyiapkan Excel...' : 'Export Excel (.xlsx)'}
              </button>
            </div>
          </div>

        {exportError && (
          <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-xl px-4 py-3 text-sm">
            {exportError}
          </div>
        )}

        {/* Responsive Report Filter Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 mr-1">
                <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Periode Cepat:
              </span>
              <button
                type="button"
                onClick={applyPresetAll}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  !reportDateFrom && !reportDateTo
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                Semua Tanggal
              </button>
              <button
                type="button"
                onClick={applyPresetSevenDays}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  isSevenDaysActive
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                7 Hari Terakhir
              </button>
              <button
                type="button"
                onClick={applyPresetThisMonth}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  isMonthActive
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                Bulan Ini
              </button>
            </div>
            {hasFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filter
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Cari Barang / Invoice / Pihak</label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={reportSearch}
                  onChange={(e) => setReportSearch(e.target.value)}
                  placeholder="Nama barang, desa, vendor, INV/PO..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Dari Tanggal</label>
              <input
                type="date"
                value={reportDateFrom}
                onChange={(e) => setReportDateFrom(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Sampai Tanggal</label>
              <input
                type="date"
                value={reportDateTo}
                onChange={(e) => setReportDateTo(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Filter Desa</label>
              <select
                value={reportDesaFilter}
                onChange={(e) =>
                  setReportDesaFilter(e.target.value === 'semua' ? 'semua' : Number(e.target.value))
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="semua">Semua Desa ({desaList.length})</option>
                {desaList.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nama_desa} ({d.kecamatan})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Status Pembayaran</label>
              <select
                value={reportPayFilter}
                onChange={(e) =>
                  setReportPayFilter(
                    e.target.value as 'semua' | 'lunas' | 'dp' | 'belum_bayar'
                  )
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="semua">Semua Status</option>
                <option value="lunas">Lunas</option>
                <option value="dp">DP</option>
                <option value="belum_bayar">Belum Bayar</option>
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Omzet Penjualan</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 font-mono-tabular">
              {formatRupiah(totalPenjualan)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {filteredTransaksi.length} invoice · Masuk{' '}
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">{formatRupiah(totalTerbayar)}</span> · Sisa{' '}
              <span className="font-semibold text-rose-700 dark:text-rose-400">{formatRupiah(totalSisaTransaksi)}</span>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Pembelian Vendor</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 font-mono-tabular">
              {formatRupiah(totalPembelian)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {filteredPembelian.length} PO · Lunas{' '}
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">{formatRupiah(totalPembelianLunas)}</span> · Belum{' '}
              <span className="font-semibold text-amber-700 dark:text-amber-400">{formatRupiah(totalPembelianBelum)}</span>
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Sisa Piutang Berjalan</div>
            <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1 font-mono-tabular">
              {formatRupiah(totalPiutang)}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
              {filteredPiutang.filter((p) => p.status === 'belum_lunas').length} belum lunas · Awal{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-300">{formatRupiah(totalPiutangAwal)}</span> · Terbayar{' '}
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">{formatRupiah(totalPiutangTerbayar)}</span>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-800/50">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'semua', label: 'Semua Bagian' },
                  { id: 'penjualan', label: `Penjualan (${filteredTransaksi.length})` },
                  { id: 'pembelian', label: `Pembelian Vendor (${filteredPembelian.length})` },
                  { id: 'piutang', label: `Piutang Berjalan (${filteredPiutang.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    reportTab === tab.id ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Rincian barang/layanan tampil lengkap di tabel, Print, &amp; Export Excel (.xlsx)
            </div>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {(reportTab === 'semua' || reportTab === 'penjualan') && (
              <div>
                {reportTab === 'semua' && (
                  <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">1. Laporan Penjualan &amp; Barang Dibeli Desa</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {filteredTransaksi.length} invoice · Total {formatRupiah(totalPenjualan)} · Terbayar{' '}
                        {formatRupiah(totalTerbayar)}
                      </p>
                    </div>
                  </div>
                )}
                <div className="table-wrap">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <th className="py-3 px-4 whitespace-nowrap">Invoice</th>
                        <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                        <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                        <th className="py-3 px-4 min-w-[260px]">Barang / Layanan Dibeli</th>
                        <th className="py-3 px-4 whitespace-nowrap">Metode</th>
                        <th className="py-3 px-4 whitespace-nowrap">Status</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Total</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Terbayar</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Sisa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {filteredTransaksi.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                            Tidak ada transaksi penjualan yang sesuai dengan filter saat ini.
                          </td>
                        </tr>
                      ) : (
                        filteredTransaksi.map((t) => (
                          <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 align-top">
                            <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {t.nomor_invoice}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {getDesaName(t.desa_id)}
                            </td>
                            <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {t.tanggal}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                              {t.items.length === 0 ? (
                                <span className="text-slate-400 dark:text-slate-500">-</span>
                              ) : (
                                <ul className="space-y-1">
                                  {t.items.map((it, idx) => (
                                    <li key={`${t.id}-${it.produk_id}-${idx}`} className="leading-snug">
                                      <span className="font-medium text-slate-900 dark:text-slate-100">{it.nama_item}</span>{' '}
                                      <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">
                                        ({it.qty} × {formatRupiah(it.harga)} = {formatRupiah(it.qty * it.harga)})
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {t.catatan && (
                                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 italic">Catatan: {t.catatan}</p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 capitalize whitespace-nowrap">
                              {t.metode_pembayaran.replace('_', ' / ')}
                            </td>
                            <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                              <span
                                className={
                                  t.status_pembayaran === 'lunas'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : t.status_pembayaran === 'dp'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                }
                              >
                                {t.status_pembayaran === 'lunas'
                                  ? 'Lunas'
                                  : t.status_pembayaran === 'dp'
                                    ? 'DP'
                                    : 'Belum Bayar'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {formatRupiah(t.total_amount)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              {formatRupiah(t.dp_amount)}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular text-rose-700 dark:text-rose-400 whitespace-nowrap">
                              {formatRupiah(t.sisa_amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {filteredTransaksi.length > 0 && (
                      <tfoot>
                        <tr className="bg-blue-50/70 dark:bg-blue-950/30 border-t border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-slate-100">
                          <td colSpan={6} className="py-3 px-4 text-right text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">
                            Total Penjualan ({filteredTransaksi.length} Transaksi)
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                            {formatRupiah(totalPenjualan)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatRupiah(totalTerbayar)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-rose-700 dark:text-rose-400 whitespace-nowrap">
                            {formatRupiah(totalSisaTransaksi)}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}

            {(reportTab === 'semua' || reportTab === 'pembelian') && (
              <div>
                {reportTab === 'semua' && (
                  <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">2. Laporan Pembelian ke Vendor</h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {filteredPembelian.length} PO · Total {formatRupiah(totalPembelian)} · Lunas{' '}
                        {formatRupiah(totalPembelianLunas)}
                      </p>
                    </div>
                  </div>
                )}
                <div className="table-wrap">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <th className="py-3 px-4 whitespace-nowrap">Nomor PO</th>
                        <th className="py-3 px-4 whitespace-nowrap">Vendor</th>
                        <th className="py-3 px-4 whitespace-nowrap">Tanggal PO</th>
                        <th className="py-3 px-4 min-w-[260px]">Barang Dipesan ke Vendor</th>
                        <th className="py-3 px-4 whitespace-nowrap">Pembayaran</th>
                        <th className="py-3 px-4 whitespace-nowrap">Penerimaan</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {filteredPembelian.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                            Tidak ada data pembelian vendor yang sesuai dengan filter saat ini.
                          </td>
                        </tr>
                      ) : (
                        filteredPembelian.map((po) => (
                          <tr key={po.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 align-top">
                            <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {po.nomor_po}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {vendorList.find((v) => v.id === po.vendor_id)?.nama_vendor ?? '-'}
                            </td>
                            <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {po.tanggal_po}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                              {po.items.length === 0 ? (
                                <span className="text-slate-400 dark:text-slate-500">-</span>
                              ) : (
                                <ul className="space-y-1">
                                  {po.items.map((it, idx) => (
                                    <li key={`${po.id}-${it.produk_id}-${idx}`} className="leading-snug">
                                      <span className="font-medium text-slate-900 dark:text-slate-100">{it.nama_produk}</span>{' '}
                                      <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">
                                        ({it.qty} × {formatRupiah(it.harga)} = {formatRupiah(it.qty * it.harga)})
                                      </span>
                                      {po.status_penerimaan !== 'menunggu' && (
                                        <span className="text-slate-500 dark:text-slate-400 ml-1">
                                          · Diterima {it.qty_diterima ?? 0}/{it.qty}
                                        </span>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {po.catatan && (
                                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 italic">Catatan: {po.catatan}</p>
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                              <span className={po.status_pembayaran === 'lunas' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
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
                                  ? 'Diterima'
                                  : po.status_penerimaan === 'sebagian'
                                    ? 'Sebagian'
                                    : 'Menunggu'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {formatRupiah(po.total_amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                    {filteredPembelian.length > 0 && (
                      <tfoot>
                        <tr className="bg-blue-50/70 dark:bg-blue-950/30 border-t border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-slate-100">
                          <td colSpan={6} className="py-3 px-4 text-right text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">
                            Total Pembelian Vendor ({filteredPembelian.length} PO · Lunas{' '}
                            {formatRupiah(totalPembelianLunas)} · Belum {formatRupiah(totalPembelianBelum)})
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                            {formatRupiah(totalPembelian)}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}

            {(reportTab === 'semua' || reportTab === 'piutang') && (
              <div>
                {reportTab === 'semua' && (
                  <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        3. Laporan Piutang Berjalan &amp; Rincian yang Dihutangi
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {filteredPiutang.length} catatan piutang · Terbayar {formatRupiah(totalPiutangTerbayar)} · Sisa{' '}
                        {formatRupiah(totalPiutang)}
                      </p>
                    </div>
                  </div>
                )}
                <div className="table-wrap">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                        <th className="py-3 px-4 whitespace-nowrap">Invoice &amp; Tgl</th>
                        <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                        <th className="py-3 px-4 min-w-[260px]">Barang / Layanan Dihutangi</th>
                        <th className="py-3 px-4 whitespace-nowrap">Jatuh Tempo</th>
                        <th className="py-3 px-4 whitespace-nowrap">Status</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Piutang Awal</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Sudah Dibayar</th>
                        <th className="py-3 px-4 whitespace-nowrap text-right">Sisa Tagihan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                      {filteredPiutang.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                            Tidak ada catatan piutang yang sesuai filter saat ini.
                          </td>
                        </tr>
                      ) : (
                        filteredPiutang.map((p) => {
                          const linkedTx =
                            transaksiById.get(p.transaksi_id) ?? transaksiByInvoice.get(p.nomor_invoice);
                          const sudahDibayar = Math.max(0, p.jumlah_awal - p.sisa_piutang);
                          const jumlahCicilan = p.riwayat_bayar?.length ?? 0;
                          const waitingVerif = p.konfirmasi_bayar?.status === 'menunggu_verifikasi';
                          return (
                            <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 align-top">
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">{p.nomor_invoice}</div>
                                {linkedTx?.tanggal && (
                                  <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 mt-0.5">
                                    Tgl: {linkedTx.tanggal}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {getDesaName(p.desa_id)}
                              </td>
                              <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                                {!linkedTx || linkedTx.items.length === 0 ? (
                                  <span className="text-slate-400 dark:text-slate-500">Rincian item transaksi tidak ditemukan</span>
                                ) : (
                                  <ul className="space-y-1">
                                    {linkedTx.items.map((it, idx) => (
                                      <li key={`${p.id}-${it.produk_id}-${idx}`} className="leading-snug">
                                        <span className="font-medium text-slate-900 dark:text-slate-100">{it.nama_item}</span>{' '}
                                        <span className="text-slate-500 dark:text-slate-400 font-mono-tabular">
                                          ({it.qty} × {formatRupiah(it.harga)} = {formatRupiah(it.qty * it.harga)})
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {linkedTx?.catatan && (
                                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 italic">
                                    Catatan: {linkedTx.catatan}
                                  </p>
                                )}
                              </td>
                              <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                {p.tanggal_jatuh_tempo}
                              </td>
                              <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                                <div className={p.status === 'lunas' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                                  {p.status === 'lunas' ? 'Lunas' : 'Belum Lunas'}
                                </div>
                                {waitingVerif && (
                                  <div className="text-[11px] text-blue-700 dark:text-blue-400 font-normal mt-0.5">
                                    Menunggu verifikasi
                                  </div>
                                )}
                                {!waitingVerif && jumlahCicilan > 0 && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-normal mt-0.5">
                                    {jumlahCicilan}x pembayaran
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono-tabular text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatRupiah(p.jumlah_awal)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono-tabular text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                {formatRupiah(sudahDibayar)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                                {formatRupiah(p.sisa_piutang)}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    {filteredPiutang.length > 0 && (
                      <tfoot>
                        <tr className="bg-blue-50/70 dark:bg-blue-950/30 border-t border-slate-200 dark:border-slate-800 text-sm font-bold text-slate-900 dark:text-slate-100">
                          <td colSpan={5} className="py-3 px-4 text-right text-xs uppercase tracking-wide text-slate-600 dark:text-slate-400">
                            Total Piutang ({filteredPiutang.length} Tagihan)
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular whitespace-nowrap">
                            {formatRupiah(totalPiutangAwal)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                            {formatRupiah(totalPiutangTerbayar)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-rose-700 dark:text-rose-400 whitespace-nowrap">
                            {formatRupiah(totalPiutang)}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
        </div>

        <LaporanPrintTemplate
          transaksiList={filteredTransaksi}
          allTransaksiList={transaksiList}
          pembelianList={filteredPembelian}
          piutangList={filteredPiutang}
          desaList={desaList}
          vendorList={vendorList}
          dateFrom={reportDateFrom}
          dateTo={reportDateTo}
          paymentStatus={reportPayFilter}
          desaFilterId={reportDesaFilter}
          printedBy={currentProfile?.namaLengkap ?? 'Administrator'}
        />
      </>
    );
  }

  if (mode === 'backup') {
    const handleDownloadBackup = () => {
      const authSnap = exportAuthSnapshot();
      const bundle = {
        version: 3,
        exportedAt: new Date().toISOString(),
        simad: state,
        portalOrders,
        auth: authSnap,
      };
      const payload = JSON.stringify(bundle, null, 2);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `simad-backup-${getTodayIso()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as
            | (SimadState & { simad?: undefined; portalOrders?: PortalOrderRecord[]; auth?: undefined })
            | {
                version?: number;
                simad?: SimadState;
                portalOrders?: PortalOrderRecord[];
                auth?: ReturnType<typeof exportAuthSnapshot>;
              };

          const simadData: SimadState | undefined = parsed.simad ?? (parsed as SimadState);
          if (!simadData || !simadData.desaList || !simadData.produkList) {
            setRestoreNotice('Format file backup tidak valid.');
            return;
          }
          restoreSnapshot(simadData);
          if (Array.isArray(parsed.portalOrders)) {
            restorePortalOrders(parsed.portalOrders);
          }
          let authWarning: string | null = null;
          if (parsed.auth && Array.isArray(parsed.auth.registeredUsers)) {
            const authRes = await restoreAuthSnapshot(parsed.auth);
            if (!authRes.ok) {
              authWarning = authRes.error || 'Akun pengguna gagal dipulihkan.';
            }
          }
          if (authWarning) {
            setRestoreNotice(`Data SIMAD dipulihkan, namun pemulihan akun gagal: ${authWarning}`);
            return;
          }
          setRestoreNotice(
            Array.isArray(parsed.portalOrders)
              ? `Database SIMAD, ${parsed.portalOrders.length} pesanan portal${
                  parsed.auth?.registeredUsers ? `, & ${parsed.auth.registeredUsers.length} akun pengguna` : ''
                } berhasil dipulihkan.`
              : 'Database SIMAD berhasil dipulihkan dari file backup.'
          );
        } catch {
          setRestoreNotice('Gagal membaca file JSON backup.');
        }
      };
      reader.readAsText(file);
    };

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Backup &amp; Restore Database</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Unduh snapshot lengkap seluruh data SIMAD dalam format JSON, pulihkan dari file backup, atau bersihkan data uji coba dalam satu halaman.
          </p>
        </div>

        {restoreNotice && (
          <div className="bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl px-4 py-3 text-sm text-blue-800 dark:text-blue-200 font-medium">
            {restoreNotice}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Ekspor Snapshot Database (.json)</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Mencakup {desaList.length} desa, {transaksiList.length} invoice penjualan, {pembelianList.length} PO pembelian, {portalOrders.length} pesanan portal, {registeredUsers.length} akun pengguna, serta seluruh jadwal dan checklist maintenance.
            </p>
            <button type="button" onClick={handleDownloadBackup} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">
              <Download className="w-4 h-4" />
              Unduh Backup JSON
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Pulihkan atau Reset Data</h2>
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer">
              <Upload className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              <span>Pilih File Backup (.json)</span>
              <input type="file" accept=".json,application/json" onChange={handleFileUpload} className="hidden" />
            </label>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  purgeAllBrowserCaches();
                  resetAllData();
                  resetPortalOrders();
                  await resetAuthAccounts(false);
                  setRestoreNotice(
                    'Cache semua halaman & pengguna dibersihkan. Seluruh transaksi, piutang, mutasi, dan pesanan lama telah dikosongkan untuk uji coba bersih.'
                  );
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-950/70"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Bersihkan Cache &amp; Kosongkan Data Uji Coba
              </button>
              <button
                type="button"
                onClick={async () => {
                  purgeAllBrowserCaches();
                  resetAllData();
                  resetPortalOrders();
                  await resetAuthAccounts(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Bersihkan Cache &amp; Keluar ke Login
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // mode === 'profile'
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setProfileNotice(null);
    const res = await updateOwnProfile(profileName, profileUsername, profileEmail, profilePhone);
    if (!res.ok) {
      setPinError(res.error || 'Gagal memperbarui profil.');
      return;
    }
    setProfileNotice('Informasi profil pribadi berhasil diperbarui.');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setProfileNotice(null);
    const res = await changeOwnPassword(oldPass, newPass);
    if (!res.ok) {
      setPinError(res.error || 'Gagal mengganti password.');
      return;
    }
    setOldPass('');
    setNewPass('');
    setProfileNotice('Password profil pribadi berhasil diubah.');
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setProfileNotice(null);
    if (!/^\d{4,6}$/.test(pinNew)) {
      setPinError('PIN harus berupa 4 sampai 6 digit angka.');
      return;
    }
    if (pinNew !== pinConfirm) {
      setPinError('Konfirmasi PIN tidak cocok.');
      return;
    }
    const res = await setPersonalPin(pinNew);
    if (!res.ok) {
      setPinError(res.error || 'Gagal mengaktifkan PIN keamanan.');
      return;
    }
    setPinNew('');
    setPinConfirm('');
    setProfileNotice('PIN keamanan profil pribadi aktif. Anda dapat mengunci sesi kapan saja.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Profile &amp; Keamanan Pribadi</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Kelola identitas profil, password akun, PIN kunci sesi pribadi, dan lihat izin modul Anda
          </p>
        </div>
        <button
          type="button"
          onClick={() => void logoutToLogin()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-700 dark:hover:text-blue-400 hover:border-blue-200 dark:hover:border-blue-800 self-start sm:self-auto"
        >
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </div>

      {profileNotice && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-4 py-3 flex items-center justify-between text-sm text-emerald-800 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {profileNotice}
          </span>
          <button type="button" onClick={() => setProfileNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pinError && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-4 py-3 flex items-center justify-between text-sm text-rose-700 dark:text-rose-300">
          <span>{pinError}</span>
          <button type="button" onClick={() => setPinError(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-6">
          <form onSubmit={handleSaveProfile} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Identitas Akun</h2>
              <span className="text-xs font-semibold capitalize text-blue-700 dark:text-blue-400">
                {isMainAdmin ? 'Admin Utama' : currentProfile?.role || 'teknisi'}
              </span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Nama Lengkap</label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Username</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={profileUsername}
                  onChange={(e) => setProfileUsername(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">No. HP / WhatsApp</label>
                <input
                  type="text"
                  maxLength={30}
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="0812..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Email</label>
              <input
                type="email"
                value={profileEmail}
                onChange={(e) => setProfileEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700"
              >
                Simpan Profil
              </button>
            </div>
          </form>

          <form onSubmit={handleChangePassword} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Keamanan Password Profil</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Ubah password login untuk akun profil Anda sendiri</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Password Lama</label>
                <input
                  type="password"
                  required
                  value={oldPass}
                  onChange={(e) => setOldPass(e.target.value)}
                  placeholder="••••••"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Password Baru (min. 4)</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="••••••"
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-700"
            >
              Perbarui Password
            </button>
          </form>
        </div>

        <div className="lg:col-span-6 space-y-6">
          <form onSubmit={handleSavePin} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">PIN Kunci Sesi Pribadi</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Lindungi sesi profil Anda dengan PIN 4–6 digit saat meninggalkan perangkat
                </p>
              </div>
              <span
                className={`text-xs font-semibold ${
                  currentProfile?.pinEnabled ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {currentProfile?.pinEnabled ? 'Aktif' : 'Nonaktif'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {currentProfile?.pinEnabled ? 'PIN Baru (4–6 digit)' : 'Buat PIN (4–6 digit)'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinNew}
                  onChange={(e) => setPinNew(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••••"
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Konfirmasi PIN</label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
                  placeholder="••••••"
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {currentProfile?.pinEnabled ? 'Perbarui PIN' : 'Aktifkan PIN'}
              </button>
              {currentProfile?.pinEnabled && (
                <>
                  <button
                    type="button"
                    onClick={() => void lockSession()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Kunci Sesi Sekarang
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setPinError(null);
                      setProfileNotice(null);
                      const res = await disablePersonalPin();
                      if (!res.ok) {
                        setPinError(res.error || 'Gagal menonaktifkan PIN keamanan.');
                        return;
                      }
                      setProfileNotice('PIN keamanan profil pribadi telah dinonaktifkan.');
                    }}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70"
                  >
                    Nonaktifkan PIN
                  </button>
                </>
              )}
            </div>
          </form>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Modul yang Diizinkan pada Akun Anda</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MODULE_DEFINITIONS.filter((mod) =>
                currentProfile?.role === 'pembeli'
                  ? mod.key === 'portal_pembeli'
                  : mod.key !== 'portal_pembeli'
              ).map((mod) => {
                const isRestrictedRole =
                  currentProfile?.role === 'teknisi' || currentProfile?.role === 'programmer';
                const allowed =
                  ((isMainAdmin || currentProfile?.role === 'admin') && mod.key !== 'portal_pembeli') ||
                  (isRestrictedRole
                    ? mod.key === 'master_data' || mod.key === 'maintenance'
                    : currentProfile?.allowedModules.includes(mod.key));
                return (
                  <div
                    key={mod.key}
                    className={`px-3 py-2 rounded-lg border text-xs flex items-center justify-between ${
                      allowed
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <span className="font-medium">{mod.label}</span>
                    <span>{allowed ? 'Diizinkan' : 'Terkunci'}</span>
                  </div>
                );
              })}
              <div className="px-3 py-2 rounded-lg border text-xs flex items-center justify-between bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 sm:col-span-2">
                <span className="font-medium">Profile &amp; Keamanan Pribadi</span>
                <span>Selalu Diizinkan</span>
              </div>
            </div>
          </div>

          <PWAInstallButton variant="card" />

          <DeleteProfileSection />
        </div>
      </div>
    </div>
  );
};
