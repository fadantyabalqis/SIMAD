import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePortalOrders } from '../context/PortalOrderContext';
import { useSimad } from '../context/SimadContext';
import { NavRoute } from '../types/simad';
import { normalizeShipmentStage } from '../types/portalOrder';

export interface RouteNotificationInfo {
  route: NavRoute;
  badgeText: string;
  count: number;
  summary: string;
}

interface RouteSignal {
  token: string;
  itemCount: number;
  actionCount?: number;
  summary: string;
  seededMaster?: boolean;
}

interface StoredSeenActivity {
  seenTokens: Partial<Record<NavRoute, string>>;
  seenCounts: Partial<Record<NavRoute, number>>;
}

const STORAGE_KEY_PREFIX = 'simad_seen_activity_v2_';

function readSeenState(uid: string): StoredSeenActivity {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${uid}`);
    if (!raw) return { seenTokens: {}, seenCounts: {} };
    const parsed = JSON.parse(raw) as Partial<StoredSeenActivity>;
    return {
      seenTokens: parsed?.seenTokens ?? {},
      seenCounts: parsed?.seenCounts ?? {},
    };
  } catch {
    return { seenTokens: {}, seenCounts: {} };
  }
}

function writeSeenState(uid: string, data: StoredSeenActivity): void {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${uid}`, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

export function useSidebarNotifications(activeRoute: NavRoute) {
  const { currentProfile, registeredUsers, securityLogs, canAccessRoute } = useAuth();
  const {
    desaList,
    kategoriList,
    produkList,
    vendorList,
    layananList,
    transaksiList,
    pembelianList,
    piutangList,
    bankList,
    mutasiList,
    peralatanList,
    biayaList,
    websiteDesaList,
    websiteSyncAlerts,
    maintenanceList,
    jadwalList,
    pembayaranTugasList,
    staffMovementList,
    promoList,
    opnameLogs,
  } = useSimad();
  const { portalOrders, getCartCount } = usePortalOrders();

  const uid = currentProfile?.uid ?? 'guest';
  const storageScopeKey = `${STORAGE_KEY_PREFIX}${uid}`;

  const [seenState, setSeenState] = useState<StoredSeenActivity>(() => readSeenState(uid));

  useEffect(() => {
    setSeenState(readSeenState(uid));
  }, [uid, storageScopeKey]);

  const buyerOrders = useMemo(() => {
    if (!currentProfile || currentProfile.role !== 'pembeli') return portalOrders;
    if (typeof currentProfile.desaId === 'number') {
      return portalOrders.filter(
        (o) =>
          o.desaId === currentProfile.desaId ||
          (o.desaId == null && o.buyerUid === currentProfile.uid)
      );
    }
    return portalOrders.filter((o) => o.buyerUid === currentProfile.uid);
  }, [portalOrders, currentProfile]);

  const buyerPiutang = useMemo(() => {
    if (!currentProfile || currentProfile.role !== 'pembeli') return piutangList;
    if (typeof currentProfile.desaId === 'number') {
      return piutangList.filter((p) => p.desa_id === currentProfile.desaId);
    }
    return [];
  }, [piutangList, currentProfile]);

  const signals = useMemo<Partial<Record<NavRoute, RouteSignal>>>(() => {
    const map: Partial<Record<NavRoute, RouteSignal>> = {};

    // --- Transaksi & Operasional (mulai kosong "" di kondisi bersih) ---
    const pendingOrders = portalOrders.filter((o) => o.status === 'menunggu');
    const pendingOrderVerify = portalOrders.filter(
      (o) =>
        Boolean(o.pembayaranPending) ||
        o.statusPembayaran === 'MENUNGGU_VERIFIKASI_DP' ||
        o.statusPembayaran === 'MENUNGGU_VERIFIKASI_PELUNASAN'
    );
    const pesananOnlineCount = new Set([
      ...pendingOrders.map((o) => o.id),
      ...pendingOrderVerify.map((o) => o.id),
    ]).size;

    map['pesanan-online'] = {
      token:
        portalOrders.length === 0
          ? ''
          : portalOrders
              .map(
                (o) =>
                  `${o.id}:${o.status}:${o.statusPembayaran ?? ''}:${o.pembayaranPending?.id ?? 0}:${o.totalTerbayar ?? 0}:${o.riwayatPembayaran?.length ?? 0}`
              )
              .join('|'),
      itemCount: portalOrders.length,
      actionCount: pesananOnlineCount > 0 ? pesananOnlineCount : undefined,
      summary:
        pesananOnlineCount > 0
          ? `${pesananOnlineCount} pesanan/pembayaran portal perlu ditindaklanjuti`
          : 'Pembaruan status pesanan portal online',
    };

    map['transaksi'] = {
      token:
        transaksiList.length === 0
          ? ''
          : transaksiList
              .map(
                (t) =>
                  `${t.id}:${t.status_transaksi}:${t.status_pembayaran}:${t.dp_amount}:${t.sisa_amount}`
              )
              .join('|'),
      itemCount: transaksiList.length,
      summary: `${transaksiList.length} catatan penjualan tercatat`,
    };

    const poWaitingPay = pembelianList.filter((p) => p.status_pembayaran === 'belum_lunas').length;
    map['pembelian'] = {
      token:
        pembelianList.length === 0
          ? ''
          : pembelianList
              .map(
                (p) =>
                  `${p.id}:${p.status_pembayaran}:${p.status_penerimaan}:${p.total_amount}`
              )
              .join('|'),
      itemCount: pembelianList.length,
      summary:
        poWaitingPay > 0
          ? `${pembelianList.length} PO vendor (${poWaitingPay} belum lunas)`
          : `${pembelianList.length} PO pembelian vendor diperbarui`,
    };

    const poPendingReceive = pembelianList.filter((p) => p.status_penerimaan !== 'diterima');
    map['penerimaan'] = {
      token:
        pembelianList.length === 0
          ? ''
          : pembelianList
              .map(
                (p) =>
                  `${p.id}:${p.status_penerimaan}:${p.riwayat_penerimaan?.length ?? 0}`
              )
              .join('|'),
      itemCount: pembelianList.length,
      actionCount: poPendingReceive.length > 0 ? poPendingReceive.length : undefined,
      summary:
        poPendingReceive.length > 0
          ? `${poPendingReceive.length} PO menunggu penerimaan barang gudang`
          : 'Riwayat penerimaan barang gudang diperbarui',
    };

    const piutangVerifyCount = piutangList.filter(
      (p) => p.konfirmasi_bayar?.status === 'menunggu_verifikasi'
    ).length;
    const piutangAktifCount = piutangList.filter((p) => p.status === 'belum_lunas').length;
    map['piutang'] = {
      token:
        piutangList.length === 0
          ? ''
          : piutangList
              .map(
                (p) =>
                  `${p.id}:${p.status}:${p.sisa_piutang}:${p.konfirmasi_bayar?.id ?? 0}:${p.konfirmasi_bayar?.status ?? ''}:${p.riwayat_bayar?.length ?? 0}`
              )
              .join('|'),
      itemCount: piutangList.length,
      actionCount:
        piutangVerifyCount > 0
          ? piutangVerifyCount
          : piutangAktifCount > 0
            ? piutangAktifCount
            : undefined,
      summary:
        piutangVerifyCount > 0
          ? `${piutangVerifyCount} bukti pembayaran cicilan desa menunggu verifikasi`
          : piutangAktifCount > 0
            ? `${piutangAktifCount} tagihan piutang desa aktif`
            : 'Status hutang piutang diperbarui',
    };

    const unpaidVerifiedTasks =
      maintenanceList.filter((m) => m.status === 'selesai' && m.payment_status !== 'dibayar').length +
      jadwalList.filter(
        (j) =>
          j.status === 'selesai' &&
          j.verification_status === 'terverifikasi' &&
          j.payment_status !== 'dibayar'
      ).length;

    const pendingStaffClaims = staffMovementList.filter((m) => m.status === 'diproses').length;
    const financeActionTotal = unpaidVerifiedTasks + pendingStaffClaims;

    map['saldo-bank'] = {
      token:
        mutasiList.length === 0 &&
        pembayaranTugasList.length === 0 &&
        unpaidVerifiedTasks === 0 &&
        staffMovementList.length === 0
          ? ''
          : `${bankList.map((b) => `${b.id}:${b.saldo_awal}:${b.status}`).join(',')}|${mutasiList
              .map((m) => `${m.id}:${m.jenis}:${m.nominal}:${m.referensi}`)
              .join('|')}|pay:${pembayaranTugasList
              .map((p) => `${p.id}:${p.nominal}:${p.total_pemasukan_terkait ?? 0}:${p.total_pengeluaran_tambahan ?? 0}`)
              .join(',')}|mv:${staffMovementList
              .map((mv) => `${mv.id}:${mv.status}:${mv.nominal}`)
              .join(',')}|unpaid:${unpaidVerifiedTasks}`,
      itemCount: mutasiList.length + pembayaranTugasList.length + staffMovementList.length,
      actionCount: financeActionTotal > 0 ? financeActionTotal : undefined,
      summary:
        financeActionTotal > 0
          ? `${unpaidVerifiedTasks} tugas siap bayar & ${pendingStaffClaims} pengajuan reimburse staff`
          : 'Mutasi pemasukan/pengeluaran & pembayaran tugas berubah',
    };

    // --- Dashboard & Statistik ---
    const dashboardToken =
      transaksiList.length === 0 &&
      pembelianList.length === 0 &&
      portalOrders.length === 0 &&
      piutangList.length === 0 &&
      mutasiList.length === 0
        ? ''
        : `tx:${transaksiList.length}:${transaksiList[0]?.id ?? 0}|po:${pembelianList.length}:${pembelianList[0]?.id ?? 0}|ord:${pesananOnlineCount}:${portalOrders.length}|ptg:${piutangVerifyCount}:${piutangAktifCount}|mut:${mutasiList.length}`;
    map['dashboard'] = {
      token: dashboardToken,
      itemCount:
        transaksiList.length + pembelianList.length + portalOrders.length + mutasiList.length,
      actionCount:
        pesananOnlineCount + piutangVerifyCount > 0
          ? pesananOnlineCount + piutangVerifyCount
          : undefined,
      summary: 'Ringkasan transaksi, kas, dan antrean operasional berubah',
    };

    map['pembelian-statistik'] = {
      token:
        pembelianList.length === 0
          ? ''
          : pembelianList
              .map((p) => `${p.id}:${p.total_amount}:${p.status_pembayaran}:${p.status_penerimaan}`)
              .join('|'),
      itemCount: pembelianList.length,
      summary: 'Statistik pengadaan & pengeluaran vendor diperbarui',
    };

    map['transaksi-dashboard'] = {
      token:
        transaksiList.length === 0
          ? ''
          : transaksiList
              .map((t) => `${t.id}:${t.total_amount}:${t.dp_amount}:${t.status_transaksi}`)
              .join('|'),
      itemCount: transaksiList.length,
      summary: 'Statistik penjualan & omzet diperbarui',
    };

    map['laporan'] = {
      token:
        transaksiList.length === 0 &&
        pembelianList.length === 0 &&
        mutasiList.length === 0 &&
        piutangList.length === 0
          ? ''
          : `tx:${transaksiList.length}|po:${pembelianList.length}|mut:${mutasiList.length}|ptg:${piutangList.length}`,
      itemCount: transaksiList.length + pembelianList.length + mutasiList.length,
      summary: 'Data laporan keuangan & transaksi terbaru tersedia',
    };

    // --- Maintenance & Jadwal ---
    const isAdmin = currentProfile?.role === 'admin';
    const isProgrammer = currentProfile?.role === 'programmer';
    const activeWebsiteAlerts = websiteSyncAlerts.filter((a) => !a.resolved);
    const activeWebAlertToken = activeWebsiteAlerts
      .slice(0, 50)
      .map((a) => `${a.desa_id}:${a.status}:${a.created_at_ms}`)
      .join(',');
    const pendingMaintReports = maintenanceList.filter((m) => m.status === 'pending_verification').length;
    const pendingJadwalReports = jadwalList.filter(
      (j) => j.status === 'selesai' && j.verification_status !== 'terverifikasi'
    ).length;
    const openMaintenance = isAdmin
      ? pendingMaintReports + pendingJadwalReports
      : maintenanceList.filter((m) => m.status !== 'selesai').length +
        (isProgrammer ? activeWebsiteAlerts.length : 0);
    map['website-maintenance'] = {
      token:
        maintenanceList.length === 0 &&
        (!isAdmin || jadwalList.length === 0) &&
        (!isProgrammer || activeWebsiteAlerts.length === 0)
          ? ''
          : `${maintenanceList
              .map((m) => {
                const doneChecks = Object.values(m.checklist).filter(Boolean).length;
                return `${m.id}:${m.status}:${m.payment_status ?? ''}:${doneChecks}`;
              })
              .join('|')}|jdw:${jadwalList
              .map((j) => `${j.id}:${j.status}:${j.verification_status ?? ''}:${j.payment_status ?? ''}`)
              .join(',')}${isProgrammer ? `|wsa:${activeWebsiteAlerts.length}:${activeWebAlertToken}` : ''}`,
      itemCount:
        maintenanceList.length +
        (isAdmin ? jadwalList.length : 0) +
        (isProgrammer ? activeWebsiteAlerts.length : 0),
      actionCount: openMaintenance > 0 ? openMaintenance : undefined,
      summary: isAdmin
        ? `${pendingMaintReports} laporan website & ${pendingJadwalReports} laporan teknisi menunggu verifikasi`
        : isProgrammer && activeWebsiteAlerts.length > 0
          ? `${activeWebsiteAlerts.length} website desa pending/tidak sinkron perlu diperbaiki`
          : openMaintenance > 0
            ? `${openMaintenance} tugas maintenance website desa aktif`
            : 'Status maintenance website desa diperbarui',
    };

    const activeJadwal = jadwalList.filter((j) => j.status !== 'selesai').length;
    map['jadwal'] = {
      token:
        jadwalList.length === 0
          ? ''
          : jadwalList
              .map(
                (j) =>
                  `${j.id}:${j.status}:${j.tanggal}:${j.verification_status ?? ''}:${j.payment_status ?? ''}`
              )
              .join('|'),
      itemCount: jadwalList.length,
      actionCount: activeJadwal > 0 ? activeJadwal : undefined,
      summary:
        activeJadwal > 0
          ? `${activeJadwal} jadwal kunjungan lapangan aktif`
          : 'Jadwal kunjungan diperbarui',
    };

    const staffRoleFilter =
      currentProfile?.role === 'programmer'
        ? 'programmer'
        : currentProfile?.role === 'teknisi'
          ? 'teknisi'
          : null;
    const scopedTaskPayments = staffRoleFilter
      ? pembayaranTugasList.filter((p) => p.penerima_role === staffRoleFilter)
      : pembayaranTugasList;
    const scopedMovements = staffRoleFilter
      ? staffMovementList.filter((m) => m.penerima_role === staffRoleFilter)
      : staffMovementList;
    const waitingStaffPayCount =
      currentProfile?.role === 'programmer'
        ? maintenanceList.filter((m) => m.status === 'selesai' && m.payment_status !== 'dibayar')
            .length
        : currentProfile?.role === 'teknisi'
          ? jadwalList.filter(
              (j) =>
                j.status === 'selesai' &&
                j.verification_status === 'terverifikasi' &&
                j.payment_status !== 'dibayar'
            ).length
          : unpaidVerifiedTasks + pendingStaffClaims;

    map['pembayaran-riwayat'] = {
      token:
        scopedTaskPayments.length === 0 &&
        scopedMovements.length === 0 &&
        waitingStaffPayCount === 0
          ? ''
          : `pay:${scopedTaskPayments
              .map((p) => `${p.id}:${p.nominal}:${p.tanggal}`)
              .join(',')}|mv:${scopedMovements
              .map((m) => `${m.id}:${m.arah}:${m.status}:${m.nominal}`)
              .join(',')}|wait:${waitingStaffPayCount}`,
      itemCount: scopedTaskPayments.length + scopedMovements.length,
      actionCount: waitingStaffPayCount > 0 ? waitingStaffPayCount : undefined,
      summary:
        waitingStaffPayCount > 0
          ? `${waitingStaffPayCount} tugas terverifikasi / pengajuan menunggu pembayaran`
          : 'Riwayat pembayaran masuk & keluar diperbarui',
    };

    map['stock-opname'] = {
      token:
        opnameLogs.length === 0
          ? ''
          : opnameLogs.map((l) => `${l.id}:${l.produk_id}:${l.selisih}`).join('|'),
      itemCount: opnameLogs.length,
      summary: `${opnameLogs.length} pencatatan stock opname terbaru`,
    };

    // --- Tracking & Peta Pengiriman ---
    const canManageShipments =
      currentProfile?.role === 'admin' || currentProfile?.role === 'akunting';
    const activeShipments = canManageShipments
      ? portalOrders.filter(
          (o) => o.status === 'dikonversi' && normalizeShipmentStage(o.shipmentStage) !== 'sampai'
        )
      : [];
    map['tracking-desa'] = {
      token: canManageShipments
        ? portalOrders.length === 0 && activeWebsiteAlerts.length === 0
          ? ''
          : `${portalOrders
              .filter((o) => o.status === 'dikonversi')
              .map(
                (o) =>
                  `${o.id}:${normalizeShipmentStage(o.shipmentStage)}:${o.shipmentProgressPct ?? 0}:${o.shipmentHistory?.length ?? 0}`
              )
              .join('|')}|wsa:${activeWebsiteAlerts.length}:${activeWebAlertToken}`
        : isProgrammer
          ? `wsa:${activeWebsiteAlerts.length}:${activeWebAlertToken}|d:${desaList.length}`
          : desaList.map((d) => `${d.id}:${d.domain}:${d.opendata_sync}`).join('|'),
      itemCount: canManageShipments
        ? portalOrders.filter((o) => o.status === 'dikonversi').length + activeWebsiteAlerts.length
        : isProgrammer
          ? activeWebsiteAlerts.length
          : desaList.length,
      actionCount: canManageShipments
        ? activeShipments.length > 0
          ? activeShipments.length
          : undefined
        : isProgrammer && activeWebsiteAlerts.length > 0
          ? activeWebsiteAlerts.length
          : undefined,
      seededMaster: !canManageShipments && !(isProgrammer && activeWebsiteAlerts.length > 0),
      summary: canManageShipments
        ? activeWebsiteAlerts.length > 0
          ? `${activeWebsiteAlerts.length} website desa pending & pembaruan pengiriman`
          : 'Pembaruan sinkronisasi & pengiriman desa'
        : isProgrammer && activeWebsiteAlerts.length > 0
          ? `${activeWebsiteAlerts.length} website desa pending / tidak sinkron terdeteksi`
          : 'Pembaruan status domain & sinkronisasi website desa',
    };

    // --- Portal Pembeli (Terisolasi per desa/pembeli) ---
    const buyerCartCount = getCartCount(currentProfile?.uid);
    map['keranjang-pembeli'] = {
      token: buyerCartCount === 0 ? '' : `cart:${buyerCartCount}`,
      itemCount: buyerCartCount,
      actionCount: buyerCartCount > 0 ? buyerCartCount : undefined,
      summary: `${buyerCartCount} item di keranjang pesanan`,
    };

    const buyerActionableTransfer =
      buyerOrders.filter(
        (o) =>
          o.status !== 'ditolak' &&
          o.statusPembayaran !== 'LUNAS' &&
          !o.pembayaranPending &&
          (o.statusPembayaran === 'MENUNGGU_PEMBAYARAN_DP' ||
            o.statusPembayaran === 'DP_DITOLAK' ||
            o.statusPembayaran === 'DP_DIVERIFIKASI' ||
            o.statusPembayaran === 'TERVERIFIKASI_SEMENTARA' ||
            (o.jalurPembayaran === 'TRANSFER_BANK' && (o.sisaPelunasan ?? 0) > 0))
      ).length +
      buyerPiutang.filter(
        (p) =>
          p.status === 'belum_lunas' &&
          p.konfirmasi_bayar?.status !== 'menunggu_verifikasi'
      ).length;

    map['transfer-pembayaran'] = {
      token:
        buyerOrders.length === 0 && buyerPiutang.length === 0
          ? ''
          : `ord:${buyerOrders
              .map(
                (o) =>
                  `${o.id}:${o.status}:${o.statusPembayaran ?? ''}:${o.totalTerbayar ?? 0}:${o.sisaPelunasan ?? 0}:${o.pembayaranPending?.id ?? 0}:${o.verifikasiDp?.status ?? ''}:${o.verifikasiPelunasan?.status ?? ''}`
              )
              .join(',')}|ptg:${buyerPiutang
              .map(
                (p) =>
                  `${p.id}:${p.status}:${p.sisa_piutang}:${p.konfirmasi_bayar?.status ?? ''}:${p.riwayat_bayar?.length ?? 0}`
              )
              .join(',')}`,
      itemCount: buyerOrders.length + buyerPiutang.length,
      actionCount: buyerActionableTransfer > 0 ? buyerActionableTransfer : undefined,
      summary:
        buyerActionableTransfer > 0
          ? `${buyerActionableTransfer} tagihan / cicilan perlu pembayaran atau cek verifikasi`
          : 'Status verifikasi transfer pembayaran diperbarui',
    };

    map['pesanan-saya'] = {
      token:
        buyerOrders.length === 0
          ? ''
          : buyerOrders
              .map(
                (o) =>
                  `${o.id}:${o.status}:${o.statusPembayaran ?? ''}:${o.convertedInvoice ?? ''}:${o.totalTerbayar ?? 0}:${o.shipmentStage ?? ''}`
              )
              .join('|'),
      itemCount: buyerOrders.length,
      summary: 'Pembaruan status pesanan & verifikasi admin',
    };

    const buyerActiveShipments = buyerOrders.filter(
      (o) => o.status === 'dikonversi' && normalizeShipmentStage(o.shipmentStage) !== 'sampai'
    ).length;
    map['lacak-pengiriman'] = {
      token:
        buyerOrders.filter((o) => o.status === 'dikonversi').length === 0
          ? ''
          : buyerOrders
              .filter((o) => o.status === 'dikonversi')
              .map(
                (o) =>
                  `${o.id}:${o.shipmentStage ?? ''}:${o.shipmentProgressPct ?? 0}:${o.shipmentHistory?.length ?? 0}`
              )
              .join('|'),
      itemCount: buyerOrders.filter((o) => o.status === 'dikonversi').length,
      actionCount: buyerActiveShipments > 0 ? buyerActiveShipments : undefined,
      summary: 'Update posisi kurir / status pengiriman barang',
    };

    // --- Master Data & Manajemen (Gunakan seededMaster: true agar data awal tidak memicu notif palsu) ---
    map['vendor'] = {
      token: `${vendorList.map((v) => `${v.id}:${v.status}`).join(',')}|po:${pembelianList
        .map((p) => `${p.id}:${p.status_pembayaran}:${p.status_penerimaan}`)
        .join(',')}`,
      itemCount: vendorList.length + pembelianList.length,
      seededMaster: true,
      summary: 'Perubahan daftar vendor atau pesanan pembelian ke vendor',
    };

    map['produk'] = {
      token: produkList
        .map((p) => `${p.id}:${p.stok_tersedia}:${p.harga_satuan}:${p.status}:${p.gambar_url ? 1 : 0}`)
        .join('|'),
      itemCount: produkList.length,
      seededMaster: true,
      summary: 'Perubahan katalog produk atau stok gudang',
    };

    map['katalog-pembeli'] = {
      token: `prod:${produkList
        .filter((p) => p.status === 'aktif')
        .map((p) => `${p.id}:${p.harga_satuan}:${p.stok_tersedia}:${p.gambar_url ? 1 : 0}`)
        .join(',')}|lay:${layananList
        .filter((l) => l.status === 'aktif')
        .map((l) => `${l.id}:${l.harga}`)
        .join(',')}|prm:${promoList
        .filter((p) => p.status === 'aktif')
        .map((p) => `${p.id}:${p.diskon_persen}:${p.judul}:${p.gambar_url ? 1 : 0}`)
        .join(',')}`,
      itemCount: produkList.length + layananList.length,
      seededMaster: true,
      summary: 'Pembaruan produk, harga, atau promo katalog',
    };

    map['kategori'] = {
      token: kategoriList.map((k) => `${k.id}:${k.status}`).join('|'),
      itemCount: kategoriList.length,
      seededMaster: true,
      summary: 'Daftar kategori produk diperbarui',
    };

    map['layanan'] = {
      token: layananList.map((l) => `${l.id}:${l.harga}:${l.status}`).join('|'),
      itemCount: layananList.length,
      seededMaster: true,
      summary: 'Daftar layanan desa diperbarui',
    };

    map['desa'] = {
      token: desaList
        .map((d) => `${d.id}:${d.status}:${d.opendata_sync}:${d.limit_kredit}`)
        .join('|'),
      itemCount: desaList.length,
      seededMaster: true,
      summary: 'Data master desa diperbarui',
    };

    map['peta-desa'] = {
      token: canManageShipments
        ? `${desaList.map((d) => `${d.id}:${d.latitude}:${d.longitude}:${d.status}`).join(',')}|ship:${portalOrders
            .filter((o) => o.status === 'dikonversi')
            .map((o) => `${o.id}:${normalizeShipmentStage(o.shipmentStage)}:${o.shipmentProgressPct ?? 0}`)
            .join(',')}`
        : desaList.map((d) => `${d.id}:${d.latitude}:${d.longitude}:${d.status}`).join(','),
      itemCount: desaList.length + activeShipments.length,
      actionCount: activeShipments.length > 0 ? activeShipments.length : undefined,
      seededMaster: activeShipments.length === 0,
      summary:
        activeShipments.length > 0
          ? `${activeShipments.length} pengiriman desa aktif di peta`
          : 'Koordinat / informasi peta desa diperbarui',
    };

    map['peralatan'] = {
      token: peralatanList.map((p) => `${p.id}:${p.kondisi}:${p.status}`).join('|'),
      itemCount: peralatanList.length,
      seededMaster: true,
      summary: 'Status atau daftar peralatan lapangan diperbarui',
    };

    map['biaya'] = {
      token: biayaList.map((b) => `${b.id}:${b.tarif_standar}:${b.status}`).join('|'),
      itemCount: biayaList.length,
      seededMaster: true,
      summary: 'Daftar tarif biaya operasional diperbarui',
    };

    map['website-desa'] = {
      token: websiteDesaList.map((w) => `${w.id}:${w.status}:${w.ssl_aktif}`).join('|'),
      itemCount: websiteDesaList.length,
      seededMaster: true,
      summary: 'Daftar website desa diperbarui',
    };

    map['bank'] = {
      token: bankList.map((b) => `${b.id}:${b.status}:${b.saldo_awal}`).join('|'),
      itemCount: bankList.length,
      seededMaster: true,
      summary: 'Daftar rekening bank diperbarui',
    };

    map['promo-banner'] = {
      token: promoList
        .map((p) => `${p.id}:${p.status}:${p.diskon_persen}:${p.judul}:${p.gambar_url ? 1 : 0}`)
        .join('|'),
      itemCount: promoList.length,
      seededMaster: true,
      summary: 'Promo banner diperbarui',
    };

    const pendingUsersCount = registeredUsers.filter((u) => u.status === 'pending').length;
    map['user'] = {
      token: `${registeredUsers
        .map((u) => `${u.uid}:${u.status}:${u.role}:${u.allowedModules.join('.')}`)
        .join(',')}|logs:${securityLogs.length}`,
      itemCount: registeredUsers.length + securityLogs.length,
      actionCount: pendingUsersCount > 0 ? pendingUsersCount : undefined,
      seededMaster: pendingUsersCount === 0 && securityLogs.length === 0,
      summary:
        pendingUsersCount > 0
          ? `${pendingUsersCount} akun pengguna baru menunggu persetujuan`
          : 'Aktivitas akun pengguna / hak akses diperbarui',
    };

    return map;
  }, [
    portalOrders,
    transaksiList,
    pembelianList,
    piutangList,
    bankList,
    mutasiList,
    maintenanceList,
    jadwalList,
    pembayaranTugasList,
    staffMovementList,
    opnameLogs,
    buyerOrders,
    buyerPiutang,
    getCartCount,
    currentProfile?.uid,
    currentProfile?.role,
    vendorList,
    produkList,
    layananList,
    promoList,
    kategoriList,
    desaList,
    peralatanList,
    biayaList,
    websiteDesaList,
    websiteSyncAlerts,
    registeredUsers,
    securityLogs,
  ]);

  // Inisialisasi baseline diam-diam untuk master data yang sudah ter-seed awal & tandai halaman aktif sebagai sudah diperiksa
  useEffect(() => {
    setSeenState((prev) => {
      let changed = false;
      const nextTokens: Partial<Record<NavRoute, string>> = { ...prev.seenTokens };
      const nextCounts: Partial<Record<NavRoute, number>> = { ...prev.seenCounts };

      (Object.keys(signals) as NavRoute[]).forEach((route) => {
        const sig = signals[route];
        if (!sig) return;

        // Halaman yang sedang dibuka langsung dianggap sudah diperiksa pengguna
        if (route === activeRoute) {
          if (nextTokens[route] !== sig.token || nextCounts[route] !== sig.itemCount) {
            nextTokens[route] = sig.token;
            nextCounts[route] = sig.itemCount;
            changed = true;
          }
          return;
        }

        // Master data pre-seeded hanya diberi baseline jika belum pernah disimpan
        if (sig.seededMaster && nextTokens[route] === undefined) {
          nextTokens[route] = sig.token;
          nextCounts[route] = sig.itemCount;
          changed = true;
        }
      });

      if (!changed) return prev;
      const updated = { seenTokens: nextTokens, seenCounts: nextCounts };
      writeSeenState(uid, updated);
      return updated;
    });
  }, [activeRoute, signals, uid]);

  const markRouteSeen = useCallback(
    (route: NavRoute) => {
      const sig = signals[route];
      if (!sig) return;
      setSeenState((prev) => {
        if (
          prev.seenTokens[route] === sig.token &&
          prev.seenCounts[route] === sig.itemCount
        ) {
          return prev;
        }
        const updated: StoredSeenActivity = {
          seenTokens: { ...prev.seenTokens, [route]: sig.token },
          seenCounts: { ...prev.seenCounts, [route]: sig.itemCount },
        };
        writeSeenState(uid, updated);
        return updated;
      });
    },
    [signals, uid]
  );

  const unreadByRoute = useMemo<Partial<Record<NavRoute, RouteNotificationInfo>>>(() => {
    const result: Partial<Record<NavRoute, RouteNotificationInfo>> = {};

    (Object.keys(signals) as NavRoute[]).forEach((route) => {
      if (route === activeRoute) return;
      if (!canAccessRoute(route)) return;
      const sig = signals[route];
      if (!sig || !sig.token) return;

      const seenToken = seenState.seenTokens[route];
      if (seenToken === sig.token) return;
      if (sig.seededMaster && seenToken === undefined) return;

      const prevCount = seenState.seenCounts[route] ?? 0;
      const deltaCount = Math.max(0, sig.itemCount - prevCount);
      const count =
        typeof sig.actionCount === 'number' && sig.actionCount > 0
          ? sig.actionCount
          : deltaCount;

      result[route] = {
        route,
        count,
        badgeText: count > 0 ? String(count) : 'Baru',
        summary: sig.summary,
      };
    });

    return result;
  }, [signals, activeRoute, canAccessRoute, seenState]);

  const unreadList = useMemo(
    () => Object.values(unreadByRoute).filter((x): x is RouteNotificationInfo => Boolean(x)),
    [unreadByRoute]
  );

  const markAllSeen = useCallback(() => {
    setSeenState(() => {
      const nextTokens: Partial<Record<NavRoute, string>> = {};
      const nextCounts: Partial<Record<NavRoute, number>> = {};
      (Object.keys(signals) as NavRoute[]).forEach((route) => {
        const sig = signals[route];
        if (!sig) return;
        nextTokens[route] = sig.token;
        nextCounts[route] = sig.itemCount;
      });
      const updated = { seenTokens: nextTokens, seenCounts: nextCounts };
      writeSeenState(uid, updated);
      return updated;
    });
  }, [signals, uid]);

  return {
    unreadByRoute,
    unreadList,
    totalUnreadRoutes: unreadList.length,
    markRouteSeen,
    markAllSeen,
  };
}
