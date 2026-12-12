import { authFetch } from './authSessionClient';

export interface SidDirectoryEntry {
  nama_desa: string;
  kecamatan: string;
  kecamatan_label: string;
  website_url: string;
  domain: string;
  cek_terakhir: string;
  penduduk_label: string;
  penduduk_count: number;
  database_status: 'sudah' | 'belum';
  stars: number;
  developer: string;
}

export interface SidDirectoryResponse {
  ok: boolean;
  sourceUrl: string;
  fetchedAt: string;
  cached?: boolean;
  stale?: boolean;
  warning?: string;
  error?: string;
  total: number;
  items: SidDirectoryEntry[];
}

export interface DomainCheckResult {
  domain: string;
  checkedUrl: string;
  reachable: boolean;
  recommendedSync: 'sinkron' | 'pending' | 'belum';
  httpStatus: number | null;
  latencyMs: number | null;
  reason: string;
  checkedAt: string;
  pageTitle?: string;
}

export const SID_DIRECTORY_URL = 'https://sid.clasnet.co.id/direktori-desa';

export function normalizeDomainHost(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return trimmed
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .split('/')[0]
      .trim();
  }
}

export function getSafeExternalUrl(raw?: string | null): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeDesaMatchKey(namaDesa: string, kecamatan: string): string {
  const cleanDesa = namaDesa
    .toLowerCase()
    .replace(/^(desa|kelurahan|kel\.)\s+/i, '')
    .replace(/[^a-z0-9]/g, '');
  const cleanKec = kecamatan
    .toLowerCase()
    .replace(/^(kecamatan|kec\.)\s+/i, '')
    .replace(/[^a-z0-9]/g, '');
  return `${cleanKec}::${cleanDesa}`;
}

export async function fetchSidDirectory(forceRefresh = false): Promise<SidDirectoryResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 16_000);
  try {
    const query = forceRefresh ? '?refresh=1' : '';
    const res = await authFetch(`/api/sid/direktori-desa${query}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('Endpoint proxy direktori belum aktif atau tidak mengembalikan JSON.');
    }
    const data = (await res.json()) as SidDirectoryResponse;
    if (!res.ok || !data.ok) {
      throw new Error(data.error || `Gagal memuat direktori (HTTP ${res.status}).`);
    }
    return data;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Waktu tunggu koneksi ke sid.clasnet.co.id habis (timeout).');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkVillageDomains(domains: string[]): Promise<DomainCheckResult[]> {
  if (domains.length === 0) return [];
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 28_000);
  try {
    const res = await authFetch('/api/sid/check-domain', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ domains: domains.slice(0, 15) }),
      signal: controller.signal,
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('Endpoint pengecekan domain belum aktif.');
    }
    const data = (await res.json()) as {
      ok: boolean;
      error?: string;
      results?: DomainCheckResult[];
    };
    if (!res.ok || !data.ok || !Array.isArray(data.results)) {
      throw new Error(data.error || `Gagal mengecek status domain (HTTP ${res.status}).`);
    }
    return data.results;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Waktu tunggu pengecekan domain habis (timeout).');
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}
