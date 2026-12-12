import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  TrendingUp,
  BarChart3,
  ShoppingBag,
  ArrowLeftRight,
  ShoppingCart,
  CreditCard,
  Inbox,
  Landmark,
  Wallet,
  Package,
  Tags,
  ClipboardCheck,
  ClipboardList,
  Truck,
  Settings,
  MapPin,
  Globe2,
  Map as MapIcon,
  Wrench,
  DollarSign,
  Globe,
  Calendar,
  Users,
  Image as ImageIcon,
  FileText,
  Database,
  User,
  Menu,
  X,
  ChevronRight,
  Lock,
  LogOut,
  Bell,
  CheckCheck,
  Banknote,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import { ModuleGroupKey, NavRoute } from '../types/simad';
import { useAuth } from '../context/AuthContext';
import { useSimad } from '../context/SimadContext';
import { usePortalOrders } from '../context/PortalOrderContext';
import { useSidebarNotifications } from '../hooks/useSidebarNotifications';
import { ThemeToggleButton } from './ThemeToggleButton';

interface AppShellProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onOpenWebsiteMaintenance?: (desaId: number) => void;
  pageTitle: string;
  breadcrumb: string;
  children: React.ReactNode;
}

interface MenuItem {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const MENU_GROUPS: { key: ModuleGroupKey; title: string; items: MenuItem[] }[] = [
  {
    key: 'dashboard',
    title: 'Dashboard',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'pembelian-statistik', label: 'Statistik Pembelian', icon: TrendingUp },
      { id: 'transaksi-dashboard', label: 'Statistik Penjualan', icon: BarChart3 },
    ],
  },
  {
    key: 'portal_pembeli',
    title: 'Portal Pembeli',
    items: [
      { id: 'katalog-pembeli', label: 'Katalog Produk & Layanan', icon: ShoppingBag },
      { id: 'keranjang-pembeli', label: 'Keranjang Pesanan', icon: ShoppingCart },
      { id: 'transfer-pembayaran', label: 'Transfer Pembayaran', icon: Landmark },
      { id: 'pesanan-saya', label: 'Pesanan Saya', icon: ClipboardList },
      { id: 'lacak-pengiriman', label: 'Lacak Pengiriman', icon: Truck },
    ],
  },
  {
    key: 'transaksi',
    title: 'Transaksi',
    items: [
      { id: 'pesanan-online', label: 'Pesanan Online Masuk', icon: ClipboardList },
      { id: 'transaksi', label: 'Penjualan Produk', icon: ArrowLeftRight },
      { id: 'pembelian', label: 'Pembelian Produk', icon: ShoppingCart },
      { id: 'piutang', label: 'Hutang Piutang', icon: CreditCard },
      { id: 'penerimaan', label: 'Penerimaan Barang', icon: Inbox },
    ],
  },
  {
    key: 'keuangan',
    title: 'Keuangan',
    items: [
      { id: 'bank', label: 'Bank', icon: Landmark },
      { id: 'saldo-bank', label: 'Saldo Bank', icon: Wallet },
    ],
  },
  {
    key: 'master_data',
    title: 'Master Data',
    items: [
      { id: 'produk', label: 'Produk', icon: Package },
      { id: 'kategori', label: 'Kategori Produk', icon: Tags },
      { id: 'stock-opname', label: 'Stock Opname', icon: ClipboardCheck },
      { id: 'vendor', label: 'Vendor', icon: Truck },
      { id: 'layanan', label: 'Layanan Desa', icon: Settings },
      { id: 'desa', label: 'Data Desa', icon: MapPin },
      { id: 'peta-desa', label: 'Peta Desa', icon: Globe2 },
      { id: 'tracking-desa', label: 'Tracking Desa', icon: MapIcon },
      { id: 'peralatan', label: 'Daftar Peralatan', icon: Wrench },
      { id: 'biaya', label: 'Daftar Biaya', icon: DollarSign },
      { id: 'website-desa', label: 'Website Desa', icon: Globe },
    ],
  },
  {
    key: 'maintenance',
    title: 'Maintenance',
    items: [
      { id: 'website-maintenance', label: 'Website Maintenance', icon: Wrench },
      { id: 'jadwal', label: 'Jadwal Kunjungan', icon: Calendar },
      { id: 'pembayaran-riwayat', label: 'Pembayaran & Riwayat', icon: Banknote },
    ],
  },
  {
    key: 'manajemen',
    title: 'Manajemen',
    items: [
      { id: 'user', label: 'User & Hak Akses', icon: Users },
      { id: 'promo-banner', label: 'Promo Banner', icon: ImageIcon },
      { id: 'laporan', label: 'Laporan', icon: FileText },
      { id: 'backup', label: 'Backup & Restore', icon: Database },
      { id: 'profile', label: 'Profile & Keamanan', icon: User },
    ],
  },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeRoute,
  onNavigate,
  onOpenWebsiteMaintenance,
  pageTitle,
  breadcrumb,
  children,
}) => {
  const { currentProfile, isMainAdmin, canAccessRoute, lockSession, logoutToLogin } = useAuth();
  const { websiteSyncAlerts, markWebsiteAlertRead, markAllWebsiteAlertsRead } = useSimad();
  const { getCartCount } = usePortalOrders();
  const { unreadByRoute, unreadList, totalUnreadRoutes, markRouteSeen, markAllSeen } =
    useSidebarNotifications(activeRoute);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);

  const currentUid = currentProfile?.uid ?? '';
  const showWebsiteSyncAlerts =
    currentProfile?.role === 'programmer' || currentProfile?.role === 'admin' || isMainAdmin;
  const activeWebsiteAlerts = useMemo(
    () => (showWebsiteSyncAlerts ? websiteSyncAlerts.filter((a) => !a.resolved) : []),
    [showWebsiteSyncAlerts, websiteSyncAlerts]
  );
  const unreadWebsiteAlerts = useMemo(
    () => activeWebsiteAlerts.filter((a) => !currentUid || !a.read_by_uids.includes(currentUid)),
    [activeWebsiteAlerts, currentUid]
  );
  const combinedBadgeCount =
    totalUnreadRoutes + (currentProfile?.role === 'programmer' ? unreadWebsiteAlerts.length : 0);

  const buyerCartCount = getCartCount(currentProfile?.uid);
  const displayName = currentProfile?.namaLengkap || 'Pengguna SIMAD';
  const displayRole = isMainAdmin ? 'Admin Utama' : currentProfile?.role || 'teknisi';

  const routeMetaMap = useMemo(() => {
    const map = new Map<
      NavRoute,
      { label: string; groupTitle: string; icon: React.ComponentType<{ className?: string }> }
    >();
    MENU_GROUPS.forEach((group) => {
      group.items.forEach((item) => {
        map.set(item.id, { label: item.label, groupTitle: group.title, icon: item.icon });
      });
    });
    return map;
  }, []);

  const orderedUnreadList = useMemo(() => {
    const order = new Map<NavRoute, number>();
    let idx = 0;
    MENU_GROUPS.forEach((group) => {
      group.items.forEach((item) => {
        order.set(item.id, idx++);
      });
    });
    return [...unreadList].sort(
      (a, b) => (order.get(a.route) ?? 999) - (order.get(b.route) ?? 999)
    );
  }, [unreadList]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        setNotifOpen(false);
      }
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setMobileOpen(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(e.target as Node)
      ) {
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);

  const handleSelect = (route: NavRoute) => {
    markRouteSeen(route);
    onNavigate(route);
    setMobileOpen(false);
    setNotifOpen(false);
    window.scrollTo({ top: 0 });
  };

  const homeRoute: NavRoute = canAccessRoute('dashboard')
    ? 'dashboard'
    : canAccessRoute('website-maintenance')
      ? 'website-maintenance'
      : canAccessRoute('jadwal')
        ? 'jadwal'
        : canAccessRoute('katalog-pembeli')
          ? 'katalog-pembeli'
          : 'profile';

  return (
    <div
      id="app-shell"
      className="min-h-screen w-full bg-slate-50 dark:bg-slate-950 overflow-x-clip transition-colors duration-200 print:block print:bg-white print:overflow-visible"
    >
      {/* Fixed Top Navbar (h-16 / 64px across entire viewport, z-40) */}
      <header className="fixed top-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 flex items-center print:hidden">
        {/* Brand slot aligned with 260px sidebar on desktop */}
        <div className="h-full px-3 sm:px-4 lg:w-[260px] lg:px-5 lg:border-r lg:border-slate-200 dark:lg:border-slate-800 flex items-center gap-2.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="sidebar"
            className="relative lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label={mobileOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            {!mobileOpen && combinedBadgeCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono-tabular font-bold flex items-center justify-center leading-none">
                {combinedBadgeCount > 99 ? '99+' : combinedBadgeCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleSelect(homeRoute)}
            className="flex items-center gap-2.5 sm:gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-lg min-w-0"
          >
            <span className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm shrink-0">
              SM
            </span>
            <span className="min-w-0 hidden sm:block">
              <span className="block text-base font-bold text-slate-900 dark:text-slate-100 leading-tight tracking-tight">
                SIMAD
              </span>
              <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                Desa Online
              </span>
            </span>
          </button>
        </div>

        {/* Page title / breadcrumb & global actions */}
        <div className="flex-1 min-w-0 h-full px-2 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="min-w-0">
            <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span>SIMAD</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
              <span className="truncate">{breadcrumb}</span>
            </div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{pageTitle}</div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeToggleButton variant="navbar" />
            <div ref={notifContainerRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-expanded={notifOpen}
                aria-label="Lihat daftar aktivitas baru per halaman"
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  combinedBadgeCount > 0 || activeWebsiteAlerts.length > 0
                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Bell
                  className={`w-3.5 h-3.5 ${
                    combinedBadgeCount > 0 || activeWebsiteAlerts.length > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="hidden sm:inline">Notifikasi</span>
                {combinedBadgeCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-mono-tabular font-bold leading-none">
                    {combinedBadgeCount > 99 ? '99+' : combinedBadgeCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-[calc(100vw-1.5rem)] max-w-md sm:w-[420px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg z-50 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Notifikasi &amp; Aktivitas ({combinedBadgeCount})
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {currentProfile?.role === 'programmer'
                          ? 'Peringatan domain pending & pembaruan tugas website'
                          : 'Klik item untuk membuka & menandai sudah diperiksa'}
                      </div>
                    </div>
                    {(totalUnreadRoutes > 0 || unreadWebsiteAlerts.length > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          markAllSeen();
                          if (currentUid) markAllWebsiteAlertsRead(currentUid);
                          setNotifOpen(false);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 shrink-0"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Tandai Dibaca
                      </button>
                    )}
                  </div>

                  <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {/* Automatic Website Sync Alerts for Programmer & Admin */}
                    {showWebsiteSyncAlerts && activeWebsiteAlerts.length > 0 && (
                      <div className="bg-amber-50/40 dark:bg-amber-950/20">
                        <div className="px-4 py-2 border-b border-amber-200/70 dark:border-amber-800/50 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-300">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                            Website Desa Pending / Tidak Sinkron ({activeWebsiteAlerts.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSelect('tracking-desa')}
                            className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                          >
                            Lihat Semua
                          </button>
                        </div>
                        <div className="divide-y divide-amber-100 dark:divide-amber-900/40">
                          {activeWebsiteAlerts.slice(0, 8).map((alert) => {
                            const isUnread = !currentUid || !alert.read_by_uids.includes(currentUid);
                            return (
                              <div
                                key={alert.id}
                                className={`px-4 py-3 space-y-1.5 ${
                                  isUnread
                                    ? 'bg-amber-50/80 dark:bg-amber-950/35'
                                    : 'bg-white dark:bg-slate-900'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {alert.nama_desa}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                      Kec. {alert.kecamatan}
                                      {alert.domain ? (
                                        <span className="font-mono text-slate-600 dark:text-slate-300"> · {alert.domain}</span>
                                      ) : null}
                                    </div>
                                  </div>
                                  <span className="text-[10px] font-semibold text-amber-800 dark:text-amber-300 shrink-0 tabular-nums">
                                    {isUnread ? 'Baru · Pending' : 'Pending'}
                                  </span>
                                </div>
                                <p className="text-xs text-amber-950/90 dark:text-amber-200/90 leading-snug line-clamp-2">
                                  {alert.alasan}
                                </p>
                                <div className="flex items-center justify-between gap-2 pt-0.5">
                                  <span className="text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
                                    {alert.created_at}
                                  </span>
                                  {canAccessRoute('website-maintenance') && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (currentUid) markWebsiteAlertRead(alert.id, currentUid);
                                        setNotifOpen(false);
                                        setMobileOpen(false);
                                        if (onOpenWebsiteMaintenance) {
                                          onOpenWebsiteMaintenance(alert.desa_id);
                                        } else {
                                          handleSelect('website-maintenance');
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline whitespace-nowrap"
                                    >
                                      Website Maintenance
                                      <ArrowRight className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {activeWebsiteAlerts.length > 8 && (
                          <button
                            type="button"
                            onClick={() => handleSelect('tracking-desa')}
                            className="w-full px-4 py-2 text-center text-xs font-medium text-amber-900 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-950/40 border-t border-amber-200/70 dark:border-amber-800/50"
                          >
                            +{activeWebsiteAlerts.length - 8} desa pending lainnya di Tracking Desa
                          </button>
                        )}
                      </div>
                    )}

                    {/* Route-level activity notifications */}
                    {orderedUnreadList.map((notif) => {
                      const meta = routeMetaMap.get(notif.route);
                      const Icon = meta?.icon ?? Bell;
                      return (
                        <button
                          key={notif.route}
                          type="button"
                          onClick={() => handleSelect(notif.route)}
                          className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-start gap-3"
                        >
                          <span className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                            <Icon className="w-4 h-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {meta?.label ?? notif.route}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-mono-tabular font-bold leading-none shrink-0">
                                {notif.badgeText}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 dark:text-slate-500">
                              {meta?.groupTitle ?? 'Menu'}
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                              {notif.summary}
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    {orderedUnreadList.length === 0 && activeWebsiteAlerts.length === 0 && (
                      <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        Semua halaman dan aktivitas terbaru sudah diperiksa.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {canAccessRoute('peta-desa') && (
              <button
                type="button"
                onClick={() => handleSelect('peta-desa')}
                className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  activeRoute === 'peta-desa'
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Globe2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                Peta Desa
              </button>
            )}

            {canAccessRoute('keranjang-pembeli') && (
              <button
                type="button"
                onClick={() => handleSelect('keranjang-pembeli')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  activeRoute === 'keranjang-pembeli'
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <ShoppingCart
                  className={`w-3.5 h-3.5 ${
                    activeRoute === 'keranjang-pembeli' ? 'text-white' : 'text-blue-600 dark:text-blue-400'
                  }`}
                />
                <span className="hidden sm:inline">Keranjang</span>
                {buyerCartCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono-tabular leading-none ${
                      activeRoute === 'keranjang-pembeli'
                        ? 'bg-blue-500 text-white'
                        : 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300'
                    }`}
                  >
                    {buyerCartCount}
                  </span>
                )}
              </button>
            )}

            {currentProfile?.pinEnabled && (
              <button
                type="button"
                onClick={() => void lockSession()}
                title="Kunci sesi dengan PIN pribadi"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                <span className="hidden md:inline">Kunci</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void logoutToLogin()}
              title="Logout dari sesi aktif"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/60 hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-200 dark:hover:border-rose-800 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer Backdrop — starts cleanly below fixed navbar */}
      {mobileOpen && (
        <div
          className="fixed inset-x-0 top-16 bottom-0 z-20 bg-slate-900/45 dark:bg-slate-950/70 backdrop-blur-[1px] lg:hidden print:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Fixed Left Sidebar directly below navbar (top-16 bottom-0, 260px wide) */}
      <aside
        id="sidebar"
        aria-label="Sidebar Navigasi SIMAD"
        className={`fixed top-16 bottom-0 left-0 z-30 w-[260px] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden transition-transform duration-200 ease-out lg:translate-x-0 lg:shadow-none print:hidden ${
          mobileOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        }`}
      >
        {/* Pinned User Profile Header inside Sidebar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/90 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('profile')}
            className="w-full flex items-center gap-3 text-left rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-semibold text-xs flex items-center justify-center shrink-0 uppercase">
              {displayName.slice(0, 2)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{displayName}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate capitalize">
                {displayRole} {currentProfile?.pinEnabled ? '· PIN Aktif' : ''}
              </div>
            </div>
          </button>
        </div>

        {/* Independent Scrollable Menu List */}
        <nav
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain sidebar-scroll px-3 py-4 space-y-5"
          aria-label="Menu Utama"
        >
          {MENU_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => canAccessRoute(item.id));
            if (visibleItems.length === 0) return null;
            const groupUnreadCount = visibleItems.filter((item) => Boolean(unreadByRoute[item.id])).length;
            const groupLabel =
              group.key === 'manajemen' &&
              visibleItems.length === 1 &&
              visibleItems[0]?.id === 'profile'
                ? 'Akun & Profil'
                : group.title;
            return (
              <div key={group.title}>
                <div className="px-2.5 mb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                  <span>{groupLabel}</span>
                  {groupUnreadCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400 normal-case tracking-normal">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-600 dark:bg-rose-400" />
                      {groupUnreadCount} baru
                    </span>
                  )}
                </div>
                <ul className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeRoute === item.id;
                    const unread = unreadByRoute[item.id];
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => handleSelect(item.id)}
                          aria-current={isActive ? 'page' : undefined}
                          title={unread ? `${item.label}: ${unread.summary}` : item.label}
                          className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-sm transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                            isActive
                              ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-semibold border border-blue-200/80 dark:border-blue-800/80'
                              : unread
                                ? 'bg-rose-50/60 dark:bg-rose-950/40 text-slate-900 dark:text-slate-100 hover:bg-rose-50 dark:hover:bg-rose-950/60 font-semibold border border-rose-200/70 dark:border-rose-800/60'
                                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 font-medium border border-transparent'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive
                                ? 'text-blue-600 dark:text-blue-400'
                                : unread
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-400 dark:text-slate-500'
                            }`}
                          />
                          <span className="truncate whitespace-nowrap flex-1">{item.label}</span>
                          {unread ? (
                            <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-mono-tabular font-bold leading-none shrink-0">
                              {unread.badgeText}
                            </span>
                          ) : (
                            item.id === 'keranjang-pembeli' &&
                            buyerCartCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[11px] font-mono-tabular font-bold leading-none shrink-0">
                                {buyerCartCount}
                              </span>
                            )
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area offset by fixed navbar height (pt-16) and desktop sidebar width (lg:pl-[260px]) */}
      <div
        id="main-content"
        className="pt-16 lg:pl-[260px] min-h-screen w-full min-w-0 flex flex-col print:pt-0 print:pl-0 print:block print:min-h-0"
      >
        {/* Main Content Container (max-w-1360px keeps 1366px-1920px proportional) */}
        <main className="flex-1 w-full min-w-0 max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 overflow-x-clip print:max-w-none print:p-0 print:overflow-visible">
          {children}
        </main>

        {/* Footer */}
        <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 mt-auto shrink-0 print:hidden">
          <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Sistem Informasi Manajemen Desa (SIMAD) · Kabupaten Banjarnegara</span>
            <span>SIMAD Desa Online</span>
          </div>
        </footer>
      </div>
    </div>
  );
};
