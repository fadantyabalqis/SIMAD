import type { NavRoute } from '../types/simad';

let inMemoryBearerToken: string | null = null;
let inMemorySessionId: string | null = null;

export interface AuthHistoryState {
  simadAuth?: boolean;
  simadGuest?: boolean;
  sessionId?: string;
  route?: NavRoute;
  pinPending?: boolean;
  statusBlocked?: boolean;
  view?: 'login' | 'register' | 'portal';
}

export const VALID_APP_ROUTES = new Set<NavRoute>([
  'dashboard',
  'pembelian-statistik',
  'transaksi-dashboard',
  'pesanan-online',
  'katalog-pembeli',
  'keranjang-pembeli',
  'transfer-pembayaran',
  'pesanan-saya',
  'lacak-pengiriman',
  'transaksi',
  'pembelian',
  'piutang',
  'penerimaan',
  'bank',
  'saldo-bank',
  'produk',
  'kategori',
  'stock-opname',
  'vendor',
  'layanan',
  'desa',
  'peta-desa',
  'tracking-desa',
  'peralatan',
  'biaya',
  'website-desa',
  'website-maintenance',
  'jadwal',
  'pembayaran-riwayat',
  'user',
  'promo-banner',
  'laporan',
  'backup',
  'profile',
]);

export const PRE_AUTH_PATHS = new Set<string>([
  '/',
  '/login',
  '/register',
  '/portal',
  '/verify-pin',
  '/status-akun',
]);

export function setInMemoryAuthSession(token: string | null, sessionId: string | null): void {
  inMemoryBearerToken = token;
  inMemorySessionId = sessionId;
}

export function clearInMemoryAuthSession(): void {
  inMemoryBearerToken = null;
  inMemorySessionId = null;
}

export function getInMemoryBearerToken(): string | null {
  return inMemoryBearerToken;
}

export function getInMemorySessionId(): string | null {
  return inMemorySessionId;
}

export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'SIMAD-SPA');
  if (inMemoryBearerToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryBearerToken}`);
  }
  return fetch(input, {
    ...init,
    credentials: 'include',
    headers,
  });
}

export function normalizePathname(pathname: string): string {
  const cleaned = pathname.replace(/\/+$/, '');
  return cleaned || '/';
}

export function isAppRoute(value: string): value is NavRoute {
  return VALID_APP_ROUTES.has(value as NavRoute);
}

export function parseRouteFromPathname(pathname: string): NavRoute | null {
  const norm = normalizePathname(pathname);
  if (norm === '/') return null;
  const segment = norm.slice(1);
  return isAppRoute(segment) ? segment : null;
}

export function isPreAuthPathname(pathname: string): boolean {
  return PRE_AUTH_PATHS.has(normalizePathname(pathname));
}
