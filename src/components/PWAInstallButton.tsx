import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  MoreVertical,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { DevicePlatform, useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'floating' | 'navbar' | 'login' | 'card';
  className?: string;
}

const PLATFORM_TABS: { id: DevicePlatform; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'desktop', label: 'PC / Laptop', icon: Laptop },
  { id: 'android', label: 'Android', icon: Smartphone },
  { id: 'ios', label: 'iPhone / iPad', icon: Smartphone },
];

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'floating',
  className = '',
}) => {
  const { isInstallable, isInstalled, platform, browserLabel, isEmbedded, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<DevicePlatform>(platform);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    setActiveTab(platform);
  }, [platform]);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  // Hide install trigger when running in standalone (installed) mode
  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-slate-100">Aplikasi sudah terinstal.</span>{' '}
            Anda sedang membuka SIMAD Desa Online dalam mode aplikasi mandiri (standalone).
          </div>
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      setInstalling(true);
      const outcome = await install();
      setInstalling(false);
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const deviceShortHint =
    platform === 'ios'
      ? 'Buka menu Bagikan di Safari lalu pilih Tambahkan ke Layar Utama.'
      : platform === 'android'
        ? isInstallable
          ? 'Pasang langsung ke layar utama Android untuk akses lebih cepat.'
          : 'Buka menu titik tiga di browser Android lalu pilih Instal aplikasi / Tambahkan ke layar utama.'
        : isInstallable
          ? `Pasang sebagai aplikasi desktop langsung melalui ${browserLabel}.`
          : `Klik ikon instal di bilah alamat ${browserLabel} atau buka panduan langkah singkat.`;

  return (
    <>
      {variant === 'floating' ? (
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleClick()}
          aria-label="Instal aplikasi SIMAD Desa Online"
          title="Instal SIMAD Desa Online di perangkat ini"
          className={`fixed bottom-5 right-5 z-[1100] inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-full bg-blue-600 text-white text-xs font-semibold shadow-lg shadow-slate-900/20 border border-blue-500/80 hover:bg-blue-700 active:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 print:hidden ${className}`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">
            {installing ? 'Memasang...' : 'Instal Aplikasi'}
          </span>
          <span className="sm:hidden">{installing ? 'Memasang...' : 'Instal'}</span>
        </button>
      ) : variant === 'card' ? (
        <div className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${className}`}>
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Instal Aplikasi (PWA)</h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{deviceShortHint}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleClick()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
            >
              <Download className="w-4 h-4 shrink-0" />
              {installing ? 'Membuka...' : 'Instal Aplikasi'}
            </button>
          </div>
        </div>
      ) : variant === 'login' ? (
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleClick()}
          className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-blue-600/20 border border-blue-400/40 text-blue-100 hover:bg-blue-600/30 disabled:opacity-60 transition-colors whitespace-nowrap min-h-[40px] ${className}`}
        >
          <Download className="w-4 h-4 text-blue-300 shrink-0" />
          {installing ? 'Menyiapkan instalasi...' : 'Instal Aplikasi di Perangkat Ini'}
        </button>
      ) : (
        <button
          type="button"
          disabled={installing}
          onClick={() => void handleClick()}
          title="Instal SIMAD Desa Online di perangkat ini"
          className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
            isInstallable
              ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700'
              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
          } ${className}`}
        >
          <Download className={`w-3.5 h-3.5 shrink-0 ${isInstallable ? 'text-white' : 'text-blue-600 dark:text-blue-400'}`} />
          <span className="hidden md:inline">{installing ? 'Memasang...' : 'Instal Aplikasi'}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-[1200] flex items-center justify-center bg-slate-900/55 dark:bg-slate-950/75 backdrop-blur-[1px] p-4"
          onClick={() => setShowGuide(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/pwa-192x192.png"
                  alt="Ikon SIMAD Desa Online"
                  className="w-10 h-10 rounded-xl shrink-0 border border-slate-200 dark:border-slate-700"
                />
                <div className="min-w-0">
                  <h3 id="pwa-guide-title" className="text-base font-bold text-slate-900 dark:text-slate-100 leading-tight">
                    Instal SIMAD Desa Online
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Akses cepat layar penuh di PC, laptop, tablet, atau HP
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan instalasi"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {isEmbedded && (
                <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-300 leading-relaxed">
                  Halaman ini sedang dibuka di dalam pratinjau/frame. Buka alamat aplikasi langsung di tab browser penuh agar tombol instal otomatis dari browser dapat muncul.
                </div>
              )}

              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {PLATFORM_TABS.map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {activeTab === 'desktop' && (
                <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300 list-decimal pl-5 leading-relaxed">
                  <li>
                    Buka aplikasi menggunakan <strong>Google Chrome</strong> atau <strong>Microsoft Edge</strong> di PC/laptop Anda.
                  </li>
                  <li>
                    Klik ikon <strong>Instal (layar dengan panah ke bawah)</strong> di sisi kanan bilah alamat browser.
                  </li>
                  <li>
                    Atau buka menu kanan atas browser, pilih <strong>Simpan dan bagikan</strong> (atau <strong>Aplikasi</strong>) lalu klik <strong>Instal SIMAD Desa Online</strong>.
                  </li>
                </ol>
              )}

              {activeTab === 'android' && (
                <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300 list-decimal pl-5 leading-relaxed">
                  <li>
                    Buka aplikasi di <strong>Google Chrome</strong> atau <strong>Edge</strong> pada HP/tablet Android.
                  </li>
                  <li>
                    Ketuk menu <MoreVertical className="inline w-4 h-4 text-slate-600 dark:text-slate-300 align-text-bottom" /> (titik tiga) di pojok kanan atas browser.
                  </li>
                  <li>
                    Pilih <strong>Instal aplikasi</strong> atau <strong>Tambahkan ke layar utama</strong>, lalu ketuk <strong>Instal</strong>.
                  </li>
                </ol>
              )}

              {activeTab === 'ios' && (
                <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300 list-decimal pl-5 leading-relaxed">
                  <li>
                    Pastikan halaman ini dibuka melalui browser <strong>Safari</strong> di iPhone atau iPad.
                  </li>
                  <li>
                    Ketuk tombol <strong>Bagikan</strong> <Share className="inline w-4 h-4 text-blue-600 dark:text-blue-400 align-text-bottom" /> di bilah bawah (atau atas di iPad).
                  </li>
                  <li>
                    Gulir daftar menu ke bawah lalu ketuk <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>, kemudian ketuk <strong>Tambah</strong>.
                  </li>
                </ol>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors min-h-[40px]"
                >
                  Tutup
                </button>
                {isInstallable && (
                  <button
                    type="button"
                    onClick={async () => {
                      setShowGuide(false);
                      await install();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors min-h-[40px]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Instal Sekarang
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 sm:bottom-5 left-4 right-4 sm:right-auto z-[1090] inline-flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950 px-3.5 py-2 text-xs font-semibold text-amber-950 dark:text-amber-200 shadow-md print:hidden"
    >
      <WifiOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
      <span>Mode offline — menampilkan tampilan &amp; data yang tersimpan di perangkat.</span>
    </div>
  );
};
