export type PortalOrderSourceType = 'produk' | 'layanan';

export type PortalOrderPaymentMethod = 'tunai' | 'dp_pelunasan' | 'tempo';

export type PortalOrderStatus = 'menunggu' | 'dikonversi' | 'ditolak';

export interface PortalCartItem {
  key: string;
  sourceType: PortalOrderSourceType;
  sourceId: number;
  kode: string;
  nama: string;
  satuan: string;
  harga: number;
  qty: number;
  gambarUrl?: string;
}

export type PortalOrderChannel = 'portal_publik' | 'pembeli_login';

/** Jalur pembayaran pesanan portal */
export type PortalJalurPembayaran = 'TRANSFER_BANK' | 'TUNAI';

/** Tahapan status pembayaran untuk skema DP / Cicilan / Tempo (transfer bank) */
export type PortalStatusPembayaran =
  | 'MENUNGGU_PEMBAYARAN_DP'
  | 'MENUNGGU_VERIFIKASI_DP'
  | 'DP_DIVERIFIKASI'
  | 'TERVERIFIKASI_SEMENTARA'
  | 'DP_DITOLAK'
  | 'MENUNGGU_VERIFIKASI_PELUNASAN'
  | 'LUNAS';

export interface PortalRekeningSnapshot {
  /** ID rekening bank admin di master data; null jika memakai fallback default */
  rekeningId: number | null;
  namaBank: string;
  nomorRekening: string;
  atasNama: string;
}

export interface PortalVerifikasiPembayaran {
  status: 'terverifikasi' | 'ditolak';
  waktuIso: string;
  oleh: string;
  catatan?: string;
}

export interface PortalPembayaranRiwayat {
  id: number;
  tahapKe: number;
  jenis: 'dp' | 'cicilan' | 'pelunasan' | 'penuh';
  nominal: number;
  waktuPengajuanIso: string;
  pengirimBank: string;
  pengirimAtasNama: string;
  referensiTransfer: string;
  catatanTransfer?: string;
  buktiTransferDataUrl?: string;
  buktiTransferFileName?: string;
  status: 'menunggu_verifikasi' | 'terverifikasi_sementara' | 'terverifikasi_lunas' | 'ditolak';
  verifikasi?: PortalVerifikasiPembayaran;
}

/** Detail skema pembayaran yang dibawa saat checkout (khusus DP + Pelunasan / Tempo / transfer bank) */
export interface PortalDetailPembayaran {
  jalurPembayaran: PortalJalurPembayaran;
  dpPersen: number;
  nominalDp: number;
  sisaPelunasan: number;
  statusPembayaran: PortalStatusPembayaran;
  rekeningAdmin: PortalRekeningSnapshot;
}

export interface PortalOrderRecord {
  id: number;
  orderCode: string;
  /** Kode unik desa pemesan (misal SSK01, KLP03) untuk filter admin & pemisahan invoice */
  kodeDesa?: string;
  createdAtIso: string;
  desaId: number | null;
  namaDesa: string;
  kecamatan: string;
  namaPemesan: string;
  jabatanPemesan: string;
  noWhatsapp: string;
  metodePembayaran: PortalOrderPaymentMethod;
  catatan: string;
  items: PortalCartItem[];
  subtotalSebelumDiskon?: number;
  diskonNominal?: number;
  diskonPersen?: number;
  promoJudul?: string;
  totalEstimasi: number;
  status: PortalOrderStatus;
  /** Saluran pesanan: portal publik (tanpa login) atau pembeli yang sedang login */
  channel?: PortalOrderChannel;
  /** UID akun pembeli (role "pembeli") jika pesanan dibuat dari katalog dalam aplikasi */
  buyerUid?: string;
  buyerUsername?: string;
  /** Skema pembayaran transfer DP + Pelunasan / Tempo (hanya diisi jika jalur transfer) */
  jalurPembayaran?: PortalJalurPembayaran;
  statusPembayaran?: PortalStatusPembayaran;
  /** Snapshot rekening admin utama saat pesanan dibuat (agar tidak berubah jika rekening diedit kemudian) */
  rekeningAdmin?: PortalRekeningSnapshot;
  dpPersen?: number;
  nominalDp?: number;
  /** Akumulasi total nominal yang SUDAH diverifikasi admin sejauh ini */
  totalTerbayar?: number;
  sisaPelunasan?: number;
  dpDikonfirmasiIso?: string;
  pelunasanDikonfirmasiIso?: string;
  pengirimBank?: string;
  pengirimAtasNama?: string;
  referensiTransfer?: string;
  catatanTransfer?: string;
  buktiTransferDataUrl?: string;
  buktiTransferFileName?: string;
  verifikasiDp?: PortalVerifikasiPembayaran;
  verifikasiPelunasan?: PortalVerifikasiPembayaran;
  /** Pengajuan pembayaran cicilan/DP/pelunasan yang sedang menunggu verifikasi admin */
  pembayaranPending?: PortalPembayaranRiwayat;
  /** Riwayat seluruh cicilan/pembayaran desa yang pernah diajukan */
  riwayatPembayaran?: PortalPembayaranRiwayat[];
  convertedInvoice?: string;
  convertedTransaksiId?: number;
  convertedAtIso?: string;
  convertedBy?: string;
  rejectionReason?: string;
  /** Status pelacakan pengiriman (online-shop style tracking) */
  shipmentStage?: PortalShipmentStage;
  shipmentResi?: string;
  shipmentKurir?: string;
  shipmentKurirHp?: string;
  shipmentCurrentLocation?: string;
  shipmentEstimasiTiba?: string;
  shipmentProgressPct?: number;
  shipmentHistory?: PortalShipmentEvent[];
  shipmentReceivedBy?: string;
  shipmentReceivedIso?: string;
}

export type PortalShipmentStage = 'proses' | 'kirim' | 'sampai';

/**
 * Memetakan status pengiriman lama (multi-tahap) ke 3 tahap standar: proses, kirim, sampai.
 */
export function normalizeShipmentStage(raw?: string | null): PortalShipmentStage {
  if (raw === 'sampai' || raw === 'tiba_di_desa' || raw === 'selesai_diterima') {
    return 'sampai';
  }
  if (raw === 'kirim' || raw === 'dalam_perjalanan' || raw === 'menuju_desa' || raw === 'tertunda') {
    return 'kirim';
  }
  return 'proses';
}

export interface PortalShipmentEvent {
  stage: PortalShipmentStage;
  waktuIso: string;
  lokasi: string;
  keterangan: string;
  petugas?: string;
}
