import type { BankItem, PengaturanPembayaran } from '../types/simad';
import type { PortalRekeningSnapshot, PortalStatusPembayaran } from '../types/portalOrder';

/**
 * Konfigurasi aman (fallback) jika Admin Utama belum mengatur rekening portal
 * atau belum ada rekening bank aktif di master data Keuangan → Bank.
 */
export const FALLBACK_REKENING_ADMIN: PortalRekeningSnapshot & { dpPersen: number } = {
  rekeningId: null,
  namaBank: 'Bank Syariah Indonesia (BSI)',
  nomorRekening: '721188990011',
  atasNama: 'PT Clasnet - SIMAD Desa Online',
  dpPersen: 30,
};

export const DEFAULT_DP_PERSEN = 30;

/** Rekening admin utama yang sudah diresolve + sumber datanya */
export interface RekeningAdminUtama extends PortalRekeningSnapshot {
  dpPersen: number;
  /** dari mana rekening berasal: pilihan admin / otomatis / fallback default */
  sumber: 'pengaturan_admin' | 'otomatis' | 'fallback';
}

/**
 * Resolve rekening admin utama untuk portal pembeli.
 * Prioritas: rekening yang dipilih admin → rekening Operasional aktif pertama →
 * rekening aktif pertama → konfigurasi fallback.
 */
export function resolveRekeningAdminUtama(
  bankList: BankItem[],
  pengaturan: PengaturanPembayaran | undefined
): RekeningAdminUtama {
  const dpPersen = Math.min(100, Math.max(1, Math.round(pengaturan?.dpPersenDefault || DEFAULT_DP_PERSEN)));

  const byId =
    pengaturan?.rekeningUtamaId != null
      ? bankList.find((b) => b.id === pengaturan.rekeningUtamaId && b.status === 'aktif')
      : undefined;
  const auto =
    bankList.find((b) => b.status === 'aktif' && b.jenis === 'Operasional') ??
    bankList.find((b) => b.status === 'aktif');

  const terpilih = byId ?? auto;
  if (!terpilih) {
    return { ...FALLBACK_REKENING_ADMIN, dpPersen, sumber: 'fallback' };
  }

  return {
    rekeningId: terpilih.id,
    namaBank: terpilih.nama_bank,
    nomorRekening: terpilih.nomor_rekening,
    atasNama: terpilih.atas_nama,
    dpPersen,
    sumber: byId ? 'pengaturan_admin' : 'otomatis',
  };
}

/** Snapshot rekening untuk disimpan ke pesanan (tidak berubah walau rekening diedit belakangan) */
export function toRekeningSnapshot(rekening: RekeningAdminUtama): PortalRekeningSnapshot {
  return {
    rekeningId: rekening.rekeningId,
    namaBank: rekening.namaBank,
    nomorRekening: rekening.nomorRekening,
    atasNama: rekening.atasNama,
  };
}

/** Nomor rekening tanpa spasi/karakter non-digit — untuk tombol "Salin No. Rek" */
export function nomorRekeningBersih(nomor: string): string {
  return nomor.replace(/[^0-9]/g, '');
}

const LABEL_STATUS_PEMBAYARAN: Record<PortalStatusPembayaran, string> = {
  MENUNGGU_PEMBAYARAN_DP: 'Menunggu Pembayaran (Belum Lunas)',
  MENUNGGU_VERIFIKASI_DP: 'Menunggu Verifikasi Pembayaran',
  DP_DIVERIFIKASI: 'Terverifikasi Sementara (Belum Lunas)',
  TERVERIFIKASI_SEMENTARA: 'Terverifikasi Sementara (Belum Lunas)',
  DP_DITOLAK: 'Bukti Transfer Ditolak',
  MENUNGGU_VERIFIKASI_PELUNASAN: 'Menunggu Verifikasi Cicilan',
  LUNAS: 'Lunas',
};

export function labelStatusPembayaran(status: PortalStatusPembayaran): string {
  return LABEL_STATUS_PEMBAYARAN[status];
}

/** Kelas Tailwind badge untuk tiap status pembayaran */
export function badgeClassStatusPembayaran(status: PortalStatusPembayaran): string {
  switch (status) {
    case 'LUNAS':
      return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
    case 'DP_DIVERIFIKASI':
    case 'TERVERIFIKASI_SEMENTARA':
      return 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300';
    case 'DP_DITOLAK':
      return 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
    default:
      return 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
  }
}

export function isVerifiedPartialStatus(status?: PortalStatusPembayaran): boolean {
  return status === 'DP_DIVERIFIKASI' || status === 'TERVERIFIKASI_SEMENTARA';
}

export function isPendingVerifyStatus(status?: PortalStatusPembayaran): boolean {
  return status === 'MENUNGGU_VERIFIKASI_DP' || status === 'MENUNGGU_VERIFIKASI_PELUNASAN';
}

