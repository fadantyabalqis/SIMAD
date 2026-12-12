import React, { useEffect, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePortalOrders } from '../context/PortalOrderContext';

const CONFIRM_KEYWORD = 'HAPUS';

export const DeleteProfileSection: React.FC = () => {
  const { currentProfile, deleteOwnProfile } = useAuth();
  const { clearCart } = usePortalOrders();

  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pin, setPin] = useState('');
  const [confirmWord, setConfirmWord] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const resetModal = () => {
    setPassword('');
    setShowPassword(false);
    setPin('');
    setConfirmWord('');
    setAcknowledged(false);
    setError(null);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resetModal();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!currentProfile) return null;

  const requiresPin = Boolean(currentProfile.pinEnabled);
  const isKeywordMatch = confirmWord.trim().toUpperCase() === CONFIRM_KEYWORD;
  const canSubmit =
    password.length > 0 &&
    (!requiresPin || pin.trim().length >= 4) &&
    isKeywordMatch &&
    acknowledged;

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDeleting) return;
    setError(null);
    if (!isKeywordMatch) {
      setError(`Ketik kata "${CONFIRM_KEYWORD}" untuk melanjutkan penghapusan profil.`);
      return;
    }
    if (!acknowledged) {
      setError('Centang kotak persetujuan terlebih dahulu.');
      return;
    }
    const uid = currentProfile.uid;
    setIsDeleting(true);
    try {
      const result = await deleteOwnProfile({ password, pin: requiresPin ? pin : undefined });
      if (!result.ok) {
        setError(result.error || 'Gagal menghapus profil. Periksa kembali konfirmasi Anda.');
        return;
      }
      clearCart(uid);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <section className="bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/70 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-2 text-rose-800 dark:text-rose-400">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <h2 className="text-base font-semibold">Hapus Profil</h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-2xl">
              Menghapus profil bersifat <strong className="text-rose-800 dark:text-rose-300">permanen</strong> dan bukan
              sekadar logout. Data akun (<span className="font-mono">@{currentProfile.username}</span>),
              kredensial login, PIN keamanan, serta seluruh sesi aktif di browser ini akan dihapus dan
              diakhiri secara menyeluruh.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px] sm:min-h-[40px] w-full sm:w-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            Hapus Profil
          </button>
        </div>
      </section>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 dark:bg-slate-950/75 backdrop-blur-[1px] p-3 sm:p-4"
          onClick={resetModal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-profile-modal-title"
        >
          <div
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-rose-200/80 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/40 flex items-start justify-between gap-3 sticky top-0 z-10">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="delete-profile-modal-title"
                    className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug"
                  >
                    Konfirmasi Penghapusan Profil Permanen
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                    {currentProfile.namaLengkap} · @{currentProfile.username} ·{' '}
                    <span className="capitalize">{currentProfile.role}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetModal}
                aria-label="Batalkan dan tutup dialog"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-white/80 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-5 sm:p-6 space-y-4">
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 text-xs text-rose-950 dark:text-rose-200 space-y-1.5 leading-relaxed">
                <p className="font-semibold">
                  Apakah Anda benar-benar yakin ingin menghapus profil ini?
                </p>
                <ul className="list-disc pl-4 space-y-1 text-rose-900 dark:text-rose-300">
                  <li>Data profil, password, PIN, dan catatan aktivitas pribadi akan dihapus permanen.</li>
                  <li>Seluruh sesi login, cookie, penyimpanan sesi, dan cache aplikasi akan dibersihkan (bukan sekadar logout).</li>
                  <li>Anda akan langsung keluar ke halaman login dan tidak dapat masuk kembali dengan akun ini.</li>
                </ul>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-300"
                >
                  {error}
                </div>
              )}

              <div>
                <label
                  htmlFor="del-profile-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Masukkan Password Saat Ini
                </label>
                <div className="relative">
                  <input
                    id="del-profile-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError(null);
                    }}
                    placeholder="Password akun Anda"
                    className="w-full px-3 py-2.5 pr-10 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {requiresPin && (
                <div>
                  <label
                    htmlFor="del-profile-pin"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Masukkan PIN Keamanan Profil (4–6 digit)
                  </label>
                  <input
                    id="del-profile-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value.replace(/\D/g, ''));
                      setError(null);
                    }}
                    placeholder="••••••"
                    className="w-full px-3 py-2.5 text-sm font-mono-tabular bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="del-profile-keyword"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Ketik <span className="font-mono font-bold text-rose-700 dark:text-rose-400">{CONFIRM_KEYWORD}</span> untuk
                  konfirmasi
                </label>
                <input
                  id="del-profile-keyword"
                  type="text"
                  autoComplete="off"
                  required
                  value={confirmWord}
                  onChange={(e) => {
                    setConfirmWord(e.target.value);
                    setError(null);
                  }}
                  placeholder={CONFIRM_KEYWORD}
                  className="w-full px-3 py-2.5 text-sm font-mono uppercase bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-lg placeholder:text-slate-400 dark:placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  onChange={(e) => {
                    setAcknowledged(e.target.checked);
                    setError(null);
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-rose-600 focus:ring-rose-600 shrink-0"
                />
                <span className="leading-relaxed">
                  Saya memahami bahwa penghapusan profil ini bersifat permanen (bukan sekadar logout)
                  dan seluruh sesi login saya akan berakhir segera.
                </span>
              </label>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={resetModal}
                  className="px-4 py-2.5 rounded-lg text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors min-h-[44px] sm:min-h-[40px]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!canSubmit || isDeleting}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-45 disabled:cursor-not-allowed transition-colors min-h-[44px] sm:min-h-[40px]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {isDeleting ? 'Menghapus...' : 'Ya, Hapus Profil Permanen'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
