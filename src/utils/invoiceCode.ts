import type { DesaItem } from '../types/simad';

/**
 * Menghasilkan 3 huruf konsonan/awal unik dari nama desa (tanpa awalan "Desa ").
 * Contoh: Susukan -> SSK, Purwonegoro -> PWN, Klampok -> KLP, Mandiraja Kulon -> MDK.
 */
function extractDesaLetters(namaDesa: string): string {
  const cleaned = namaDesa
    .trim()
    .replace(/^(pemerintah\s+desa|pemdes|desa|kelurahan|kel\.?)\s+/i, '')
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .trim();

  if (!cleaned || cleaned === 'BELUM DITENTUKAN' || cleaned === 'PRIBADI') {
    return 'PRB';
  }

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    // Gabungkan inisial kata + konsonan awal kata pertama agar singkatan intuitif
    const first = words[0];
    const second = words[1];
    const firstConsonants = first.replace(/[AIUEO]/g, '');
    const c1 = first[0] ?? 'X';
    const c2 = (firstConsonants[1] ?? first[1] ?? second[0] ?? 'X');
    const c3 = second[0] ?? 'X';
    return `${c1}${c2}${c3}`.slice(0, 3).padEnd(3, 'X');
  }

  const single = words[0] ?? 'DSA';
  const firstChar = single[0] ?? 'D';
  const restConsonants = single.slice(1).replace(/[AIUEO]/g, '');
  const restAll = single.slice(1);
  const picked = (firstChar + restConsonants + restAll).replace(/\s/g, '');
  return picked.slice(0, 3).padEnd(3, 'X');
}

/**
 * Menghasilkan kode unik per desa, misal:
 * - Desa Susukan (id 1) -> SSK01
 * - Desa Klampok (id 3) -> KLP03
 * - Desa Mandiraja Kulon (id 5) -> MDK05
 * - Desa Madukara (id 9) -> MDK09 (tidak bentrok meski inisial mirip)
 * - Input manual / non-master -> <3HURUF>00
 */
export function getDesaCode(namaDesa: string, desaId?: number | null): string {
  const letters = extractDesaLetters(namaDesa);
  if (desaId != null && Number.isFinite(desaId) && desaId > 0) {
    return `${letters}${String(desaId).padStart(2, '0')}`;
  }
  return `${letters}00`;
}

/**
 * Mengambil kode desa dari record order/transaksi atau menghitung fallback-nya dari master desa.
 */
export function resolveDesaCodeFromMaster(
  desaId: number | null | undefined,
  namaDesa: string | undefined,
  desaList?: Pick<DesaItem, 'id' | 'nama_desa'>[],
  explicitCode?: string
): string {
  if (explicitCode && explicitCode.trim()) return explicitCode.trim().toUpperCase();
  const matched = desaId != null ? desaList?.find((d) => d.id === desaId) : undefined;
  return getDesaCode(matched?.nama_desa || namaDesa || 'Desa', matched?.id ?? desaId ?? null);
}

/**
 * Menghasilkan Kode Order unik per desa dengan penomoran urut per desa per tahun.
 * Format: ORD-<KODE_DESA>-<TAHUN>-<URUT4> (contoh: ORD-SSK01-2026-0001)
 */
export function generateDesaOrderCode(
  existingOrderCodes: string[],
  desaId: number | null,
  namaDesa: string,
  year: number = new Date().getFullYear()
): { orderCode: string; kodeDesa: string } {
  const kodeDesa = getDesaCode(namaDesa, desaId);
  const prefix = `ORD-${kodeDesa}-${year}-`;
  let maxSeq = 0;

  for (const code of existingOrderCodes) {
    if (code.toUpperCase().startsWith(prefix)) {
      const tail = code.slice(prefix.length);
      const parsed = Number.parseInt(tail, 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(4, '0');
  return {
    orderCode: `${prefix}${nextSeq}`,
    kodeDesa,
  };
}

/**
 * Menghasilkan Nomor Invoice resmi unik per desa dengan penomoran urut per desa per tahun.
 * Format: INV-<KODE_DESA>-<TAHUN>-<URUT4> (contoh: INV-SSK01-2026-0001)
 */
export function generateDesaInvoiceCode(
  existingInvoices: string[],
  desaId: number,
  namaDesa: string,
  year: number = new Date().getFullYear()
): { invoiceCode: string; kodeDesa: string } {
  const kodeDesa = getDesaCode(namaDesa, desaId);
  const prefix = `INV-${kodeDesa}-${year}-`;
  let maxSeq = 0;

  for (const inv of existingInvoices) {
    if (inv.toUpperCase().startsWith(prefix)) {
      const tail = inv.slice(prefix.length);
      const parsed = Number.parseInt(tail, 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(4, '0');
  return {
    invoiceCode: `${prefix}${nextSeq}`,
    kodeDesa,
  };
}

/**
 * Menormalkan nomor WhatsApp/HP ke format digit "08..." agar pencocokan aman & konsisten.
 */
export function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('62') && digits.length >= 10) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}
