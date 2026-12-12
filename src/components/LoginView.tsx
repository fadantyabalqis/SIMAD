import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSimad } from '../context/SimadContext';
import { usePortalOrders } from '../context/PortalOrderContext';
import { getDesaCode } from '../utils/invoiceCode';
import { purgeAllBrowserCaches } from '../utils/cacheManager';
import type { UserRole } from '../types/simad';
import { PromoBannerBackdrop } from './PromoBannerBackdrop';
import { ThemeToggleButton } from './ThemeToggleButton';

interface LoginViewProps {
  onOpenPortal?: () => void;
  initialTab?: 'login' | 'register';
  initialAccountType?: 'pembeli' | 'staf';
}

export const LoginView: React.FC<LoginViewProps> = ({
  onOpenPortal,
  initialTab = 'login',
  initialAccountType = 'pembeli',
}) => {
  const {
    currentProfile,
    authError,
    deletedAccountNotice,
    isPinUnlocked,
    registeredUsers,
    loginWithCredentials,
    registerDemoAccount,
    logoutToLogin,
    unlockWithPin,
    clearAuthError,
    clearDeletedAccountNotice,
    resetAuthAccounts,
  } = useAuth();
  const { desaList, promoList, resetAllData } = useSimad();
  const { resetPortalOrders } = usePortalOrders();
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);
  const activePromos = React.useMemo(
    () => promoList.filter((p) => p.status === 'aktif'),
    [promoList]
  );

  const [tab, setTab] = useState<'login' | 'register'>(initialTab);
  const [username, setUsername] = useState(() => (deletedAccountNotice ? '' : registeredUsers[0]?.username ?? ''));
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const didInitialPrefillRef = useRef(Boolean(registeredUsers[0]?.username && !deletedAccountNotice));

  React.useEffect(() => {
    if (deletedAccountNotice) {
      setUsername('');
      setPassword('');
      didInitialPrefillRef.current = true;
    } else if (!didInitialPrefillRef.current && registeredUsers[0]?.username) {
      setUsername((prev) => prev || registeredUsers[0].username);
      didInitialPrefillRef.current = true;
    }
  }, [deletedAccountNotice, registeredUsers]);

  const [regName, setRegName] = useState('');
  const [regUser, setRegUser] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPass, setRegPass] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [regAccountType, setRegAccountType] = useState<'pembeli' | 'staf'>(initialAccountType);
  const [regDesaId, setRegDesaId] = useState<string>(desaList[0] ? String(desaList[0].id) : 'none');
  const [regStaffRole, setRegStaffRole] = useState<Exclude<UserRole, 'admin' | 'pembeli'>>('teknisi');
  const [regError, setRegError] = useState<string | null>(null);

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  React.useEffect(() => {
    setRegAccountType(initialAccountType);
  }, [initialAccountType]);

  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const passwordInputRef = useRef<HTMLInputElement>(null);

  // Case 1: Logged in, active, but personal PIN lock is active
  if (currentProfile && currentProfile.status === 'aktif' && currentProfile.pinEnabled && !isPinUnlocked) {
    const handleUnlock = async (e: React.FormEvent) => {
      e.preventDefault();
      if (isSubmitting) return;
      if (pinInput.trim().length < 4) {
        setPinError('Masukkan 4–6 digit PIN keamanan profil Anda.');
        return;
      }
      setIsSubmitting(true);
      try {
        const ok = await unlockWithPin(pinInput.trim());
        if (!ok) {
          setPinError('PIN tidak sesuai. Silakan coba lagi atau pindah ke profil lain.');
          setPinInput('');
        } else {
          setPinError(null);
          setPinInput('');
        }
      } finally {
        setIsSubmitting(false);
      }
    };

    return (
      <div className="relative min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6 transition-colors duration-200">
        <div className="fixed top-4 right-4 z-30">
          <ThemeToggleButton variant="floating" />
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 w-full max-w-md space-y-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">Verifikasi PIN Profil</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {currentProfile.namaLengkap} (@{currentProfile.username})
              </p>
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300">
            Profil ini dilindungi PIN keamanan pribadi. Masukkan PIN Anda untuk membuka sesi kerja SIMAD.
            {currentProfile.username === 'teknisi1' && (
              <span className="block mt-1 text-xs text-blue-700 dark:text-blue-400 font-medium">
                PIN bawaan demo untuk teknisi1: <span className="font-mono">1234</span>
              </span>
            )}
          </p>

          {pinError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{pinError}</span>
            </div>
          )}

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">PIN Keamanan (4–6 digit)</label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="••••••"
                className="w-full px-4 py-3 text-center text-xl tracking-[0.4em] font-mono-tabular bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700"
            >
              <KeyRound className="w-4 h-4" />
              Buka Sesi SIMAD
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="capitalize">Role: {currentProfile.role}</span>
            <button
              type="button"
              onClick={() => void logoutToLogin()}
              className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 font-medium"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout / Kembali ke Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Logged in, awaiting Admin Utama approval or suspended
  if (currentProfile && currentProfile.status !== 'aktif') {
    const isPending = currentProfile.status === 'pending';
    return (
      <div className="relative min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 sm:p-6 transition-colors duration-200">
        <div className="fixed top-4 right-4 z-30">
          <ThemeToggleButton variant="floating" />
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 w-full max-w-lg space-y-6 shadow-sm">
          <div className="flex items-start gap-4">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                isPending
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
              }`}
            >
              {isPending ? <Clock className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isPending ? 'Menunggu Persetujuan Admin Utama' : 'Akses Akun Dinonaktifkan'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                {isPending
                  ? 'Akun Anda sudah terdaftar. Untuk mengaktifkan akun dan mengatur modul akses, login sebagai Admin Utama (admin) lalu buka Manajemen → User & Hak Akses.'
                  : 'Akun Anda sedang dinonaktifkan oleh Admin Utama.'}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl p-4 space-y-2 text-sm">
            <div className="flex justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400">Nama Profil</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{currentProfile.namaLengkap}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400">Username</span>
              <span className="font-mono text-xs text-slate-800 dark:text-slate-200">@{currentProfile.username}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400">Status Akses</span>
              <span className={`font-semibold capitalize ${isPending ? 'text-amber-700 dark:text-amber-400' : 'text-rose-700 dark:text-rose-400'}`}>
                {currentProfile.status}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logoutToLogin()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700"
          >
            <LogOut className="w-4 h-4" />
            Logout &amp; Kembali ke Halaman Login
          </button>
        </div>
      </div>
    );
  }

  // Case 3: Standard Demo Login & Registration Page
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await loginWithCredentials(username, password);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setRegError(null);
    if (regPass !== regConfirm) {
      setRegError('Konfirmasi password tidak cocok.');
      return;
    }
    const matchedDesa =
      regAccountType === 'pembeli' && regDesaId !== 'none'
        ? desaList.find((d) => d.id === Number(regDesaId))
        : undefined;
    setIsSubmitting(true);
    try {
      const res = await registerDemoAccount({
        namaLengkap: regName,
        username: regUser,
        email: regEmail,
        noHp: regPhone,
        password: regPass,
        role: regAccountType === 'pembeli' ? 'pembeli' : regStaffRole,
        ...(matchedDesa ? { desaId: matchedDesa.id, desaName: matchedDesa.nama_desa } : {}),
      });
      if (!res.ok) {
        setRegError(res.error || 'Gagal mendaftar akun.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectDemoUser = (u: string) => {
    clearAuthError();
    setTab('login');
    setUsername(u);
    setPassword('');
    setTimeout(() => passwordInputRef.current?.focus(), 20);
  };

  return (
    <div className="relative min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-8 transition-colors duration-200">
      <div className="w-full max-w-5xl flex justify-end mb-3">
        <ThemeToggleButton variant="floating" />
      </div>
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {/* Left Info Column */}
        <div className="lg:col-span-5 bg-slate-900 dark:bg-slate-950/90 dark:border-r dark:border-slate-800 text-white p-7 sm:p-9 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                SM
              </div>
              <div>
                <div className="text-lg font-bold tracking-tight">SIMAD Desa Online</div>
                <div className="text-xs text-slate-400">Mode Demo Multi-Profil · Banjarnegara</div>
              </div>
            </div>

            <div>
              <h1 className="text-2xl font-bold leading-snug text-white">
                Login Pengguna &amp; Keamanan Profil Pengelola
              </h1>
              <p className="text-sm text-slate-300 mt-3 leading-relaxed">
                Setiap pengelola masuk menggunakan username dan password profilnya sendiri. Saat berpindah ke user pengelola lain, sistem akan mengarahkan kembali ke halaman login ini.
              </p>
            </div>
          </div>

          <div className="space-y-3.5 pt-6 border-t border-slate-800 text-xs text-slate-300">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <span>Password unik per profil (dapat diubah langsung oleh masing-masing pengguna).</span>
            </div>
            <div className="flex items-start gap-2.5">
              <KeyRound className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>PIN keamanan sesi pribadi opsional 4–6 digit per profil pengelola.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <UserCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>Admin Utama mengatur status aktif, role, dan modul yang dapat diakses setiap user.</span>
            </div>

            {activePromos.length > 0 && (
              <div className="pt-2 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    Promo Resmi Admin
                  </span>
                  <span>{activePromos.length} Aktif</span>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {activePromos.map((promo) => (
                    <div
                      key={promo.id}
                      className="relative overflow-hidden rounded-xl border border-slate-700/90 min-h-[84px] p-3.5 flex items-center justify-between gap-3"
                    >
                      <PromoBannerBackdrop src={promo.gambar_url} variant="compact" />
                      <div className="relative z-10 min-w-0 flex-1">
                        <div className="text-[11px] text-amber-200 font-medium truncate">
                          {promo.periode} · {promo.target_layanan}
                        </div>
                        <div className="text-xs font-bold text-white mt-0.5 leading-snug">
                          {promo.judul}
                        </div>
                        <div className="text-[11px] text-slate-100/90 line-clamp-2 mt-0.5">
                          {promo.subjudul}
                        </div>
                      </div>
                      <span className="relative z-10 px-2 py-0.5 rounded bg-blue-600 text-white text-xs font-bold font-mono-tabular shadow-xs shrink-0">
                        -{promo.diskon_persen}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {onOpenPortal && (
              <div className="pt-3">
                <button
                  type="button"
                  onClick={onOpenPortal}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 border border-slate-700 text-white hover:bg-slate-700 transition-colors min-h-[40px]"
                >
                  <ShoppingBag className="w-4 h-4 text-blue-400" />
                  Lihat Katalog Produk &amp; Layanan Desa (Publik)
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Form & Demo Accounts Column */}
        <div className="lg:col-span-7 p-6 sm:p-9 space-y-6">
          {deletedAccountNotice && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-4 py-3 flex items-start justify-between gap-3 text-emerald-950 dark:text-emerald-200"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <div className="font-semibold">Profil Berhasil Dihapus</div>
                  <p className="mt-0.5 text-emerald-900 dark:text-emerald-300">{deletedAccountNotice}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={clearDeletedAccountNotice}
                aria-label="Tutup pemberitahuan"
                className="p-1 rounded-md text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit">
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setTab('login');
                try {
                  window.history.replaceState({ simadGuest: true, view: 'login' }, '', '/login');
                } catch {
                  // ignore
                }
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'login'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Masuk Akun
            </button>
            <button
              type="button"
              onClick={() => {
                setRegError(null);
                setTab('register');
                try {
                  window.history.replaceState({ simadGuest: true, view: 'register' }, '', '/register');
                } catch {
                  // ignore
                }
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                tab === 'register'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Daftar Akun
            </button>
          </div>

          {tab === 'login' ? (
            <>
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {authError && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{authError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Username atau Email</label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Contoh: admin"
                      className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password Profil</label>
                    <div className="relative">
                      <input
                        ref={passwordInputRef}
                        type={showPass ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Masukkan password..."
                        className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
                        aria-label="Tampilkan password"
                      >
                        {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
                >
                  <LogIn className="w-4 h-4" />
                  {isSubmitting ? 'Memverifikasi Sesi...' : 'Masuk ke Sistem SIMAD'}
                </button>
              </form>

              {/* Demo Accounts Reference */}
              <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Daftar Profil Pengelola Demo (Klik untuk isi username)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{registeredUsers.length} akun terdaftar</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[210px] overflow-y-auto pr-1">
                  {registeredUsers.map((u) => {
                    const selected = username.trim().toLowerCase() === u.username.toLowerCase();
                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => selectDemoUser(u.username)}
                        className={`text-left p-2.5 rounded-lg border transition-colors ${
                          selected
                            ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-100/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{u.namaLengkap}</span>
                          <span className="text-[10px] font-semibold uppercase text-blue-700 dark:text-blue-400 shrink-0">
                            {u.isMainAdmin ? 'Admin Utama' : u.role}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          <span>@{u.username}</span>
                          <span>
                            {u.demoPasswordHint ? `pw: ${u.demoPasswordHint}` : 'pw: kustom'}
                            {u.pinEnabled ? ' · PIN' : ''}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Ingin uji coba dari nol tanpa riwayat transaksi/pesanan lama?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      purgeAllBrowserCaches();
                      resetAllData();
                      resetPortalOrders();
                      void resetAuthAccounts(true);
                      setPassword('');
                      setCacheNotice(
                        'Cache seluruh halaman, keranjang, transaksi, dan sesi semua pengguna berhasil dibersihkan.'
                      );
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Bersihkan Cache &amp; Reset Uji Coba
                  </button>
                </div>
                {cacheNotice && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                    {cacheNotice}
                  </div>
                )}
              </div>
            </>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              {regError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{regError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Nama staf..."
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Username</label>
                  <input
                    type="text"
                    required
                    value={regUser}
                    onChange={(e) => setRegUser(e.target.value)}
                    placeholder="Contoh: staf_baru"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="staf@clasnet.id"
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">No. HP</label>
                  <input
                    type="text"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="0812..."
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={regPass}
                    onChange={(e) => setRegPass(e.target.value)}
                    placeholder="Min. 4 karakter"
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Konfirmasi Password</label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={regConfirm}
                    onChange={(e) => setRegConfirm(e.target.value)}
                    placeholder="Ulangi password"
                    className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Jenis Akun</label>
                  <select
                    value={regAccountType}
                    onChange={(e) => setRegAccountType(e.target.value as 'pembeli' | 'staf')}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="pembeli">Pembeli / Perwakilan Desa (Langsung Aktif)</option>
                    <option value="staf">Staf Pengelola Internal (Perlu Approval Admin)</option>
                  </select>
                </div>
                {regAccountType === 'pembeli' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Desa / Instansi Pemesan</label>
                    <select
                      value={regDesaId}
                      onChange={(e) => setRegDesaId(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      {desaList.map((d) => (
                        <option key={d.id} value={String(d.id)}>
                          {getDesaCode(d.nama_desa, d.id)} · {d.nama_desa}
                        </option>
                      ))}
                      <option value="none">Akun Pribadi (Hanya Pesanan Sendiri)</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Peran Staf yang Diajukan</label>
                    <select
                      value={regStaffRole}
                      onChange={(e) =>
                        setRegStaffRole(e.target.value as Exclude<UserRole, 'admin' | 'pembeli'>)
                      }
                      className="w-full px-3.5 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                    >
                      <option value="teknisi">Teknisi Lapangan</option>
                      <option value="programmer">Programmer SID</option>
                      <option value="akunting">Akunting</option>
                    </select>
                  </div>
                )}
              </div>

              <div
                className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                  regAccountType === 'pembeli'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                }`}
              >
                {regAccountType === 'pembeli' ? (
                  <ShoppingBag className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>
                  {regAccountType === 'pembeli' ? (
                    <>
                      Akun <span className="font-semibold">Pembeli / Desa</span> langsung aktif setelah didaftarkan
                      untuk memesan lewat <span className="font-semibold">Katalog</span>, mengisi{' '}
                      <span className="font-semibold">Keranjang Pesanan</span>, dan memantau status di{' '}
                      <span className="font-semibold">Pesanan Saya</span>.
                    </>
                  ) : (
                    <>
                      Pendaftaran <span className="font-semibold">Staf Internal</span> berstatus{' '}
                      <span className="font-semibold">Pending</span> sampai Admin Utama mengaktifkan akun dan
                      menetapkan hak akses modulnya.
                    </>
                  )}
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                {isSubmitting
                  ? 'Mendaftarkan Akun...'
                  : regAccountType === 'pembeli'
                    ? 'Daftarkan Akun Pembeli'
                    : 'Ajukan Akun Staf Internal'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
