import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SimadProvider } from './context/SimadContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PortalOrderProvider } from './context/PortalOrderContext';
import { ThemeProvider } from './context/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { PortalKatalogView } from './components/PortalKatalogView';
import { AppShell } from './components/AppShell';
import { NavRoute } from './types/simad';
import { DashboardViews } from './components/views/DashboardViews';
import { TransaksiViews } from './components/views/TransaksiViews';
import { PesananOnlineView } from './components/views/PesananOnlineView';
import { KeuanganViews } from './components/views/KeuanganViews';
import { MasterDataViews } from './components/views/MasterDataViews';
import { MaintenanceViews } from './components/views/MaintenanceViews';
import { StaffPaymentHistoryView } from './components/views/StaffPaymentHistoryView';
import { ManajemenViews } from './components/views/ManajemenViews';
import { PembeliViews } from './components/views/PembeliViews';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  type AuthHistoryState,
  isPreAuthPathname,
  normalizePathname,
  parseRouteFromPathname,
} from './utils/authSessionClient';
import { Loader2, ShieldAlert } from 'lucide-react';

const ROUTE_META: Record<NavRoute, { title: string; breadcrumb: string }> = {
  dashboard: { title: 'Dashboard Admin', breadcrumb: 'Dashboard' },
  'pembelian-statistik': { title: 'Statistik Pembelian', breadcrumb: 'Dashboard / Statistik Pembelian' },
  'transaksi-dashboard': { title: 'Statistik Penjualan', breadcrumb: 'Dashboard / Statistik Penjualan' },
  'pesanan-online': { title: 'Pesanan Online Masuk', breadcrumb: 'Transaksi / Pesanan Online Masuk' },
  'katalog-pembeli': { title: 'Katalog Produk & Layanan', breadcrumb: 'Portal Pembeli / Katalog' },
  'keranjang-pembeli': { title: 'Keranjang Pesanan Desa', breadcrumb: 'Portal Pembeli / Keranjang' },
  'transfer-pembayaran': { title: 'Transfer Pembayaran', breadcrumb: 'Portal Pembeli / Transfer Pembayaran' },
  'pesanan-saya': { title: 'Pesanan Saya', breadcrumb: 'Portal Pembeli / Pesanan Saya' },
  'lacak-pengiriman': { title: 'Lacak Pengiriman Pesanan', breadcrumb: 'Portal Pembeli / Lacak Pengiriman' },
  transaksi: { title: 'Penjualan Produk', breadcrumb: 'Transaksi / Penjualan' },
  pembelian: { title: 'Pembelian Produk', breadcrumb: 'Transaksi / Pembelian' },
  piutang: { title: 'Hutang Piutang', breadcrumb: 'Transaksi / Piutang' },
  penerimaan: { title: 'Penerimaan Barang', breadcrumb: 'Transaksi / Penerimaan' },
  bank: { title: 'Manajemen Bank', breadcrumb: 'Keuangan / Bank' },
  'saldo-bank': { title: 'Saldo Bank & Mutasi Kas', breadcrumb: 'Keuangan / Saldo Bank' },
  produk: { title: 'Manajemen Produk', breadcrumb: 'Master Data / Produk' },
  kategori: { title: 'Kategori Produk', breadcrumb: 'Master Data / Kategori' },
  'stock-opname': { title: 'Stock Opname', breadcrumb: 'Master Data / Stock Opname' },
  vendor: { title: 'Manajemen Vendor', breadcrumb: 'Master Data / Vendor' },
  layanan: { title: 'Layanan Desa', breadcrumb: 'Master Data / Layanan' },
  desa: { title: 'Manajemen Data Desa', breadcrumb: 'Master Data / Data Desa' },
  'peta-desa': { title: 'Peta Penyebaran Desa', breadcrumb: 'Master Data / Peta Desa' },
  'tracking-desa': { title: 'Tracking Website Desa', breadcrumb: 'Master Data / Tracking Desa' },
  peralatan: { title: 'Manajemen Peralatan', breadcrumb: 'Master Data / Peralatan' },
  biaya: { title: 'Manajemen Biaya Operasional', breadcrumb: 'Master Data / Biaya' },
  'website-desa': { title: 'Website Desa', breadcrumb: 'Master Data / Website Desa' },
  'website-maintenance': { title: 'Website Maintenance', breadcrumb: 'Maintenance / Website' },
  jadwal: { title: 'Jadwal Kunjungan', breadcrumb: 'Maintenance / Jadwal Kunjungan' },
  'pembayaran-riwayat': {
    title: 'Pembayaran & Riwayat',
    breadcrumb: 'Maintenance / Pembayaran & Riwayat',
  },
  user: { title: 'Manajemen User & Hak Akses', breadcrumb: 'Manajemen / User & Hak Akses' },
  'promo-banner': { title: 'Manajemen Promo Banner', breadcrumb: 'Manajemen / Promo Banner' },
  laporan: { title: 'Laporan Terpadu', breadcrumb: 'Manajemen / Laporan' },
  backup: { title: 'Backup & Restore Database', breadcrumb: 'Manajemen / Backup & Restore' },
  profile: { title: 'Profile & Keamanan Pribadi', breadcrumb: 'Manajemen / Profile' },
};

type AuthPhase = 'checking' | 'guest' | 'status_blocked' | 'pin_locked' | 'authenticated';

function SimadRouter() {
  const {
    currentProfile,
    isPinUnlocked,
    isSessionChecking,
    activeSessionId,
    canAccessRoute,
    getDefaultRoute,
    verifyServerSession,
  } = useAuth();

  const [route, setRoute] = useState<NavRoute>(() => {
    const fromPath = parseRouteFromPathname(window.location.pathname);
    return fromPath ?? 'dashboard';
  });
  const [initialTrackOrderId, setInitialTrackOrderId] = useState<number | null>(null);
  const [initialMaintDesaId, setInitialMaintDesaId] = useState<number | null>(null);
  const [showPublicPortal, setShowPublicPortal] = useState<boolean>(
    () => normalizePathname(window.location.pathname) === '/portal'
  );
  const [loginInitialTab, setLoginInitialTab] = useState<'login' | 'register'>(() =>
    normalizePathname(window.location.pathname) === '/register' ? 'register' : 'login'
  );

  const authPhase: AuthPhase = isSessionChecking
    ? 'checking'
    : !currentProfile
      ? 'guest'
      : currentProfile.status !== 'aktif'
        ? 'status_blocked'
        : currentProfile.pinEnabled && !isPinUnlocked
          ? 'pin_locked'
          : 'authenticated';

  const prevPhaseRef = useRef<AuthPhase>('checking');
  const currentSafeRouteRef = useRef<NavRoute>(route);

  useEffect(() => {
    currentSafeRouteRef.current = route;
  }, [route]);

  const navigateTo = useCallback(
    (nextRoute: NavRoute) => {
      if (authPhase !== 'authenticated') return;
      const targetRoute = canAccessRoute(nextRoute) ? nextRoute : getDefaultRoute();
      setRoute(targetRoute);
      currentSafeRouteRef.current = targetRoute;
      const targetPath = `/${targetRoute}`;
      const state: AuthHistoryState = {
        simadAuth: true,
        sessionId: activeSessionId ?? undefined,
        route: targetRoute,
      };
      try {
        if (normalizePathname(window.location.pathname) !== targetPath) {
          window.history.pushState(state, '', targetPath);
        } else {
          window.history.replaceState(state, '', targetPath);
        }
      } catch {
        // ignore history errors
      }
    },
    [authPhase, activeSessionId, canAccessRoute, getDefaultRoute]
  );

  const handleOpenOrderTracking = (orderId: number) => {
    setInitialTrackOrderId(orderId);
    navigateTo('peta-desa');
  };

  const handleOpenWebsiteMaintenance = (desaId: number) => {
    setInitialMaintDesaId(desaId);
    navigateTo('website-maintenance');
  };

  // Enforce route + history replacement whenever auth phase or session changes
  useEffect(() => {
    if (authPhase === 'checking') return;

    const prevPhase = prevPhaseRef.current;
    prevPhaseRef.current = authPhase;

    if (authPhase === 'guest') {
      setRoute('dashboard');
      setInitialTrackOrderId(null);
      setInitialMaintDesaId(null);

      const normPath = normalizePathname(window.location.pathname);
      if (prevPhase !== 'checking' && prevPhase !== 'guest') {
        setShowPublicPortal(false);
        setLoginInitialTab('login');
        try {
          window.history.replaceState({ simadGuest: true, view: 'login' } satisfies AuthHistoryState, '', '/login');
        } catch {
          // ignore
        }
      } else if (normPath === '/portal') {
        setShowPublicPortal(true);
      } else if (normPath === '/register') {
        setShowPublicPortal(false);
        setLoginInitialTab('register');
      } else if (normPath !== '/login') {
        setShowPublicPortal(false);
        setLoginInitialTab('login');
        try {
          window.history.replaceState({ simadGuest: true, view: 'login' } satisfies AuthHistoryState, '', '/login');
        } catch {
          // ignore
        }
      }
      return;
    }

    if (authPhase === 'status_blocked') {
      setShowPublicPortal(false);
      try {
        window.history.replaceState(
          {
            simadAuth: true,
            statusBlocked: true,
            sessionId: activeSessionId ?? undefined,
          } satisfies AuthHistoryState,
          '',
          '/status-akun'
        );
      } catch {
        // ignore
      }
      return;
    }

    if (authPhase === 'pin_locked') {
      setShowPublicPortal(false);
      try {
        window.history.replaceState(
          {
            simadAuth: true,
            pinPending: true,
            sessionId: activeSessionId ?? undefined,
          } satisfies AuthHistoryState,
          '',
          '/verify-pin'
        );
      } catch {
        // ignore
      }
      return;
    }

    // authPhase === 'authenticated'
    setShowPublicPortal(false);
    const defaultRoute = getDefaultRoute();
    const pathRoute = parseRouteFromPathname(window.location.pathname);
    const historyState = window.history.state as AuthHistoryState | null;

    let targetRoute = defaultRoute;
    if (pathRoute && canAccessRoute(pathRoute)) {
      targetRoute = pathRoute;
    } else if (canAccessRoute(route) && prevPhase === 'authenticated') {
      targetRoute = route;
    }

    setRoute(targetRoute);
    currentSafeRouteRef.current = targetRoute;

    const needsReplace =
      prevPhase !== 'authenticated' ||
      isPreAuthPathname(window.location.pathname) ||
      !historyState?.simadAuth ||
      historyState.sessionId !== (activeSessionId ?? undefined) ||
      normalizePathname(window.location.pathname) !== `/${targetRoute}`;

    if (needsReplace) {
      try {
        window.history.replaceState(
          {
            simadAuth: true,
            sessionId: activeSessionId ?? undefined,
            route: targetRoute,
          } satisfies AuthHistoryState,
          '',
          `/${targetRoute}`
        );
      } catch {
        // ignore
      }
    }
  }, [authPhase, activeSessionId, route, canAccessRoute, getDefaultRoute]);

  // Global Back/Forward (popstate) and bfcache (pageshow) navigation guard
  useEffect(() => {
    if (authPhase === 'checking') return;

    const handlePopState = (event: PopStateEvent) => {
      const normPath = normalizePathname(window.location.pathname);
      const st = (event.state ?? null) as AuthHistoryState | null;

      if (authPhase === 'authenticated') {
        const pathRoute = parseRouteFromPathname(normPath);
        const isPreLoginOrForeignHistory =
          isPreAuthPathname(normPath) ||
          !st?.simadAuth ||
          st.sessionId !== (activeSessionId ?? undefined) ||
          !pathRoute;

        if (isPreLoginOrForeignHistory) {
          const fallback = canAccessRoute(currentSafeRouteRef.current)
            ? currentSafeRouteRef.current
            : getDefaultRoute();
          try {
            window.history.replaceState(
              {
                simadAuth: true,
                sessionId: activeSessionId ?? undefined,
                route: fallback,
              } satisfies AuthHistoryState,
              '',
              `/${fallback}`
            );
          } catch {
            // ignore
          }
          setShowPublicPortal(false);
          setRoute(fallback);
          void verifyServerSession({ silent: true });
          return;
        }

        const safeNext = canAccessRoute(pathRoute) ? pathRoute : getDefaultRoute();
        if (safeNext !== pathRoute) {
          try {
            window.history.replaceState(
              {
                simadAuth: true,
                sessionId: activeSessionId ?? undefined,
                route: safeNext,
              } satisfies AuthHistoryState,
              '',
              `/${safeNext}`
            );
          } catch {
            // ignore
          }
        }
        setRoute(safeNext);
        return;
      }

      if (authPhase === 'pin_locked') {
        try {
          window.history.replaceState(
            {
              simadAuth: true,
              pinPending: true,
              sessionId: activeSessionId ?? undefined,
            } satisfies AuthHistoryState,
            '',
            '/verify-pin'
          );
        } catch {
          // ignore
        }
        return;
      }

      if (authPhase === 'status_blocked') {
        try {
          window.history.replaceState(
            {
              simadAuth: true,
              statusBlocked: true,
              sessionId: activeSessionId ?? undefined,
            } satisfies AuthHistoryState,
            '',
            '/status-akun'
          );
        } catch {
          // ignore
        }
        return;
      }

      // authPhase === 'guest'
      if (normPath === '/portal') {
        setShowPublicPortal(true);
        return;
      }
      if (normPath === '/register') {
        setShowPublicPortal(false);
        setLoginInitialTab('register');
        return;
      }
      setShowPublicPortal(false);
      setLoginInitialTab('login');
      if (normPath !== '/login' || st?.simadAuth) {
        try {
          window.history.replaceState(
            { simadGuest: true, view: 'login' } satisfies AuthHistoryState,
            '',
            '/login'
          );
        } catch {
          // ignore
        }
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void verifyServerSession({ silent: true });
      }
      if (authPhase === 'authenticated' && isPreAuthPathname(window.location.pathname)) {
        const fallback = canAccessRoute(currentSafeRouteRef.current)
          ? currentSafeRouteRef.current
          : getDefaultRoute();
        try {
          window.history.replaceState(
            {
              simadAuth: true,
              sessionId: activeSessionId ?? undefined,
              route: fallback,
            } satisfies AuthHistoryState,
            '',
            `/${fallback}`
          );
        } catch {
          // ignore
        }
        setRoute(fallback);
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [authPhase, activeSessionId, canAccessRoute, getDefaultRoute, verifyServerSession]);

  if (authPhase === 'checking') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-blue-600 dark:text-blue-400" />
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Memverifikasi status sesi SIMAD...
        </p>
      </div>
    );
  }

  if (authPhase !== 'authenticated') {
    if (showPublicPortal && authPhase === 'guest') {
      return (
        <PortalKatalogView
          onGoToLogin={() => {
            setLoginInitialTab('login');
            setShowPublicPortal(false);
            try {
              window.history.pushState(
                { simadGuest: true, view: 'login' } satisfies AuthHistoryState,
                '',
                '/login'
              );
            } catch {
              // ignore
            }
          }}
          onGoToRegister={() => {
            setLoginInitialTab('register');
            setShowPublicPortal(false);
            try {
              window.history.pushState(
                { simadGuest: true, view: 'register' } satisfies AuthHistoryState,
                '',
                '/register'
              );
            } catch {
              // ignore
            }
          }}
        />
      );
    }
    return (
      <LoginView
        initialTab={loginInitialTab}
        initialAccountType="pembeli"
        onOpenPortal={
          authPhase === 'guest'
            ? () => {
                setShowPublicPortal(true);
                try {
                  window.history.pushState(
                    { simadGuest: true, view: 'portal' } satisfies AuthHistoryState,
                    '',
                    '/portal'
                  );
                } catch {
                  // ignore
                }
              }
            : undefined
        }
      />
    );
  }

  const meta = ROUTE_META[route];
  const allowed = canAccessRoute(route);

  return (
    <AppShell
      activeRoute={route}
      onNavigate={navigateTo}
      onOpenWebsiteMaintenance={handleOpenWebsiteMaintenance}
      pageTitle={meta.title}
      breadcrumb={meta.breadcrumb}
    >
      {!allowed ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
          <ShieldAlert className="w-10 h-10 text-rose-600 dark:text-rose-400 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Akses Modul Dibatasi</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            Akun Anda belum memiliki izin untuk membuka halaman ini. Hubungi Admin Utama jika membutuhkan akses tambahan.
          </p>
          <button
            type="button"
            onClick={() => navigateTo('profile')}
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700"
          >
            Lihat Profil &amp; Hak Akses Saya
          </button>
        </div>
      ) : (
        <>
          {(route === 'dashboard' || route === 'pembelian-statistik' || route === 'transaksi-dashboard') && (
            <DashboardViews mode={route} onNavigate={navigateTo} />
          )}
          {(route === 'transaksi' ||
            route === 'pembelian' ||
            route === 'piutang' ||
            route === 'penerimaan') && <TransaksiViews mode={route} />}
          {route === 'pesanan-online' && (
            <PesananOnlineView onNavigate={navigateTo} onOpenTracking={handleOpenOrderTracking} />
          )}
          {(route === 'katalog-pembeli' ||
            route === 'keranjang-pembeli' ||
            route === 'transfer-pembayaran' ||
            route === 'pesanan-saya' ||
            route === 'lacak-pengiriman') && (
            <PembeliViews mode={route} onNavigate={navigateTo} />
          )}
          {(route === 'bank' || route === 'saldo-bank') && <KeuanganViews mode={route} />}
          {(route === 'produk' ||
            route === 'kategori' ||
            route === 'stock-opname' ||
            route === 'vendor' ||
            route === 'layanan' ||
            route === 'desa' ||
            route === 'peta-desa' ||
            route === 'tracking-desa' ||
            route === 'peralatan' ||
            route === 'biaya' ||
            route === 'website-desa') && (
            <MasterDataViews
              mode={route}
              onNavigate={navigateTo}
              initialTrackOrderId={initialTrackOrderId}
              onClearInitialTrackOrder={() => setInitialTrackOrderId(null)}
              onOpenWebsiteMaintenance={handleOpenWebsiteMaintenance}
            />
          )}
          {(route === 'website-maintenance' || route === 'jadwal') && (
            <MaintenanceViews
              mode={route}
              initialMaintDesaId={initialMaintDesaId}
              onClearInitialMaintDesa={() => setInitialMaintDesaId(null)}
              onNavigate={navigateTo}
            />
          )}
          {route === 'pembayaran-riwayat' && <StaffPaymentHistoryView />}
          {(route === 'user' ||
            route === 'promo-banner' ||
            route === 'laporan' ||
            route === 'backup' ||
            route === 'profile') && <ManajemenViews mode={route} />}
        </>
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <SimadProvider>
            <PortalOrderProvider>
              <SimadRouter />
              <PWAInstallButton variant="floating" />
              <OfflineIndicator />
            </PortalOrderProvider>
          </SimadProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
