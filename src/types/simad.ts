export type NavRoute =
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

export type UserRole =
  | 'admin'
  | 'teknisi'
  | 'akunting'
  | 'programmer'
  | 'pembeli';

export type ModuleGroupKey =
  | 'dashboard'
  | 'transaksi'
  | 'keuangan'
  | 'master_data'
  | 'maintenance'
  | 'manajemen'
  | 'portal_pembeli';

export type UserAccessStatus = 'pending' | 'aktif' | 'nonaktif';

export interface SimadCloudUser {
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
  /** Opsional: ikatan akun pembeli/perwakilan ke satu desa untuk isolasi pesanan */
  desaId?: number;
  desaName?: string;
}

export interface SecurityLogEntry {
  id: string;
  uid: string;
  actorName: string;
  action: 'login' | 'register' | 'pin_update' | 'password_update' | 'access_update' | 'status_update';
  targetUid: string;
  summary: string;
  createdAtMs: number;
}

export interface DesaItem {
  id: number;
  nama_desa: string;
  alamat: string;
  kecamatan: string;
  kabupaten: string;
  provinsi: string;
  latitude: number;
  longitude: number;
  nama_kepala_desa: string;
  no_hp_kepala_desa: string;
  nama_admin_it: string;
  email_desa: string;
  domain: string;
  limit_kredit: number;
  status: 'aktif' | 'nonaktif';
  opendata_sync: 'sinkron' | 'pending' | 'belum';
  last_sync: string;
  last_checked?: string;
  sync_reason?: string;
  domain_http_status?: number | null;
  penduduk_label?: string;
  sid_db_status?: 'sudah' | 'belum';
  sid_developer?: string;
  sid_stars?: number;
  sid_synced_from_directory?: boolean;
}

export interface WebsiteSyncAlert {
  id: string;
  desa_id: number;
  nama_desa: string;
  kecamatan: string;
  domain: string;
  status: 'pending' | 'belum';
  alasan: string;
  created_at: string;
  created_at_ms: number;
  read_by_uids: string[];
  resolved: boolean;
  resolved_at?: string;
  source: 'domain_check' | 'directory_sync' | 'manual_status';
}

export interface KategoriItem {
  id: number;
  nama_kategori: string;
  deskripsi: string;
  status: 'aktif' | 'nonaktif';
}

export interface ProdukItem {
  id: number;
  kode_produk: string;
  nama_produk: string;
  kategori_id: number;
  vendor_id: number | null;
  jenis: 'barang_it' | 'atk' | 'layanan';
  harga_satuan: number;
  harga_grosir: number;
  satuan: string;
  stok_minimal: number;
  stok_tersedia: number;
  status: 'aktif' | 'nonaktif';
  gambar_url?: string;
}

export interface VendorItem {
  id: number;
  kode_vendor: string;
  nama_vendor: string;
  kota: string;
  nama_kontak: string;
  no_hp: string;
  email: string;
  status: 'aktif' | 'nonaktif';
}

export interface LayananItem {
  id: number;
  kode_layanan: string;
  nama_layanan: string;
  kategori: string;
  harga: number;
  durasi: string;
  deskripsi: string;
  status: 'aktif' | 'nonaktif';
}

export interface TransaksiItem {
  id: number;
  nomor_invoice: string;
  kode_desa?: string;
  desa_id: number;
  tanggal: string;
  metode_pembayaran: 'tunai' | 'dp_pelunasan' | 'tempo';
  total_amount: number;
  dp_amount: number;
  sisa_amount: number;
  jatuh_tempo: string | null;
  status_transaksi: 'selesai' | 'diproses' | 'dibatalkan';
  status_pembayaran: 'lunas' | 'dp' | 'belum_bayar';
  catatan: string;
  items: { produk_id: number; nama_item: string; qty: number; harga: number }[];
}

export interface PenerimaanLogItem {
  id: number;
  tanggal: string;
  nomor_surat_jalan: string;
  petugas: string;
  catatan: string;
  items: {
    produk_id: number;
    nama_produk: string;
    qty_diterima: number;
    qty_rusak: number;
  }[];
}

export interface PembelianItem {
  id: number;
  nomor_po: string;
  vendor_id: number;
  tanggal_po: string;
  total_amount: number;
  status_pembayaran: 'lunas' | 'belum_lunas';
  payment_bank_id?: number;
  payment_date?: string;
  status_penerimaan: 'diterima' | 'sebagian' | 'menunggu';
  catatan: string;
  items: {
    produk_id: number;
    nama_produk: string;
    qty: number;
    harga: number;
    qty_diterima?: number;
    qty_rusak?: number;
  }[];
  riwayat_penerimaan?: PenerimaanLogItem[];
}

export interface PiutangPengajuanBayar {
  id: number;
  tanggal_iso: string;
  nominal: number;
  bank_tujuan_id: number;
  pengirim_bank: string;
  pengirim_atas_nama: string;
  referensi_transfer?: string;
  catatan?: string;
  bukti_data_url?: string;
  bukti_file_name?: string;
  oleh_user: string;
  status: 'menunggu_verifikasi' | 'disetujui' | 'ditolak';
  diverifikasi_oleh?: string;
  diverifikasi_iso?: string;
  catatan_admin?: string;
}

export interface PiutangItem {
  id: number;
  transaksi_id: number;
  nomor_invoice: string;
  desa_id: number;
  jumlah_awal: number;
  sisa_piutang: number;
  tanggal_jatuh_tempo: string;
  status: 'belum_lunas' | 'lunas' | 'dibatalkan';
  konfirmasi_bayar?: PiutangPengajuanBayar;
  riwayat_bayar?: PiutangPengajuanBayar[];
}

export interface BankItem {
  id: number;
  kode_bank: string;
  nama_bank: string;
  jenis: 'Operasional' | 'Penampungan' | 'Kas Tunai';
  nomor_rekening: string;
  atas_nama: string;
  saldo_awal: number;
  status: 'aktif' | 'nonaktif';
}

export interface MutasiKasItem {
  id: number;
  bank_id: number;
  tanggal: string;
  jenis: 'pemasukan' | 'pengeluaran';
  nominal: number;
  keterangan: string;
  referensi: string;
}

/** Pengaturan pembayaran portal pembeli (diatur oleh Admin Utama) */
export interface PengaturanPembayaran {
  /** ID rekening bank yang dipakai sebagai rekening admin utama; null = otomatis pilih rekening operasional aktif */
  rekeningUtamaId: number | null;
  /** Persentase DP default skema DP + Pelunasan (1-100) */
  dpPersenDefault: number;
}

export interface PeralatanItem {
  id: number;
  kode: string;
  nama_peralatan: string;
  kategori: string;
  kondisi: 'Baik' | 'Perlu Servis' | 'Rusak';
  status: 'Tersedia' | 'Dipinjam' | 'Maintenance';
  lokasi: string;
}

export interface BiayaItem {
  id: number;
  kode: string;
  nama_biaya: string;
  kategori: 'Transportasi' | 'Operasional' | 'Hosting & Domain' | 'Lainnya';
  tarif_standar: number;
  satuan: string;
  status: 'aktif' | 'nonaktif';
}

export interface WebsiteDesaItem {
  id: number;
  desa_id: number;
  domain: string;
  paket: string;
  ssl_aktif: boolean;
  expired_date: string;
  status: 'aktif' | 'suspended';
}

export interface MaintenanceChecklist {
  install_website: boolean;
  setup_info_desa: boolean;
  import_database: boolean;
  menu_standar: boolean;
  foto_gambar: boolean;
  berita_dummy: boolean;
  no_404_page: boolean;
  no_505_page: boolean;
  sinkron_opendata: boolean;
  domain_resmi_kominfo: boolean;
}

export interface WebsiteMaintenanceItem {
  id: number;
  desa_id: number;
  website_url: string;
  programmer: string;
  penanggung_jawab: string;
  assignment_type: 'instalasi_sid' | 'maintenance';
  deadline: string;
  keterangan: string;
  status: 'maintenance' | 'pending_verification' | 'selesai';
  checklist: MaintenanceChecklist;
  reported_by?: string;
  reported_at?: string;
  laporan_catatan?: string;
  verified_by?: string;
  verified_at?: string;
  catatan_verifikasi?: string;
  payment_status?: 'belum_dibayar' | 'dibayar';
  payment_amount?: number;
  payment_date?: string;
  payment_bank_id?: number;
  payment_ref?: string;
  payment_by?: string;
}

export interface JadwalKunjunganItem {
  id: number;
  desa_id: number;
  tanggal: string;
  waktu: string;
  jenis_keperluan: string;
  penanggung_jawab: string;
  urgency: 'tinggi' | 'sedang' | 'rendah';
  status: 'terjadwal' | 'berlangsung' | 'selesai';
  catatan: string;
  laporan_selesai?: string;
  completed_at?: string;
  completed_by?: string;
  verification_status?: 'menunggu' | 'terverifikasi';
  verified_by?: string;
  verified_at?: string;
  catatan_verifikasi?: string;
  payment_status?: 'belum_dibayar' | 'dibayar';
  payment_amount?: number;
  payment_date?: string;
  payment_bank_id?: number;
  payment_ref?: string;
  payment_by?: string;
}

export interface TaskPaymentItem {
  id: number;
  referensi: string;
  sumber_tugas: 'website_maintenance' | 'jadwal_kunjungan';
  tugas_id: number;
  desa_id: number;
  penerima_nama: string;
  penerima_role: 'programmer' | 'teknisi';
  judul_tugas: string;
  nominal: number;
  bank_id: number;
  tanggal: string;
  verified_at?: string;
  verified_by?: string;
  dibayar_oleh: string;
  dibayar_oleh_role?: 'admin' | 'akunting';
  /** Arah arus kas di sisi pembayar (Admin/Akunting/kas kantor) — selalu keluar */
  arah_kas_kantor?: 'keluar';
  /** Arah arus kas di sisi penerima (Programmer/Teknisi) — selalu masuk */
  arah_penerima?: 'masuk';
  catatan: string;
  mutasi_pengeluaran_id: number;
  mutasi_pemasukan_ids?: number[];
  total_pemasukan_terkait?: number;
  total_pengeluaran_tambahan?: number;
}

export interface StaffPaymentMovementItem {
  id: number;
  referensi: string;
  tanggal: string;
  penerima_nama: string;
  penerima_role: 'programmer' | 'teknisi';
  desa_id?: number;
  judul_tugas?: string;
  /** Arah arus kas di sisi penerima (Programmer/Teknisi): masuk = diterima staff, keluar = potongan/biaya staff */
  arah: 'masuk' | 'keluar';
  /** Arah arus kas di sisi pembayar (Admin/Akunting/kas kantor): keluar = kantor bayar, masuk = potongan/kembali kasbon, belum_berdampak = klaim masih diproses */
  arah_kas_kantor?: 'masuk' | 'keluar' | 'belum_berdampak';
  kategori: 'pembayaran_tugas' | 'reimburse' | 'potongan' | 'penyesuaian';
  nominal: number;
  bank_id?: number;
  status: 'dibayar' | 'diproses' | 'selesai';
  diproses_oleh: string;
  diproses_oleh_role: 'admin' | 'akunting' | 'programmer' | 'teknisi';
  keterangan: string;
  task_payment_id?: number;
}

export interface UserAccount {
  id: number;
  username: string;
  nama_lengkap: string;
  email: string;
  no_hp: string;
  role: UserRole;
  status: 'aktif' | 'nonaktif';
  last_login: string;
}

export interface PromoBannerItem {
  id: number;
  judul: string;
  subjudul: string;
  periode: string;
  target_layanan: string;
  diskon_persen: number;
  status: 'aktif' | 'nonaktif';
  gambar_url?: string;
}

export interface StockOpnameLog {
  id: number;
  produk_id: number;
  tanggal: string;
  stok_sistem: number;
  stok_fisik: number;
  selisih: number;
  catatan: string;
}
