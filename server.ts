import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SID_DIRECTORY_ORIGIN = 'https://sid.clasnet.co.id';
const SID_DIRECTORY_PATH = '/direktori-desa';
const DIRECTORY_CACHE_TTL_MS = 5 * 60 * 1000;
const DIRECTORY_TIMEOUT_MS = 12_000;
const DOMAIN_CHECK_TIMEOUT_MS = 6_500;
const MAX_DOMAINS_PER_BATCH = 15;
const MAX_REDIRECT_HOPS = 3;
const MAX_BODY_SNIFF_BYTES = 24 * 1024;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

interface SidDirectoryEntry {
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

interface DirectoryCache {
  fetchedAt: string;
  fetchedAtMs: number;
  items: SidDirectoryEntry[];
}

interface DomainCheckResult {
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

let directoryCache: DirectoryCache | null = null;

// Lightweight in-memory sliding-window rate limiter per client IP
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(key) ?? [];
  const active = prev.filter((ts) => now - ts < windowMs);
  if (active.length >= maxRequests) {
    rateBuckets.set(key, active);
    return false;
  }
  active.push(now);
  rateBuckets.set(key, active);
  if (rateBuckets.size > 500) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= windowMs)) rateBuckets.delete(k);
    }
  }
  return true;
}

function getClientKey(req: Request, scope: string): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return `${scope}:${ip}`;
}

function formatWibTimestamp(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${pick('year')}-${pick('month')}-${pick('day')} ${pick('hour')}:${pick('minute')}`;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
}

function readDataAttr(fragment: string, attrName: string): string {
  const pattern = new RegExp(`data-${attrName}="([^"]*)"`, 'i');
  const match = fragment.match(pattern);
  return match ? decodeHtmlEntities(match[1]) : '';
}

function sanitizeExternalHttpUrl(raw: string): { url: string; domain: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { url: '', domain: '' };
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { url: '', domain: '' };
    }
    const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!hostname || !hostname.includes('.') || hostname.length > 253) {
      return { url: '', domain: '' };
    }
    if (net.isIP(hostname) !== 0) {
      return { url: '', domain: '' };
    }
    parsed.username = '';
    parsed.password = '';
    const cleanPath = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    return {
      url: `${parsed.protocol}//${hostname}${cleanPath}`,
      domain: hostname,
    };
  } catch {
    return { url: '', domain: '' };
  }
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();
  const kind = net.isIP(normalized);
  if (kind === 4) return isPrivateOrReservedIpv4(normalized);
  if (kind === 6) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fe80:') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // unique local fc00::/7
    if (normalized.startsWith('ff')) return true; // multicast
    const mappedV4 = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mappedV4) return isPrivateOrReservedIpv4(mappedV4[1]);
    return false;
  }
  return true;
}

const ALLOWED_PUBLIC_TLD_RE = /\.(desa\.id|go\.id|or\.id|web\.id|my\.id|sch\.id|ac\.id|co\.id|id|com|org|net)$/i;
const BLOCKED_HOSTNAME_RE = /(^|\.)(localhost|local|internal|lan|home|arpa|metadata\.google\.internal)$/i;

async function assertSafePublicUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Format domain/URL tidak valid' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Protokol harus HTTP atau HTTPS' };
  }
  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return { ok: false, reason: 'Port kustom tidak diizinkan untuk pengecekan domain' };
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!hostname || hostname.length > 253 || net.isIP(hostname) !== 0) {
    return { ok: false, reason: 'Gunakan nama domain publik yang valid' };
  }
  if (BLOCKED_HOSTNAME_RE.test(hostname) || !ALLOWED_PUBLIC_TLD_RE.test(hostname)) {
    return { ok: false, reason: 'Domain tidak termasuk ekstensi domain publik yang didukung' };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(hostname)) {
    return { ok: false, reason: 'Karakter pada nama domain tidak valid' };
  }
  try {
    const resolved = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!resolved.length) {
      return { ok: false, reason: 'DNS domain tidak ditemukan' };
    }
    for (const record of resolved) {
      if (isPrivateOrReservedIp(record.address)) {
        return { ok: false, reason: 'Tujuan domain mengarah ke alamat jaringan privat' };
      }
    }
  } catch {
    return { ok: false, reason: 'DNS domain tidak dapat ditemukan / belum aktif' };
  }
  parsed.username = '';
  parsed.password = '';
  return { ok: true, url: parsed };
}

function parseDirectoryHtml(html: string): SidDirectoryEntry[] {
  const tbodyMatch = html.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
  const scope = tbodyMatch ? tbodyMatch[1] : html;
  const rows = [...scope.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
  const entries: SidDirectoryEntry[] = [];

  for (const rowMatch of rows) {
    const rowHtml = rowMatch[1];
    const namaDesa = readDataAttr(rowHtml, 'desa');
    if (!namaDesa) continue;

    const kecLabelRaw = readDataAttr(rowHtml, 'kec');
    const kecClean = kecLabelRaw.replace(/^Kecamatan\s+/i, '').trim() || 'Lainnya';
    const kecLabel = kecLabelRaw || `Kecamatan ${kecClean}`;
    const rawWebsite = readDataAttr(rowHtml, 'website');
    const { url: websiteUrl, domain } = sanitizeExternalHttpUrl(rawWebsite);
    const pendudukLabel = readDataAttr(rowHtml, 'penduduk') || '0';
    const pendudukCount = Number(pendudukLabel.replace(/[^\d]/g, '')) || 0;
    const dbRaw = readDataAttr(rowHtml, 'db').toUpperCase();
    const databaseStatus: 'sudah' | 'belum' = dbRaw.includes('SUDAH') ? 'sudah' : 'belum';
    const stars = Math.max(0, Math.min(5, parseInt(readDataAttr(rowHtml, 'stars'), 10) || 0));
    const developer = readDataAttr(rowHtml, 'developer').toLowerCase();

    const tds = [...rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => stripTags(m[1]));
    const cekTerakhir = tds[4] && /\d{4}-\d{2}-\d{2}/.test(tds[4]) ? tds[4].slice(0, 16) : '';

    entries.push({
      nama_desa: namaDesa,
      kecamatan: kecClean,
      kecamatan_label: kecLabel,
      website_url: websiteUrl,
      domain,
      cek_terakhir: cekTerakhir,
      penduduk_label: pendudukLabel,
      penduduk_count: pendudukCount,
      database_status: databaseStatus,
      stars,
      developer,
    });
  }

  return entries;
}

async function fetchSidDirectoryFromUpstream(): Promise<SidDirectoryEntry[]> {
  const all: SidDirectoryEntry[] = [];
  const seen = new Set<string>();
  const maxPages = 5;

  for (let page = 1; page <= maxPages; page++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DIRECTORY_TIMEOUT_MS);
    try {
      const targetUrl = `${SID_DIRECTORY_ORIGIN}${SID_DIRECTORY_PATH}?per=200&page=${page}`;
      const res = await fetch(targetUrl, {
        method: 'GET',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} dari direktori SID`);
      }
      const html = await res.text();
      const pageItems = parseDirectoryHtml(html);
      let addedOnPage = 0;
      for (const item of pageItems) {
        const key = `${item.kecamatan.toLowerCase()}::${item.nama_desa.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        all.push(item);
        addedOnPage++;
      }
      if (pageItems.length < 200 || addedOnPage === 0) {
        break;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return all;
}

async function readSmallTextBody(res: globalThis.Response): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < MAX_BODY_SNIFF_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } catch {
    // ignore partial abort
  } finally {
    reader.cancel().catch(() => {});
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

const SUSPENDED_OR_ERROR_RE =
  /(account suspended|this account has been suspended|cgi-sys\/suspendedpage|domain expired|domain telah kedaluwarsa|parked free|bandwidth limit exceeded|error establishing a database connection|database error|502 bad gateway|503 service unavailable|504 gateway time-out|404 not found|page not found)/i;

async function probeUrlWithRedirects(
  initialUrl: string,
  method: 'HEAD' | 'GET'
): Promise<
  | { ok: true; status: number; finalUrl: string; snippet: string; cfMitigated: boolean }
  | { ok: false; reason: string; isSsl?: boolean }
> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
    const check = await assertSafePublicUrl(currentUrl);
    if (!check.ok) {
      return { ok: false, reason: check.reason };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DOMAIN_CHECK_TIMEOUT_MS);
    try {
      const res = await fetch(check.url.toString(), {
        method,
        redirect: 'manual',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        },
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        res.body?.cancel().catch(() => {});
        const location = res.headers.get('location');
        if (!location) {
          return {
            ok: true,
            status: res.status,
            finalUrl: currentUrl,
            snippet: '',
            cfMitigated: false,
          };
        }
        try {
          currentUrl = new URL(location, check.url).toString();
        } catch {
          return { ok: false, reason: 'URL pengalihan (redirect) website tidak valid' };
        }
        continue;
      }

      const contentType = res.headers.get('content-type') || '';
      const cfMitigated = (res.headers.get('cf-mitigated') || '').toLowerCase() === 'challenge';
      const snippet =
        method === 'GET' && /text\/html|application\/xhtml/i.test(contentType)
          ? await readSmallTextBody(res)
          : '';
      if (!snippet) {
        res.body?.cancel().catch(() => {});
      }
      return { ok: true, status: res.status, finalUrl: currentUrl, snippet, cfMitigated };
    } catch (err) {
      const e = err as Error & { cause?: { code?: string; message?: string }; code?: string };
      if (e.name === 'AbortError') {
        return { ok: false, reason: 'Timeout — server website desa tidak merespons' };
      }
      const code = e.cause?.code || e.code || '';
      const msg = `${e.message} ${e.cause?.message || ''}`;
      if (/CERT|TLS|SSL|UNABLE_TO_VERIFY|SELF_SIGNED|ERR_TLS/i.test(`${code} ${msg}`)) {
        return { ok: false, reason: 'Sertifikat SSL/HTTPS bermasalah atau kedaluwarsa', isSsl: true };
      }
      if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
        return { ok: false, reason: 'DNS domain tidak ditemukan' };
      }
      if (code === 'ECONNREFUSED') {
        return { ok: false, reason: 'Koneksi ditolak oleh server website desa' };
      }
      if (code === 'ECONNRESET' || code === 'ETIMEDOUT') {
        return { ok: false, reason: 'Koneksi terputus sebelum website merespons' };
      }
      return { ok: false, reason: 'Website tidak dapat diakses atau sedang offline' };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, reason: 'Terlalu banyak pengalihan (redirect loop)' };
}

async function checkSingleDomain(rawInput: string): Promise<DomainCheckResult> {
  const checkedAt = formatWibTimestamp();
  const { domain } = sanitizeExternalHttpUrl(rawInput);

  if (!domain) {
    return {
      domain: rawInput.trim(),
      checkedUrl: '',
      reachable: false,
      recommendedSync: rawInput.trim() ? 'pending' : 'belum',
      httpStatus: null,
      latencyMs: null,
      reason: rawInput.trim() ? 'Format domain tidak valid' : 'Domain website belum terdaftar',
      checkedAt,
    };
  }

  const httpsUrl = `https://${domain}/`;
  const startedAt = Date.now();
  let probe = await probeUrlWithRedirects(httpsUrl, 'GET');

  if (!probe.ok && probe.isSsl) {
    const httpFallback = await probeUrlWithRedirects(`http://${domain}/`, 'HEAD');
    const latencyMs = Date.now() - startedAt;
    if (httpFallback.ok && httpFallback.status >= 200 && httpFallback.status < 400) {
      return {
        domain,
        checkedUrl: httpsUrl,
        reachable: false,
        recommendedSync: 'pending',
        httpStatus: httpFallback.status,
        latencyMs,
        reason: 'Sertifikat SSL HTTPS bermasalah (hanya dapat diakses via HTTP)',
        checkedAt,
      };
    }
  }

  if (probe.ok && (probe.status === 405 || probe.status === 403)) {
    const headRetry = await probeUrlWithRedirects(httpsUrl, 'HEAD');
    if (headRetry.ok && headRetry.status < probe.status) {
      probe = headRetry;
    }
  }

  const latencyMs = Date.now() - startedAt;

  if (!probe.ok) {
    return {
      domain,
      checkedUrl: httpsUrl,
      reachable: false,
      recommendedSync: 'pending',
      httpStatus: null,
      latencyMs,
      reason: probe.reason,
      checkedAt,
    };
  }

  const titleMatch = probe.snippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch ? stripTags(titleMatch[1]).slice(0, 120) : undefined;

  if (probe.status >= 500) {
    return {
      domain,
      checkedUrl: probe.finalUrl,
      reachable: false,
      recommendedSync: 'pending',
      httpStatus: probe.status,
      latencyMs,
      reason: `Server bermasalah (HTTP ${probe.status})`,
      checkedAt,
      pageTitle,
    };
  }

  if (probe.status === 404) {
    return {
      domain,
      checkedUrl: probe.finalUrl,
      reachable: false,
      recommendedSync: 'pending',
      httpStatus: 404,
      latencyMs,
      reason: 'Halaman utama tidak ditemukan (HTTP 404)',
      checkedAt,
      pageTitle,
    };
  }

  const isCloudflareChallenge =
    probe.status === 403 &&
    (probe.cfMitigated ||
      /just a moment/i.test(pageTitle || '') ||
      /challenges\.cloudflare\.com/i.test(probe.snippet));

  if (isCloudflareChallenge) {
    return {
      domain,
      checkedUrl: probe.finalUrl,
      reachable: true,
      recommendedSync: 'sinkron',
      httpStatus: 200,
      latencyMs,
      reason: 'Website aktif (dilindungi proteksi Cloudflare)',
      checkedAt,
    };
  }

  if (probe.status >= 400) {
    return {
      domain,
      checkedUrl: probe.finalUrl,
      reachable: false,
      recommendedSync: 'pending',
      httpStatus: probe.status,
      latencyMs,
      reason: `Akses website ditolak/gagal (HTTP ${probe.status})`,
      checkedAt,
      pageTitle,
    };
  }

  const checkTarget = `${pageTitle || ''} ${probe.snippet.slice(0, 4000)}`;
  if (SUSPENDED_OR_ERROR_RE.test(checkTarget)) {
    return {
      domain,
      checkedUrl: probe.finalUrl,
      reachable: false,
      recommendedSync: 'pending',
      httpStatus: probe.status,
      latencyMs,
      reason: 'Halaman terdeteksi error, database bermasalah, atau akun hosting ditangguhkan',
      checkedAt,
      pageTitle,
    };
  }

  return {
    domain,
    checkedUrl: probe.finalUrl,
    reachable: true,
    recommendedSync: 'sinkron',
    httpStatus: probe.status,
    latencyMs,
    reason: `Website aktif & dapat diakses (HTTP ${probe.status})`,
    checkedAt,
    pageTitle,
  };
}

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }
  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

type UserRole = 'admin' | 'teknisi' | 'akunting' | 'programmer' | 'pembeli';
type UserAccessStatus = 'pending' | 'aktif' | 'nonaktif';
type ModuleGroupKey =
  | 'dashboard'
  | 'transaksi'
  | 'keuangan'
  | 'master_data'
  | 'maintenance'
  | 'manajemen'
  | 'portal_pembeli';

type NavRoute =
  | 'dashboard'
  | 'pembelian-statistik'
  | 'transaksi-dashboard'
  | 'pesanan-online'
  | 'katalog-pembeli'
  | 'keranjang-pembeli'
  | 'transfer-pembayaran'
  | 'pesanan-saya'
  | 'lacak-pengiriman'
  | 'transaksi'
  | 'pembelian'
  | 'piutang'
  | 'penerimaan'
  | 'bank'
  | 'saldo-bank'
  | 'produk'
  | 'kategori'
  | 'stock-opname'
  | 'vendor'
  | 'layanan'
  | 'desa'
  | 'peta-desa'
  | 'tracking-desa'
  | 'peralatan'
  | 'biaya'
  | 'website-desa'
  | 'website-maintenance'
  | 'jadwal'
  | 'pembayaran-riwayat'
  | 'user'
  | 'promo-banner'
  | 'laporan'
  | 'backup'
  | 'profile';

interface ServerSecurityLogEntry {
  id: string;
  uid: string;
  actorName: string;
  action: 'login' | 'register' | 'pin_update' | 'password_update' | 'access_update' | 'status_update';
  targetUid: string;
  summary: string;
  createdAtMs: number;
}

interface ServerUserRecord {
  uid: string;
  namaLengkap: string;
  username: string;
  email: string;
  noHp: string;
  role: UserRole;
  status: UserAccessStatus;
  allowedModules: ModuleGroupKey[];
  isMainAdmin: boolean;
  passwordHash: string;
  demoPasswordHint?: string;
  pinEnabled: boolean;
  pinHash: string;
  lastLoginAtMs: number;
  createdAtMs: number;
  desaId?: number;
  desaName?: string;
}

interface ServerSessionRecord {
  sid: string;
  uid: string;
  pinUnlocked: boolean;
  createdAtMs: number;
  expiresAtMs: number;
  revoked: boolean;
}

interface AuthenticatedRequest extends Request {
  authSession?: ServerSessionRecord;
  authUser?: ServerUserRecord;
}

const SESSION_COOKIE_NAME = 'simad_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const STAFF_MODULE_KEYS: ModuleGroupKey[] = [
  'dashboard',
  'transaksi',
  'keuangan',
  'master_data',
  'maintenance',
  'manajemen',
];

const ROLE_DEFAULT_MODULES: Record<UserRole, ModuleGroupKey[]> = {
  admin: STAFF_MODULE_KEYS,
  teknisi: ['master_data', 'maintenance'],
  akunting: ['dashboard', 'transaksi', 'keuangan', 'manajemen'],
  programmer: ['master_data', 'maintenance'],
  pembeli: ['portal_pembeli'],
};

const FIELD_OR_DEV_ALLOWED_MODULES: ModuleGroupKey[] = ['master_data', 'maintenance'];

const VALID_APP_ROUTES = new Set<NavRoute>([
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

function enforceRoleModuleScopeServer(
  role: UserRole,
  modules: ModuleGroupKey[],
  isMainAdminFlag = false
): ModuleGroupKey[] {
  if (isMainAdminFlag) return STAFF_MODULE_KEYS;
  if (role === 'pembeli') return ['portal_pembeli'];
  if (role === 'teknisi' || role === 'programmer') {
    const filtered = modules.filter((m) => FIELD_OR_DEV_ALLOWED_MODULES.includes(m));
    return filtered.length > 0 ? filtered : FIELD_OR_DEV_ALLOWED_MODULES;
  }
  return modules.filter((m) => m !== 'portal_pembeli');
}

function getRouteModuleKeyServer(route: NavRoute): ModuleGroupKey {
  if (route === 'dashboard' || route === 'pembelian-statistik' || route === 'transaksi-dashboard') {
    return 'dashboard';
  }
  if (
    route === 'katalog-pembeli' ||
    route === 'keranjang-pembeli' ||
    route === 'transfer-pembayaran' ||
    route === 'pesanan-saya' ||
    route === 'lacak-pengiriman'
  ) {
    return 'portal_pembeli';
  }
  if (
    route === 'pesanan-online' ||
    route === 'transaksi' ||
    route === 'pembelian' ||
    route === 'piutang' ||
    route === 'penerimaan'
  ) {
    return 'transaksi';
  }
  if (route === 'bank' || route === 'saldo-bank') {
    return 'keuangan';
  }
  if (route === 'website-maintenance' || route === 'jadwal' || route === 'pembayaran-riwayat') {
    return 'maintenance';
  }
  if (
    route === 'user' ||
    route === 'promo-banner' ||
    route === 'laporan' ||
    route === 'backup' ||
    route === 'profile'
  ) {
    return 'manajemen';
  }
  return 'master_data';
}

function canUserAccessRouteServer(user: ServerUserRecord, route: NavRoute): boolean {
  if (user.status !== 'aktif') return false;
  if (route === 'profile') return true;
  const group = getRouteModuleKeyServer(route);
  if (group === 'portal_pembeli') {
    return user.role === 'pembeli' && user.allowedModules.includes('portal_pembeli');
  }
  if (user.role === 'pembeli') return false;
  const userIsAdmin = user.isMainAdmin || user.role === 'admin';
  if (route === 'user' || route === 'backup') return userIsAdmin;
  if (userIsAdmin) return true;
  if (route === 'promo-banner') return false;

  const techBlockedMasterRoutes: NavRoute[] = [
    'produk',
    'kategori',
    'stock-opname',
    'vendor',
    'layanan',
    'biaya',
    'website-desa',
    'tracking-desa',
  ];
  if (user.role === 'teknisi') {
    if (group !== 'master_data' && group !== 'maintenance') return false;
    if (route === 'website-maintenance') return false;
    if (techBlockedMasterRoutes.includes(route)) return false;
  }

  const progBlockedMasterRoutes: NavRoute[] = [
    'produk',
    'kategori',
    'stock-opname',
    'vendor',
    'layanan',
    'biaya',
  ];
  if (user.role === 'programmer') {
    if (group !== 'master_data' && group !== 'maintenance') return false;
    if (route === 'jadwal') return false;
    if (progBlockedMasterRoutes.includes(route)) return false;
  }

  if (route === 'pembayaran-riwayat' && user.role === 'akunting') {
    return true;
  }

  return user.allowedModules.includes(group);
}

function getDefaultRouteForUserServer(user: ServerUserRecord): NavRoute {
  const candidates: NavRoute[] = ['dashboard', 'website-maintenance', 'jadwal', 'katalog-pembeli', 'profile'];
  for (const r of candidates) {
    if (canUserAccessRouteServer(user, r)) return r;
  }
  return 'profile';
}

function hashSecretServer(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifySecretServer(plain: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const expected = Buffer.from(hexDigest, 'hex');
    const actual = crypto.scryptSync(plain, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function buildInitialServerUsers(): ServerUserRecord[] {
  const bootNow = Date.now();
  return [
    {
      uid: 'usr_admin_utama',
      namaLengkap: 'Administrator Utama',
      username: 'admin',
      email: 'admin@clasnet.id',
      noHp: '081123456780',
      role: 'admin',
      status: 'aktif',
      allowedModules: STAFF_MODULE_KEYS,
      isMainAdmin: true,
      passwordHash: hashSecretServer('admin123'),
      demoPasswordHint: 'admin123',
      pinEnabled: false,
      pinHash: '',
      lastLoginAtMs: bootNow - 3600 * 1000,
      createdAtMs: bootNow - 30 * 86400 * 1000,
    },
    {
      uid: 'usr_teknisi1',
      namaLengkap: 'Andi Wijaya',
      username: 'teknisi1',
      email: 'andi.teknisi@clasnet.id',
      noHp: '081234567802',
      role: 'teknisi',
      status: 'aktif',
      allowedModules: ROLE_DEFAULT_MODULES.teknisi,
      isMainAdmin: false,
      passwordHash: hashSecretServer('teknisi123'),
      demoPasswordHint: 'teknisi123',
      pinEnabled: true,
      pinHash: hashSecretServer('1234'),
      lastLoginAtMs: bootNow - 14400 * 1000,
      createdAtMs: bootNow - 20 * 86400 * 1000,
    },
    {
      uid: 'usr_akunting',
      namaLengkap: 'Siti Aminah',
      username: 'akunting',
      email: 'siti.akunting@clasnet.id',
      noHp: '081234567803',
      role: 'akunting',
      status: 'aktif',
      allowedModules: ROLE_DEFAULT_MODULES.akunting,
      isMainAdmin: false,
      passwordHash: hashSecretServer('akunting123'),
      demoPasswordHint: 'akunting123',
      pinEnabled: false,
      pinHash: '',
      lastLoginAtMs: bootNow - 28800 * 1000,
      createdAtMs: bootNow - 18 * 86400 * 1000,
    },
    {
      uid: 'usr_programmer1',
      namaLengkap: 'Rizky Pratama',
      username: 'programmer1',
      email: 'rizky.dev@clasnet.id',
      noHp: '081234567804',
      role: 'programmer',
      status: 'aktif',
      allowedModules: ROLE_DEFAULT_MODULES.programmer,
      isMainAdmin: false,
      passwordHash: hashSecretServer('prog123'),
      demoPasswordHint: 'prog123',
      pinEnabled: false,
      pinHash: '',
      lastLoginAtMs: bootNow - 86400 * 1000,
      createdAtMs: bootNow - 15 * 86400 * 1000,
    },
    {
      uid: 'usr_pembeli1',
      namaLengkap: 'Dewi Lestari (Desa Susukan)',
      username: 'pembeli1',
      email: 'dewi.lestari@susukan.desa.id',
      noHp: '081234567805',
      role: 'pembeli',
      status: 'aktif',
      allowedModules: ROLE_DEFAULT_MODULES.pembeli,
      isMainAdmin: false,
      passwordHash: hashSecretServer('pembeli123'),
      demoPasswordHint: 'pembeli123',
      pinEnabled: false,
      pinHash: '',
      lastLoginAtMs: bootNow - 43200 * 1000,
      createdAtMs: bootNow - 10 * 86400 * 1000,
      desaId: 1,
      desaName: 'Desa Susukan',
    },
    {
      uid: 'usr_pembeli2',
      namaLengkap: 'Hendra Kusuma (Desa Klampok)',
      username: 'klampok',
      email: 'hendra@klampok.desa.id',
      noHp: '081328445511',
      role: 'pembeli',
      status: 'aktif',
      allowedModules: ROLE_DEFAULT_MODULES.pembeli,
      isMainAdmin: false,
      passwordHash: hashSecretServer('pembeli123'),
      demoPasswordHint: 'pembeli123',
      pinEnabled: false,
      pinHash: '',
      lastLoginAtMs: bootNow - 21600 * 1000,
      createdAtMs: bootNow - 9 * 86400 * 1000,
      desaId: 3,
      desaName: 'Desa Klampok',
    },
  ];
}

let serverUsers: ServerUserRecord[] = buildInitialServerUsers();
let serverSecurityLogs: ServerSecurityLogEntry[] = [];
const serverSessionStore = new Map<string, ServerSessionRecord>();

function pushServerSecurityLog(
  uid: string,
  actorName: string,
  action: ServerSecurityLogEntry['action'],
  targetUid: string,
  summary: string
): void {
  serverSecurityLogs = [
    {
      id: `log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      uid,
      actorName,
      action,
      targetUid,
      summary,
      createdAtMs: Date.now(),
    },
    ...serverSecurityLogs,
  ].slice(0, 60);
}

function sanitizeUserForClient(user: ServerUserRecord) {
  return {
    uid: user.uid,
    namaLengkap: user.namaLengkap,
    username: user.username,
    email: user.email,
    noHp: user.noHp,
    role: user.role,
    status: user.status,
    allowedModules: user.allowedModules,
    isMainAdmin: user.isMainAdmin,
    passwordHash: '',
    demoPasswordHint: user.demoPasswordHint,
    pinEnabled: user.pinEnabled,
    pinHash: '',
    lastLoginAtMs: user.lastLoginAtMs,
    createdAtMs: user.createdAtMs,
    ...(user.desaId !== undefined ? { desaId: user.desaId, desaName: user.desaName } : {}),
  };
}

function sanitizeDirectoryForGuest(users: ServerUserRecord[]) {
  return users
    .filter((u) => Boolean(u.demoPasswordHint) || u.uid.startsWith('usr_'))
    .map((u) => ({
      uid: u.uid,
      namaLengkap: u.namaLengkap,
      username: u.username,
      email: '',
      noHp: '',
      role: u.role,
      status: u.status,
      allowedModules: [],
      isMainAdmin: u.isMainAdmin,
      passwordHash: '',
      demoPasswordHint: u.demoPasswordHint,
      pinEnabled: u.pinEnabled,
      pinHash: '',
      lastLoginAtMs: u.lastLoginAtMs,
      createdAtMs: u.createdAtMs,
      ...(u.desaId !== undefined ? { desaId: u.desaId, desaName: u.desaName } : {}),
    }));
}

function signSessionToken(sid: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(sid).digest('base64url');
  return `${sid}.${sig}`;
}

function verifySignedSessionToken(rawToken: string): string | null {
  const dotIdx = rawToken.indexOf('.');
  if (dotIdx <= 0) return null;
  const sid = rawToken.slice(0, dotIdx);
  const sig = rawToken.slice(dotIdx + 1);
  if (!sid || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(sid).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return sid;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const isHttps = req.secure || req.get('x-forwarded-proto') === 'https';
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (isHttps) {
    parts.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [sid, session] of serverSessionStore.entries()) {
    if (session.revoked || session.expiresAtMs <= now) {
      serverSessionStore.delete(sid);
    }
  }
}

function createServerSession(user: ServerUserRecord): { session: ServerSessionRecord; token: string } {
  pruneExpiredSessions();
  const sid = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  const session: ServerSessionRecord = {
    sid,
    uid: user.uid,
    pinUnlocked: !user.pinEnabled,
    createdAtMs: now,
    expiresAtMs: now + SESSION_TTL_MS,
    revoked: false,
  };
  serverSessionStore.set(sid, session);
  return { session, token: signSessionToken(sid) };
}

function revokeAllUserSessions(uid: string, exceptSid?: string): void {
  for (const [sid, session] of serverSessionStore.entries()) {
    if (session.uid === uid && sid !== exceptSid) {
      session.revoked = true;
      serverSessionStore.delete(sid);
    }
  }
}

function resolveSessionFromRequest(req: Request): {
  session: ServerSessionRecord | null;
  user: ServerUserRecord | null;
  token: string | null;
  usedCookieAuth: boolean;
} {
  pruneExpiredSessions();
  const authHeader = req.get('authorization') || '';
  let rawToken: string | null = null;
  let usedCookieAuth = false;

  if (/^Bearer\s+/i.test(authHeader)) {
    rawToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  if (!rawToken) {
    const cookies = parseCookies(req);
    if (cookies[SESSION_COOKIE_NAME]) {
      rawToken = cookies[SESSION_COOKIE_NAME];
      usedCookieAuth = true;
    }
  }
  if (!rawToken) {
    return { session: null, user: null, token: null, usedCookieAuth: false };
  }
  const sid = verifySignedSessionToken(rawToken);
  if (!sid) {
    return { session: null, user: null, token: null, usedCookieAuth };
  }
  const session = serverSessionStore.get(sid);
  if (!session || session.revoked || session.expiresAtMs <= Date.now()) {
    if (session) serverSessionStore.delete(sid);
    return { session: null, user: null, token: null, usedCookieAuth };
  }
  const user = serverUsers.find((u) => u.uid === session.uid) ?? null;
  if (!user) {
    session.revoked = true;
    serverSessionStore.delete(sid);
    return { session: null, user: null, token: null, usedCookieAuth };
  }
  return { session, user, token: rawToken, usedCookieAuth };
}

function setNoStoreHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

function isSameOriginMutation(req: Request): boolean {
  const authHeader = req.get('authorization') || '';
  if (/^Bearer\s+\S+/i.test(authHeader)) {
    return true;
  }
  const expectedHost = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim().toLowerCase();
  const origin = req.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (expectedHost && originHost !== expectedHost) return false;
    } catch {
      return false;
    }
  }
  return req.get('x-requested-with') === 'SIMAD-SPA';
}

function attachServerSessionMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const { session, user } = resolveSessionFromRequest(req);
  if (session && user) {
    req.authSession = session;
    req.authUser = user;
  }
  next();
}

function requireServerSession(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!isSameOriginMutation(req) && req.method !== 'GET' && req.method !== 'HEAD') {
    res.status(403).json({ ok: false, error: 'Permintaan tidak valid untuk sesi ini.' });
    return;
  }
  if (!req.authSession || !req.authUser) {
    clearSessionCookie(req, res);
    res.status(401).json({ ok: false, error: 'Sesi tidak valid atau telah berakhir. Silakan login kembali.' });
    return;
  }
  next();
}

function requireUnlockedActiveSession(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authSession || !req.authUser) {
    clearSessionCookie(req, res);
    res.status(401).json({ ok: false, error: 'Sesi tidak ditemukan. Silakan login kembali.' });
    return;
  }
  if (req.authUser.status !== 'aktif') {
    res.status(403).json({ ok: false, error: 'Akun Anda belum aktif atau sedang dinonaktifkan.' });
    return;
  }
  if (req.authUser.pinEnabled && !req.authSession.pinUnlocked) {
    res.status(423).json({ ok: false, error: 'Sesi terkunci oleh PIN pribadi. Masukkan PIN terlebih dahulu.' });
    return;
  }
  next();
}

function requireAdminRole(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || !(req.authUser.isMainAdmin || req.authUser.role === 'admin')) {
    res.status(403).json({ ok: false, error: 'Akses hanya diizinkan untuk Admin.' });
    return;
  }
  next();
}

function isHtmlNavigationRequest(req: Request): boolean {
  if (req.method !== 'GET') return false;
  const p = req.path;
  if (
    p.startsWith('/api/') ||
    p.startsWith('/@') ||
    p.startsWith('/src/') ||
    p.startsWith('/node_modules/') ||
    p.startsWith('/assets/') ||
    p.startsWith('/dev-dist/')
  ) {
    return false;
  }
  if (path.posix.extname(p)) {
    return false;
  }
  const accept = (req.get('accept') || '').toLowerCase();
  const secFetchMode = (req.get('sec-fetch-mode') || '').toLowerCase();
  return accept.includes('text/html') || secFetchMode === 'navigate';
}

function navigationGuardMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!isHtmlNavigationRequest(req)) {
    next();
    return;
  }

  setNoStoreHeaders(res);

  const p = req.path.replace(/\/+$/, '') || '/';
  const segment = p === '/' ? '' : p.slice(1);
  const { session, user } = resolveSessionFromRequest(req);

  if (!session || !user) {
    if (p === '/login' || p === '/register' || p === '/portal') {
      next();
      return;
    }
    if (p === '/' || p === '/verify-pin' || p === '/status-akun' || VALID_APP_ROUTES.has(segment as NavRoute)) {
      res.redirect(302, '/login');
      return;
    }
    res.redirect(302, '/login');
    return;
  }

  if (user.status !== 'aktif') {
    if (p !== '/status-akun') {
      res.redirect(302, '/status-akun');
      return;
    }
    next();
    return;
  }

  if (user.pinEnabled && !session.pinUnlocked) {
    if (p !== '/verify-pin') {
      res.redirect(302, '/verify-pin');
      return;
    }
    next();
    return;
  }

  // Fully authenticated and unlocked user must never return to login/pre-login pages
  const defaultRoute = getDefaultRouteForUserServer(user);
  if (
    p === '/' ||
    p === '/login' ||
    p === '/register' ||
    p === '/portal' ||
    p === '/verify-pin' ||
    p === '/status-akun'
  ) {
    res.redirect(302, `/${defaultRoute}`);
    return;
  }

  if (VALID_APP_ROUTES.has(segment as NavRoute)) {
    if (!canUserAccessRouteServer(user, segment as NavRoute)) {
      res.redirect(302, `/${defaultRoute}`);
      return;
    }
    next();
    return;
  }

  res.redirect(302, `/${defaultRoute}`);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    setNoStoreHeaders(res);
    next();
  });
  app.use(attachServerSessionMiddleware);

  // --- Server-side Authentication & Session APIs ---
  app.get('/api/auth/session', (req: AuthenticatedRequest, res: Response) => {
    const resolved = resolveSessionFromRequest(req);
    if (!resolved.session || !resolved.user || !resolved.token) {
      if (resolved.usedCookieAuth) {
        clearSessionCookie(req, res);
      }
      res.json({
        ok: true,
        authenticated: false,
        isPinUnlocked: false,
        sessionId: null,
        sessionToken: null,
        user: null,
        defaultRoute: null,
        users: sanitizeDirectoryForGuest(serverUsers),
        securityLogs: [],
      });
      return;
    }

    const { session, user, token } = resolved;
    const isPinUnlocked = !user.pinEnabled || session.pinUnlocked;
    const defaultRoute =
      user.status === 'aktif' && isPinUnlocked ? getDefaultRouteForUserServer(user) : null;

    res.json({
      ok: true,
      authenticated: true,
      isPinUnlocked,
      sessionId: session.sid,
      sessionToken: token,
      user: sanitizeUserForClient(user),
      defaultRoute,
      users:
        user.status === 'aktif' && isPinUnlocked
          ? serverUsers.map(sanitizeUserForClient)
          : sanitizeDirectoryForGuest(serverUsers),
      securityLogs:
        user.status === 'aktif' && isPinUnlocked ? serverSecurityLogs : [],
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    if (!checkRateLimit(getClientKey(req, 'auth-login'), 25, 60_000)) {
      res.status(429).json({ ok: false, error: 'Terlalu banyak percobaan login. Tunggu sebentar.' });
      return;
    }
    const body = req.body as { username?: unknown; password?: unknown } | undefined;
    const cleanUser = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
    const cleanPass = typeof body?.password === 'string' ? body.password : '';

    if (!cleanUser || !cleanPass) {
      res.status(400).json({ ok: false, error: 'Username dan password wajib diisi.' });
      return;
    }

    const found = serverUsers.find(
      (u) => u.username.toLowerCase() === cleanUser || u.email.toLowerCase() === cleanUser
    );
    if (!found) {
      res.status(401).json({ ok: false, error: 'Username tidak ditemukan dalam daftar pengguna terdaftar.' });
      return;
    }

    if (!verifySecretServer(cleanPass, found.passwordHash)) {
      res.status(401).json({ ok: false, error: 'Password salah untuk profil pengguna ini.' });
      return;
    }

    found.lastLoginAtMs = Date.now();
    pushServerSecurityLog(
      found.uid,
      found.namaLengkap,
      'login',
      found.uid,
      `Masuk ke profil @${found.username} (${found.role})`
    );

    const { session, token } = createServerSession(found);
    setSessionCookie(req, res, token);

    const isPinUnlocked = !found.pinEnabled || session.pinUnlocked;
    const defaultRoute =
      found.status === 'aktif' && isPinUnlocked ? getDefaultRouteForUserServer(found) : null;

    res.json({
      ok: true,
      authenticated: true,
      sessionId: session.sid,
      sessionToken: token,
      isPinUnlocked,
      defaultRoute,
      user: sanitizeUserForClient(found),
      users: isPinUnlocked && found.status === 'aktif' ? serverUsers.map(sanitizeUserForClient) : sanitizeDirectoryForGuest(serverUsers),
      securityLogs: isPinUnlocked && found.status === 'aktif' ? serverSecurityLogs : [],
    });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    if (!checkRateLimit(getClientKey(req, 'auth-register'), 15, 60_000)) {
      res.status(429).json({ ok: false, error: 'Terlalu banyak percobaan pendaftaran. Coba lagi nanti.' });
      return;
    }

    const body = req.body as {
      namaLengkap?: unknown;
      username?: unknown;
      email?: unknown;
      noHp?: unknown;
      password?: unknown;
      role?: unknown;
      desaId?: unknown;
      desaName?: unknown;
    } | undefined;

    const rawUsername = typeof body?.username === 'string' ? body.username : '';
    const cleanUsername = rawUsername.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const cleanName = typeof body?.namaLengkap === 'string' ? body.namaLengkap.trim().slice(0, 100) : '';
    const cleanEmail = typeof body?.email === 'string' ? body.email.trim().slice(0, 120) : '';
    const cleanPhone = typeof body?.noHp === 'string' ? body.noHp.trim().slice(0, 30) : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ ok: false, error: 'Nama lengkap minimal 2 karakter.' });
      return;
    }
    if (cleanUsername.length < 3) {
      res.status(400).json({ ok: false, error: 'Username minimal 3 karakter (huruf/angka/titik/garis bawah).' });
      return;
    }
    if (password.length < 4) {
      res.status(400).json({ ok: false, error: 'Password minimal 4 karakter.' });
      return;
    }
    if (serverUsers.some((u) => u.username.toLowerCase() === cleanUsername)) {
      res.status(409).json({ ok: false, error: `Username "@${cleanUsername}" sudah terdaftar.` });
      return;
    }

    const allowedPublicRoles: UserRole[] = ['pembeli', 'teknisi', 'programmer', 'akunting'];
    const requestedRole = typeof body?.role === 'string' ? (body.role as UserRole) : 'pembeli';
    const targetRole: UserRole = allowedPublicRoles.includes(requestedRole) ? requestedRole : 'pembeli';
    const isBuyerRegistration = targetRole === 'pembeli';

    const uid = `usr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const now = Date.now();
    const newUser: ServerUserRecord = {
      uid,
      namaLengkap: cleanName,
      username: cleanUsername,
      email: cleanEmail,
      noHp: cleanPhone,
      role: targetRole,
      status: isBuyerRegistration ? 'aktif' : 'pending',
      allowedModules: isBuyerRegistration ? ROLE_DEFAULT_MODULES.pembeli : [],
      isMainAdmin: false,
      passwordHash: hashSecretServer(password),
      demoPasswordHint: isBuyerRegistration ? password : undefined,
      pinEnabled: false,
      pinHash: '',
      lastLoginAtMs: now,
      createdAtMs: now,
      ...(isBuyerRegistration && typeof body?.desaId === 'number'
        ? {
            desaId: body.desaId,
            desaName: typeof body.desaName === 'string' ? body.desaName.slice(0, 120) : undefined,
          }
        : {}),
    };

    serverUsers = [...serverUsers, newUser];
    pushServerSecurityLog(
      uid,
      cleanName,
      'register',
      uid,
      isBuyerRegistration
        ? `Registrasi akun pembeli @${cleanUsername} (akses Katalog, Keranjang & Pesanan Saya)`
        : `Registrasi akun baru @${cleanUsername} (menunggu persetujuan Admin Utama)`
    );

    const { session, token } = createServerSession(newUser);
    setSessionCookie(req, res, token);

    const defaultRoute = isBuyerRegistration ? getDefaultRouteForUserServer(newUser) : null;
    res.json({
      ok: true,
      authenticated: true,
      sessionId: session.sid,
      sessionToken: token,
      isPinUnlocked: true,
      defaultRoute,
      user: sanitizeUserForClient(newUser),
      users: isBuyerRegistration ? serverUsers.map(sanitizeUserForClient) : sanitizeDirectoryForGuest(serverUsers),
      securityLogs: isBuyerRegistration ? serverSecurityLogs : [],
    });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    if (!isSameOriginMutation(req)) {
      res.status(403).json({ ok: false, error: 'Permintaan logout tidak valid untuk sesi ini.' });
      return;
    }
    if (req.authSession) {
      req.authSession.revoked = true;
      serverSessionStore.delete(req.authSession.sid);
    }
    clearSessionCookie(req, res);
    res.json({
      ok: true,
      users: sanitizeDirectoryForGuest(serverUsers),
    });
  });

  app.post('/api/auth/pin/verify', requireServerSession, (req: AuthenticatedRequest, res: Response) => {
    if (!checkRateLimit(getClientKey(req, 'pin-verify'), 20, 60_000)) {
      res.status(429).json({ ok: false, error: 'Terlalu banyak percobaan PIN. Tunggu sebentar.' });
      return;
    }
    const user = req.authUser!;
    const session = req.authSession!;
    const pin = typeof (req.body as { pin?: unknown })?.pin === 'string'
      ? (req.body as { pin: string }).pin.trim()
      : '';
    if (!user.pinEnabled) {
      session.pinUnlocked = true;
      res.json({
        ok: true,
        isPinUnlocked: true,
        defaultRoute: getDefaultRouteForUserServer(user),
        users: serverUsers.map(sanitizeUserForClient),
        securityLogs: serverSecurityLogs,
      });
      return;
    }
    if (!verifySecretServer(pin, user.pinHash)) {
      res.status(401).json({ ok: false, error: 'PIN tidak sesuai.' });
      return;
    }
    session.pinUnlocked = true;
    res.json({
      ok: true,
      isPinUnlocked: true,
      defaultRoute: user.status === 'aktif' ? getDefaultRouteForUserServer(user) : null,
      user: sanitizeUserForClient(user),
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: serverSecurityLogs,
    });
  });

  app.post('/api/auth/pin/lock', requireServerSession, (req: AuthenticatedRequest, res: Response) => {
    if (req.authUser?.pinEnabled && req.authSession) {
      req.authSession.pinUnlocked = false;
    }
    res.json({ ok: true, isPinUnlocked: !req.authUser?.pinEnabled });
  });

  app.post('/api/auth/profile', requireServerSession, requireUnlockedActiveSession, (req: AuthenticatedRequest, res: Response) => {
    const current = req.authUser!;
    const body = req.body as {
      namaLengkap?: unknown;
      username?: unknown;
      email?: unknown;
      noHp?: unknown;
    } | undefined;
    const rawUser = typeof body?.username === 'string' ? body.username : '';
    const cleanUsername = rawUser.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (cleanUsername.length < 2) {
      res.status(400).json({ ok: false, error: 'Username minimal 2 karakter.' });
      return;
    }
    if (serverUsers.some((u) => u.uid !== current.uid && u.username.toLowerCase() === cleanUsername)) {
      res.status(409).json({ ok: false, error: `Username "@${cleanUsername}" sudah digunakan pengguna lain.` });
      return;
    }
    current.namaLengkap = typeof body?.namaLengkap === 'string' && body.namaLengkap.trim()
      ? body.namaLengkap.trim().slice(0, 100)
      : current.namaLengkap;
    current.username = cleanUsername;
    current.email = typeof body?.email === 'string' && body.email.trim()
      ? body.email.trim().slice(0, 120)
      : current.email;
    current.noHp = typeof body?.noHp === 'string' ? body.noHp.trim().slice(0, 30) : current.noHp;

    res.json({
      ok: true,
      user: sanitizeUserForClient(current),
      users: serverUsers.map(sanitizeUserForClient),
    });
  });

  app.post('/api/auth/password', requireServerSession, requireUnlockedActiveSession, (req: AuthenticatedRequest, res: Response) => {
    const current = req.authUser!;
    const body = req.body as { oldPassword?: unknown; newPassword?: unknown } | undefined;
    const oldPassword = typeof body?.oldPassword === 'string' ? body.oldPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
    if (!verifySecretServer(oldPassword, current.passwordHash)) {
      res.status(400).json({ ok: false, error: 'Password lama tidak sesuai.' });
      return;
    }
    if (newPassword.length < 4) {
      res.status(400).json({ ok: false, error: 'Password baru minimal 4 karakter.' });
      return;
    }
    current.passwordHash = hashSecretServer(newPassword);
    current.demoPasswordHint = undefined;
    revokeAllUserSessions(current.uid, req.authSession?.sid);
    pushServerSecurityLog(
      current.uid,
      current.namaLengkap,
      'password_update',
      current.uid,
      `Mengubah password profil @${current.username}`
    );
    res.json({
      ok: true,
      user: sanitizeUserForClient(current),
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: serverSecurityLogs,
    });
  });

  app.post('/api/auth/pin/config', requireServerSession, requireUnlockedActiveSession, (req: AuthenticatedRequest, res: Response) => {
    const current = req.authUser!;
    const body = req.body as { enabled?: unknown; pin?: unknown } | undefined;
    const enabled = Boolean(body?.enabled);
    if (enabled) {
      const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
      if (!/^\d{4,6}$/.test(pin)) {
        res.status(400).json({ ok: false, error: 'PIN harus berupa 4 sampai 6 digit angka.' });
        return;
      }
      current.pinEnabled = true;
      current.pinHash = hashSecretServer(pin);
      if (req.authSession) req.authSession.pinUnlocked = true;
      pushServerSecurityLog(
        current.uid,
        current.namaLengkap,
        'pin_update',
        current.uid,
        'PIN keamanan profil diaktifkan/diperbarui'
      );
    } else {
      current.pinEnabled = false;
      current.pinHash = '';
      if (req.authSession) req.authSession.pinUnlocked = true;
      pushServerSecurityLog(
        current.uid,
        current.namaLengkap,
        'pin_update',
        current.uid,
        'PIN keamanan profil dinonaktifkan'
      );
    }
    res.json({
      ok: true,
      user: sanitizeUserForClient(current),
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: serverSecurityLogs,
    });
  });

  app.post('/api/auth/delete-account', requireServerSession, requireUnlockedActiveSession, (req: AuthenticatedRequest, res: Response) => {
    const current = req.authUser!;
    const body = req.body as { password?: unknown; pin?: unknown } | undefined;
    const password = typeof body?.password === 'string' ? body.password : '';
    const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';

    if (!verifySecretServer(password, current.passwordHash)) {
      res.status(400).json({ ok: false, error: 'Password tidak sesuai. Penghapusan profil dibatalkan.' });
      return;
    }
    if (current.pinEnabled && (!pin || !verifySecretServer(pin, current.pinHash))) {
      res.status(400).json({ ok: false, error: 'PIN keamanan profil tidak sesuai. Penghapusan profil dibatalkan.' });
      return;
    }

    const uid = current.uid;
    const deletedUsername = current.username;
    serverUsers = serverUsers.filter((u) => u.uid !== uid);
    serverSecurityLogs = serverSecurityLogs.filter((l) => l.uid !== uid && l.targetUid !== uid);
    revokeAllUserSessions(uid);
    clearSessionCookie(req, res);

    res.json({
      ok: true,
      deletedUid: uid,
      deletedUsername,
      users: sanitizeDirectoryForGuest(serverUsers),
    });
  });

  // --- Admin User Management Endpoints ---
  app.post('/api/auth/admin/users', requireServerSession, requireUnlockedActiveSession, requireAdminRole, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const body = req.body as {
      namaLengkap?: unknown;
      username?: unknown;
      email?: unknown;
      noHp?: unknown;
      password?: unknown;
      role?: unknown;
      status?: unknown;
      allowedModules?: unknown;
      desaId?: unknown;
      desaName?: unknown;
    } | undefined;

    const rawUsername = typeof body?.username === 'string' ? body.username : '';
    const cleanUsername = rawUsername.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
    if (cleanUsername.length < 3) {
      res.status(400).json({ ok: false, error: 'Username minimal 3 karakter.' });
      return;
    }
    const password = typeof body?.password === 'string' ? body.password : '';
    if (password.length < 4) {
      res.status(400).json({ ok: false, error: 'Password awal minimal 4 karakter.' });
      return;
    }
    if (serverUsers.some((u) => u.username.toLowerCase() === cleanUsername)) {
      res.status(409).json({ ok: false, error: `Username "@${cleanUsername}" sudah terdaftar.` });
      return;
    }

    const validRoles: UserRole[] = ['admin', 'teknisi', 'akunting', 'programmer', 'pembeli'];
    const role: UserRole = validRoles.includes(body?.role as UserRole) ? (body!.role as UserRole) : 'teknisi';
    const validStatuses: UserAccessStatus[] = ['pending', 'aktif', 'nonaktif'];
    const status: UserAccessStatus = validStatuses.includes(body?.status as UserAccessStatus)
      ? (body!.status as UserAccessStatus)
      : 'aktif';
    const rawModules = Array.isArray(body?.allowedModules)
      ? (body!.allowedModules.filter((m): m is ModuleGroupKey => typeof m === 'string') as ModuleGroupKey[])
      : ROLE_DEFAULT_MODULES[role];

    const uid = `usr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    const now = Date.now();
    const created: ServerUserRecord = {
      uid,
      namaLengkap: typeof body?.namaLengkap === 'string' ? body.namaLengkap.trim().slice(0, 100) : cleanUsername,
      username: cleanUsername,
      email: typeof body?.email === 'string' && body.email.trim() ? body.email.trim() : `${cleanUsername}@simad.desa.id`,
      noHp: typeof body?.noHp === 'string' ? body.noHp.trim() : '',
      role,
      status,
      allowedModules: enforceRoleModuleScopeServer(role, rawModules, false),
      isMainAdmin: false,
      passwordHash: hashSecretServer(password),
      demoPasswordHint: password,
      pinEnabled: false,
      pinHash: '',
      lastLoginAtMs: now,
      createdAtMs: now,
      ...(role === 'pembeli' && typeof body?.desaId === 'number'
        ? {
            desaId: body.desaId,
            desaName: typeof body.desaName === 'string' ? body.desaName : undefined,
          }
        : {}),
    };

    serverUsers = [...serverUsers, created];
    pushServerSecurityLog(
      actor.uid,
      actor.namaLengkap,
      'access_update',
      uid,
      `Menambahkan pengguna @${cleanUsername} (role ${role}, status ${status})`
    );

    res.json({
      ok: true,
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: serverSecurityLogs,
    });
  });

  app.patch('/api/auth/admin/users/:uid', requireServerSession, requireUnlockedActiveSession, requireAdminRole, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const target = serverUsers.find((u) => u.uid === req.params.uid);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const body = req.body as {
      role?: unknown;
      status?: unknown;
      allowedModules?: unknown;
      noHp?: unknown;
      desaId?: unknown;
      desaName?: unknown;
    } | undefined;

    const validRoles: UserRole[] = ['admin', 'teknisi', 'akunting', 'programmer', 'pembeli'];
    const validStatuses: UserAccessStatus[] = ['pending', 'aktif', 'nonaktif'];

    if (!target.isMainAdmin && body?.role !== undefined && !validRoles.includes(body.role as UserRole)) {
      res.status(400).json({ ok: false, error: 'Role pengguna tidak valid.' });
      return;
    }
    if (!target.isMainAdmin && body?.status !== undefined && !validStatuses.includes(body.status as UserAccessStatus)) {
      res.status(400).json({ ok: false, error: 'Status akses pengguna tidak valid.' });
      return;
    }

    const enforcedStatus: UserAccessStatus = target.isMainAdmin
      ? 'aktif'
      : (body?.status as UserAccessStatus | undefined) ?? target.status;
    const enforcedRole: UserRole = target.isMainAdmin
      ? 'admin'
      : (body?.role as UserRole | undefined) ?? target.role;
    const rawModules = Array.isArray(body?.allowedModules)
      ? (body.allowedModules.filter((m): m is ModuleGroupKey => typeof m === 'string') as ModuleGroupKey[])
      : target.allowedModules;
    const enforcedModules = enforceRoleModuleScopeServer(
      enforcedRole,
      rawModules,
      target.isMainAdmin
    );

    target.role = enforcedRole;
    target.status = enforcedStatus;
    target.allowedModules = enforcedModules;
    if (typeof body?.noHp === 'string') {
      target.noHp = body.noHp.trim().slice(0, 30);
    }
    if (enforcedRole !== 'pembeli' || body?.desaId === null) {
      target.desaId = undefined;
      target.desaName = undefined;
    } else if (typeof body?.desaId === 'number' && Number.isFinite(body.desaId)) {
      target.desaId = body.desaId;
      target.desaName = typeof body.desaName === 'string' ? body.desaName.trim().slice(0, 120) : undefined;
    }

    if (enforcedStatus !== 'aktif') {
      revokeAllUserSessions(target.uid);
    }

    pushServerSecurityLog(
      actor.uid,
      actor.namaLengkap,
      'access_update',
      target.uid,
      `Update akses ${target.namaLengkap} (@${target.username}): role ${enforcedRole}, status ${enforcedStatus}, ${enforcedModules.length} modul`
    );

    res.json({
      ok: true,
      user: actor.uid === target.uid ? sanitizeUserForClient(target) : undefined,
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: serverSecurityLogs,
    });
  });

  app.post('/api/auth/admin/users/:uid/reset-password', requireServerSession, requireUnlockedActiveSession, requireAdminRole, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const target = serverUsers.find((u) => u.uid === req.params.uid);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Pengguna tidak ditemukan.' });
      return;
    }
    const newPassword = typeof (req.body as { newPassword?: unknown })?.newPassword === 'string'
      ? (req.body as { newPassword: string }).newPassword
      : '';
    if (newPassword.length < 4) {
      res.status(400).json({ ok: false, error: 'Password baru minimal 4 karakter.' });
      return;
    }
    target.passwordHash = hashSecretServer(newPassword);
    target.demoPasswordHint = newPassword;
    revokeAllUserSessions(target.uid, target.uid === actor.uid ? req.authSession?.sid : undefined);
    pushServerSecurityLog(
      actor.uid,
      actor.namaLengkap,
      'password_update',
      target.uid,
      `Admin mereset password akun @${target.username}`
    );
    res.json({
      ok: true,
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: serverSecurityLogs,
    });
  });

  app.post('/api/auth/admin/users/:uid/reset-pin', requireServerSession, requireUnlockedActiveSession, requireAdminRole, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const target = serverUsers.find((u) => u.uid === req.params.uid);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Pengguna tidak ditemukan.' });
      return;
    }
    target.pinEnabled = false;
    target.pinHash = '';
    pushServerSecurityLog(
      actor.uid,
      actor.namaLengkap,
      'pin_update',
      target.uid,
      `Admin menonaktifkan/reset PIN keamanan @${target.username}`
    );
    res.json({
      ok: true,
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: serverSecurityLogs,
    });
  });

  app.delete('/api/auth/admin/users/:uid', requireServerSession, requireUnlockedActiveSession, requireAdminRole, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const target = serverUsers.find((u) => u.uid === req.params.uid);
    if (!target || target.isMainAdmin || target.uid === actor.uid) {
      res.status(400).json({ ok: false, error: 'Pengguna tidak dapat dihapus.' });
      return;
    }
    serverUsers = serverUsers.filter((u) => u.uid !== target.uid);
    revokeAllUserSessions(target.uid);
    pushServerSecurityLog(
      actor.uid,
      actor.namaLengkap,
      'status_update',
      target.uid,
      `Menghapus akun @${target.username} dari daftar pengguna`
    );
    res.json({
      ok: true,
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: serverSecurityLogs,
    });
  });

  app.post('/api/auth/admin/reset-accounts', requireServerSession, requireUnlockedActiveSession, requireAdminRole, (req: AuthenticatedRequest, res: Response) => {
    const actor = req.authUser!;
    const logoutAfterReset = Boolean((req.body as { logoutAfterReset?: unknown })?.logoutAfterReset);
    serverUsers = buildInitialServerUsers();
    serverSecurityLogs = [];
    for (const [sid] of serverSessionStore.entries()) {
      serverSessionStore.delete(sid);
    }

    if (logoutAfterReset) {
      clearSessionCookie(req, res);
      res.json({
        ok: true,
        authenticated: false,
        users: sanitizeDirectoryForGuest(serverUsers),
        securityLogs: [],
      });
      return;
    }

    const nextUser = serverUsers.find((u) => u.uid === actor.uid) ?? serverUsers[0];
    const { session, token } = createServerSession(nextUser);
    setSessionCookie(req, res, token);
    res.json({
      ok: true,
      authenticated: true,
      sessionId: session.sid,
      sessionToken: token,
      isPinUnlocked: !nextUser.pinEnabled || session.pinUnlocked,
      defaultRoute: getDefaultRouteForUserServer(nextUser),
      user: sanitizeUserForClient(nextUser),
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: [],
    });
  });

  app.post('/api/auth/admin/restore-snapshot', requireServerSession, requireUnlockedActiveSession, requireAdminRole, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as {
      registeredUsers?: Array<Partial<ServerUserRecord>>;
      securityLogs?: ServerSecurityLogEntry[];
    } | undefined;
    if (!Array.isArray(body?.registeredUsers) || body.registeredUsers.length === 0) {
      res.status(400).json({ ok: false, error: 'Snapshot akun tidak valid.' });
      return;
    }
    const validRoles: UserRole[] = ['admin', 'teknisi', 'akunting', 'programmer', 'pembeli'];
    const validStatuses: UserAccessStatus[] = ['pending', 'aktif', 'nonaktif'];
    const existingByUid = new Map(serverUsers.map((u) => [u.uid, u]));
    const seenUids = new Set<string>();
    const nextUsers: ServerUserRecord[] = [];
    for (const item of body.registeredUsers) {
      if (
        !item ||
        typeof item.uid !== 'string' ||
        typeof item.username !== 'string' ||
        item.uid === 'usr_supervisor' ||
        (item.role as string) === 'supervisor'
      ) {
        continue;
      }
      const cleanUid = item.uid.trim().slice(0, 80);
      const cleanUsername = item.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 60);
      if (!cleanUid || cleanUsername.length < 2 || seenUids.has(cleanUid)) {
        continue;
      }
      seenUids.add(cleanUid);
      const prev = existingByUid.get(cleanUid);
      const isMainAdmin =
        cleanUid === 'usr_admin_utama' || cleanUid === 'usr_admin'
          ? true
          : Boolean(item.isMainAdmin && prev?.isMainAdmin);
      const candidateRole = validRoles.includes(item.role as UserRole)
        ? (item.role as UserRole)
        : prev?.role ?? 'pembeli';
      const role: UserRole = isMainAdmin ? 'admin' : candidateRole;
      const candidateStatus = validStatuses.includes(item.status as UserAccessStatus)
        ? (item.status as UserAccessStatus)
        : prev?.status ?? 'aktif';
      const status: UserAccessStatus = isMainAdmin ? 'aktif' : candidateStatus;
      const rawModules = Array.isArray(item.allowedModules)
        ? (item.allowedModules.filter((m): m is ModuleGroupKey => typeof m === 'string') as ModuleGroupKey[])
        : prev?.allowedModules ?? ROLE_DEFAULT_MODULES[role];
      const allowedModules = enforceRoleModuleScopeServer(role, rawModules, isMainAdmin);
      nextUsers.push({
        uid: cleanUid,
        namaLengkap:
          typeof item.namaLengkap === 'string' && item.namaLengkap.trim()
            ? item.namaLengkap.trim().slice(0, 100)
            : prev?.namaLengkap || cleanUsername,
        username: cleanUsername,
        email:
          typeof item.email === 'string' && item.email.trim()
            ? item.email.trim().slice(0, 120)
            : prev?.email || `${cleanUsername}@simad.desa.id`,
        noHp: typeof item.noHp === 'string' ? item.noHp.trim().slice(0, 30) : prev?.noHp ?? '',
        role,
        status,
        allowedModules,
        isMainAdmin,
        passwordHash: prev?.passwordHash || hashSecretServer(typeof item.demoPasswordHint === 'string' && item.demoPasswordHint ? item.demoPasswordHint : 'simad123'),
        demoPasswordHint: typeof item.demoPasswordHint === 'string' ? item.demoPasswordHint : prev?.demoPasswordHint,
        pinEnabled: Boolean(item.pinEnabled && prev?.pinHash),
        pinHash: prev?.pinHash || '',
        lastLoginAtMs: typeof item.lastLoginAtMs === 'number' && Number.isFinite(item.lastLoginAtMs) ? item.lastLoginAtMs : Date.now(),
        createdAtMs: typeof item.createdAtMs === 'number' && Number.isFinite(item.createdAtMs) ? item.createdAtMs : Date.now(),
        ...(role === 'pembeli' && typeof item.desaId === 'number' && Number.isFinite(item.desaId)
          ? {
              desaId: item.desaId,
              desaName: typeof item.desaName === 'string' ? item.desaName.trim().slice(0, 120) : undefined,
            }
          : {}),
      });
    }
    if (nextUsers.length === 0) {
      res.status(400).json({ ok: false, error: 'Snapshot tidak mengandung akun pengguna yang valid.' });
      return;
    }
    if (!nextUsers.some((u) => (u.isMainAdmin || u.role === 'admin') && u.status === 'aktif')) {
      res.status(400).json({ ok: false, error: 'Snapshot harus memiliki minimal satu akun Admin yang aktif.' });
      return;
    }
    serverUsers = nextUsers;
    if (Array.isArray(body.securityLogs)) {
      serverSecurityLogs = body.securityLogs
        .filter((l) => l && typeof l.id === 'string' && typeof l.summary === 'string')
        .slice(0, 60);
    }
    res.json({
      ok: true,
      users: serverUsers.map(sanitizeUserForClient),
      securityLogs: serverSecurityLogs,
    });
  });

  app.get('/api/sid/direktori-desa', requireServerSession, requireUnlockedActiveSession, async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1';
    const now = Date.now();

    if (
      !forceRefresh &&
      directoryCache &&
      now - directoryCache.fetchedAtMs < DIRECTORY_CACHE_TTL_MS
    ) {
      res.json({
        ok: true,
        sourceUrl: `${SID_DIRECTORY_ORIGIN}${SID_DIRECTORY_PATH}`,
        fetchedAt: directoryCache.fetchedAt,
        cached: true,
        total: directoryCache.items.length,
        items: directoryCache.items,
      });
      return;
    }

    if (forceRefresh && !checkRateLimit(getClientKey(req, 'dir-refresh'), 6, 60_000)) {
      if (directoryCache) {
        res.json({
          ok: true,
          sourceUrl: `${SID_DIRECTORY_ORIGIN}${SID_DIRECTORY_PATH}`,
          fetchedAt: directoryCache.fetchedAt,
          cached: true,
          warning: 'Terlalu sering memuat ulang direktori. Menampilkan data cache terbaru.',
          total: directoryCache.items.length,
          items: directoryCache.items,
        });
        return;
      }
      res.status(429).json({
        ok: false,
        error: 'Terlalu banyak permintaan sinkronisasi. Coba lagi dalam beberapa saat.',
      });
      return;
    }

    try {
      const items = await fetchSidDirectoryFromUpstream();
      if (items.length === 0) {
        throw new Error('Struktur data direktori desa tidak mengembalikan baris desa.');
      }
      const fetchedAt = formatWibTimestamp();
      directoryCache = { fetchedAt, fetchedAtMs: Date.now(), items };
      res.json({
        ok: true,
        sourceUrl: `${SID_DIRECTORY_ORIGIN}${SID_DIRECTORY_PATH}`,
        fetchedAt,
        cached: false,
        total: items.length,
        items,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi server direktori SID';
      if (directoryCache) {
        res.json({
          ok: true,
          sourceUrl: `${SID_DIRECTORY_ORIGIN}${SID_DIRECTORY_PATH}`,
          fetchedAt: directoryCache.fetchedAt,
          cached: true,
          stale: true,
          warning: `Gagal memperbarui langsung (${message}). Menampilkan cache terakhir.`,
          total: directoryCache.items.length,
          items: directoryCache.items,
        });
        return;
      }
      res.status(502).json({
        ok: false,
        error: `Tidak dapat mengambil data dari sid.clasnet.co.id/direktori-desa (${message}).`,
      });
    }
  });

  app.post('/api/sid/check-domain', requireServerSession, requireUnlockedActiveSession, async (req: Request, res: Response) => {
    if (!checkRateLimit(getClientKey(req, 'domain-check'), 20, 60_000)) {
      res.status(429).json({
        ok: false,
        error: 'Batas pengecekan domain per menit tercapai. Tunggu sebentar lalu coba lagi.',
      });
      return;
    }

    const body = req.body as { domain?: unknown; domains?: unknown } | undefined;
    let rawList: string[] = [];
    if (typeof body?.domain === 'string') {
      rawList = [body.domain];
    } else if (Array.isArray(body?.domains)) {
      rawList = body.domains.filter((item): item is string => typeof item === 'string');
    }

    const trimmedList = rawList
      .map((s) => s.trim().slice(0, 260))
      .slice(0, MAX_DOMAINS_PER_BATCH);

    if (trimmedList.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'Masukkan minimal satu domain desa untuk diperiksa.',
      });
      return;
    }

    const results = await runWithConcurrency(trimmedList, 5, checkSingleDomain);
    res.json({
      ok: true,
      checkedAt: formatWibTimestamp(),
      results,
    });
  });

  // Server-side HTML navigation guard & no-store middleware (redirects authenticated users away from /login, /register, /portal, and unauthenticated users to /login)
  app.use(navigationGuardMiddleware);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'simad-disable-hmr-ws',
          enforce: 'post',
          config() {
            return {
              server: {
                hmr: false,
                ws: false,
                watch: null,
              },
            };
          },
          transform(code, id) {
            const normalizedId = id.replace(/\\/g, '/');
            if (normalizedId.endsWith('/vite/dist/client/client.mjs')) {
              const startMarker = 'const transport = normalizeModuleRunnerTransport((() => {';
              const endMarker = '})());\nlet willUnload = false;';
              const startIdx = code.indexOf(startMarker);
              const endIdx = code.indexOf(endMarker, startIdx);
              if (startIdx !== -1 && endIdx !== -1) {
                const replacement =
                  'const transport = normalizeModuleRunnerTransport({\n' +
                  '\tasync connect() {},\n' +
                  '\tasync disconnect() {},\n' +
                  '\tsend() {},\n' +
                  '});\n' +
                  'let willUnload = false;';
                const patched = code.slice(0, startIdx) + replacement + code.slice(endIdx + endMarker.length);
                return { code: patched, map: null };
              }
              // Fallback for other Vite client builds: ignore SendBeforeConnectError after skipping WS connect
              let patched = code.replace(
                'transport.connect(createHMRHandler(handleMessage));',
                '/* HMR disabled in middlewareMode: skip WebSocket connection */'
              );
              patched = patched.replace(
                'this.logger.error(err);',
                'if (err?.name !== "SendBeforeConnectError") this.logger.error(err);'
              );
              if (patched !== code) {
                return { code: patched, map: null };
              }
            }
            return null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      setNoStoreHeaders(res);
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build belum tersedia.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIMAD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
