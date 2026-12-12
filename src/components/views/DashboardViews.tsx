import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  CreditCard,
  Package,
  TrendingUp,
} from 'lucide-react';
import { formatRupiah, useSimad } from '../../context/SimadContext';
import { NavRoute } from '../../types/simad';
import { getCurrentYearMonthIso } from '../../utils/dateHelper';

interface DashboardViewsProps {
  mode: 'dashboard' | 'pembelian-statistik' | 'transaksi-dashboard';
  onNavigate: (route: NavRoute) => void;
}

const ID_MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export const DashboardViews: React.FC<DashboardViewsProps> = ({ mode, onNavigate }) => {
  const { transaksiList, pembelianList, piutangList, produkList, desaList, jadwalList, vendorList } =
    useSimad();

  const activeSales = useMemo(
    () => transaksiList.filter((t) => t.status_transaksi !== 'dibatalkan'),
    [transaksiList]
  );

  const chartData = useMemo(() => {
    const nowYm = getCurrentYearMonthIso();
    const allYms = [
      nowYm,
      ...activeSales.map((t) => t.tanggal.slice(0, 7)).filter((s) => /^\d{4}-\d{2}$/.test(s)),
      ...pembelianList.map((p) => p.tanggal_po.slice(0, 7)).filter((s) => /^\d{4}-\d{2}$/.test(s)),
    ];
    const anchorYm = allYms.reduce((max, ym) => (ym > max ? ym : max), nowYm);
    const [anchorYear, anchorMonth] = anchorYm.split('-').map(Number);

    const months: { ym: string; label: string }[] = [];
    for (let offset = -5; offset <= 0; offset++) {
      const d = new Date(Date.UTC(anchorYear, anchorMonth - 1 + offset, 1));
      const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const shortYear = String(d.getUTCFullYear()).slice(-2);
      months.push({
        ym,
        label: `${ID_MONTH_LABELS[d.getUTCMonth()]} '${shortYear}`,
      });
    }

    return months.map(({ ym, label }) => {
      const liveSales = activeSales
        .filter((t) => t.tanggal.startsWith(ym))
        .reduce((sum, t) => sum + t.total_amount, 0);
      const livePurchases = pembelianList
        .filter((p) => p.tanggal_po.startsWith(ym))
        .reduce((sum, p) => sum + p.total_amount, 0);
      return {
        month: label,
        penjualan: liveSales,
        pembelian: livePurchases,
      };
    });
  }, [activeSales, pembelianList]);

  const totalSalesVal = activeSales.reduce((s, t) => s + t.total_amount, 0);
  const totalReceivedSalesVal = activeSales.reduce((s, t) => s + t.dp_amount, 0);
  const lunasSalesCount = activeSales.filter((t) => t.status_pembayaran === 'lunas').length;
  const openPiutang = piutangList.filter((p) => p.status === 'belum_lunas');
  const totalPiutangVal = openPiutang.reduce((s, p) => s + p.sisa_piutang, 0);
  const lowStockProducts = produkList.filter(
    (p) => p.jenis !== 'layanan' && p.stok_tersedia <= p.stok_minimal
  );

  const getDesaName = (id: number) => desaList.find((d) => d.id === id)?.nama_desa ?? '-';
  const getVendorName = (id: number) => vendorList.find((v) => v.id === id)?.nama_vendor ?? '-';

  if (mode === 'pembelian-statistik') {
    const totalPO = pembelianList.length;
    const totalNominalPO = pembelianList.reduce((s, p) => s + p.total_amount, 0);
    const waitingDelivery = pembelianList.filter((p) => p.status_penerimaan !== 'diterima').length;
    const maxBuy = Math.max(1, ...chartData.map((m) => m.pembelian));

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Statistik Pembelian</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Ringkasan pengadaan barang dari vendor dan status penerimaan stok
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('pembelian')}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Kelola Pembelian
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Purchase Order</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">{totalPO} PO</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Nilai Pembelian</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 font-mono-tabular">
              {formatRupiah(totalNominalPO)}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Menunggu Penerimaan</div>
            <div className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">
              {waitingDelivery} PO
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">Tren Pembelian 6 Bulan Terakhir</h2>
          <div className="h-52 flex items-end gap-4 border-b border-slate-100 dark:border-slate-800 pt-4">
            {chartData.map((m) => (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                  {(m.pembelian / 1000000).toFixed(1)}jt
                </span>
                <div className="w-full max-w-[44px] h-36 bg-slate-100 dark:bg-slate-800 rounded-t-md flex items-end overflow-hidden">
                  <div
                    className="w-full bg-slate-800 dark:bg-slate-400 rounded-t-md"
                    style={{ height: `${Math.round((m.pembelian / maxBuy) * 100)}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{m.month}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Daftar Pembelian Terbaru</h2>
          </div>
          <div className="table-wrap">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4 whitespace-nowrap">Nomor PO</th>
                  <th className="py-3 px-4 whitespace-nowrap">Vendor</th>
                  <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Total</th>
                  <th className="py-3 px-4 whitespace-nowrap">Penerimaan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {pembelianList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-sm text-slate-400 dark:text-slate-500">
                      Belum ada Purchase Order pembelian vendor tercatat.
                    </td>
                  </tr>
                ) : (
                  pembelianList.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {po.nomor_po}
                      </td>
                      <td className="py-3 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">{getVendorName(po.vendor_id)}</td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {po.tanggal_po}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatRupiah(po.total_amount)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                        <span
                          className={
                            po.status_penerimaan === 'diterima'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : po.status_penerimaan === 'sebagian'
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {po.status_penerimaan === 'diterima'
                            ? 'Diterima'
                            : po.status_penerimaan === 'sebagian'
                              ? 'Diterima Sebagian'
                              : 'Menunggu Pengiriman'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'transaksi-dashboard') {
    const lunasCount = activeSales.filter((t) => t.status_pembayaran === 'lunas').length;
    const dpCount = activeSales.filter((t) => t.status_pembayaran === 'dp').length;
    const tempoCount = activeSales.filter((t) => t.status_pembayaran === 'belum_bayar').length;
    const maxSell = Math.max(1, ...chartData.map((m) => m.penjualan));

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Statistik Penjualan</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Analisis omzet penjualan produk IT, ATK, dan layanan website desa
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('transaksi')}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            Lihat Semua Transaksi
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Omzet</div>
            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1 font-mono-tabular">
              {formatRupiah(totalSalesVal)}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Transaksi Lunas</div>
            <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">{lunasCount} Invoice</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Transaksi DP</div>
            <div className="text-2xl font-bold text-amber-700 dark:text-amber-400 mt-1 tabular-nums">{dpCount} Invoice</div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Transaksi Tempo</div>
            <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1 tabular-nums">{tempoCount} Invoice</div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-4">Grafik Omzet Penjualan Bulanan</h2>
          <div className="h-56 flex items-end gap-4 border-b border-slate-100 dark:border-slate-800 pt-4">
            {chartData.map((m) => (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                  {(m.penjualan / 1000000).toFixed(1)}jt
                </span>
                <div className="w-full max-w-[44px] h-40 bg-slate-100 dark:bg-slate-800 rounded-t-md flex items-end overflow-hidden">
                  <div
                    className="w-full bg-blue-600 dark:bg-blue-500 rounded-t-md"
                    style={{ height: `${Math.round((m.penjualan / maxSell) * 100)}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{m.month}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Default: dashboard.php
  const maxChart = Math.max(1, ...chartData.flatMap((m) => [m.penjualan, m.pembelian]));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Dashboard Admin</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Ringkasan operasional transaksi desa, keuangan, stok, dan pemeliharaan sistem hari ini.
        </p>
      </div>

      {/* Alerts (Stok Menipis & Piutang Aktif) */}
      {(lowStockProducts.length > 0 || openPiutang.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {openPiutang.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('piutang')}
              className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex items-center justify-between gap-3 text-left hover:bg-amber-100/60 dark:hover:bg-amber-950/60 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <CreditCard className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-amber-900 dark:text-amber-200 truncate">
                    {openPiutang.length} tagihan piutang desa belum lunas
                  </div>
                  <div className="text-xs text-amber-700 dark:text-amber-400 font-mono-tabular">
                    Total sisa: {formatRupiah(totalPiutangVal)}
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            </button>
          )}
          {lowStockProducts.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('produk')}
              className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl p-4 flex items-center justify-between gap-3 text-left hover:bg-rose-100/60 dark:hover:bg-rose-950/60 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <AlertTriangle className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-rose-900 dark:text-rose-200 truncate">
                    {lowStockProducts.length} produk mencapai batas stok minimal
                  </div>
                  <div className="text-xs text-rose-700 dark:text-rose-400 truncate">
                    {lowStockProducts.map((p) => p.nama_produk).join(', ')}
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" />
            </button>
          )}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Penjualan Aktif</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1.5 font-mono-tabular">
            {formatRupiah(totalSalesVal)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">{activeSales.length} transaksi tercatat</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Diterima (Penjualan)</div>
          <div className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1.5 font-mono-tabular">
            {formatRupiah(totalReceivedSalesVal)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {lunasSalesCount} lunas · termasuk DP/cicilan
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Piutang Berjalan</div>
          <div className="text-2xl font-bold text-rose-700 dark:text-rose-400 mt-1.5 font-mono-tabular">
            {formatRupiah(totalPiutangVal)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">{openPiutang.length} invoice belum lunas</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Desa Aktif Banjarnegara</div>
          <div className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1.5 tabular-nums">{desaList.length} Desa</div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 tabular-nums">
            {desaList.filter((d) => d.opendata_sync === 'sinkron').length} tersinkron OpenData
          </div>
        </div>
      </div>

      {/* Chart + Upcoming Kunjungan */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Perbandingan Penjualan &amp; Pembelian</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">6 bulan terakhir (dalam Rupiah)</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 dark:bg-blue-500 inline-block" />
                Penjualan
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-400 dark:bg-slate-500 inline-block" />
                Pembelian
              </span>
            </div>
          </div>
          <div className="h-56 flex items-end gap-3 sm:gap-5 border-b border-slate-100 dark:border-slate-800 pt-4">
            {chartData.map((m) => (
              <div key={m.month} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                <div className="w-full h-44 flex items-end justify-center gap-1.5">
                  <div
                    className="w-4 sm:w-5 bg-blue-600 dark:bg-blue-500 rounded-t-sm"
                    style={{ height: `${Math.round((m.penjualan / maxChart) * 100)}%` }}
                    title={`Penjualan ${m.month}: ${formatRupiah(m.penjualan)}`}
                  />
                  <div
                    className="w-4 sm:w-5 bg-slate-300 dark:bg-slate-600 rounded-t-sm"
                    style={{ height: `${Math.round((m.pembelian / maxChart) * 100)}%` }}
                    title={`Pembelian ${m.month}: ${formatRupiah(m.pembelian)}`}
                  />
                </div>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{m.month}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 min-w-0 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Jadwal Kunjungan Terdekat
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('jadwal')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
              >
                Semua
              </button>
            </div>
            <div className="space-y-3">
              {jadwalList.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500">
                  Belum ada jadwal kunjungan teknisi terjadwal.
                </div>
              ) : (
                jadwalList.slice(0, 4).map((j) => (
                  <div key={j.id} className="pb-3 border-b border-slate-100 dark:border-slate-800 last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-tabular">{j.tanggal} · {j.waktu}</span>
                      <span
                        className={
                          j.status === 'selesai'
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : j.status === 'berlangsung'
                              ? 'text-amber-700 dark:text-amber-400 font-medium'
                              : 'text-blue-700 dark:text-blue-400 font-medium'
                        }
                      >
                        {j.status === 'selesai'
                          ? 'Selesai'
                          : j.status === 'berlangsung'
                            ? 'Berlangsung'
                            : 'Terjadwal'}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1">{getDesaName(j.desa_id)}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">{j.jenis_keperluan}</div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5" />
              {produkList.length} item katalog
            </span>
            <span className="inline-flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Sistem Aktif
            </span>
          </div>
        </div>
      </div>

      {/* Recent Transactions Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Transaksi Penjualan Terbaru</h2>
          <button
            type="button"
            onClick={() => onNavigate('transaksi')}
            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 whitespace-nowrap"
          >
            Kelola Penjualan
          </button>
        </div>
        <div className="table-wrap">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 whitespace-nowrap">Invoice</th>
                <th className="py-3 px-4 whitespace-nowrap">Desa</th>
                <th className="py-3 px-4 whitespace-nowrap">Tanggal</th>
                <th className="py-3 px-4 whitespace-nowrap">Metode</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Total</th>
                <th className="py-3 px-4 whitespace-nowrap">Pembayaran</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {transaksiList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-sm text-slate-400 dark:text-slate-500">
                    Belum ada transaksi penjualan tercatat. Silakan uji coba melalui Katalog Pembeli atau Pesanan Online Masuk.
                  </td>
                </tr>
              ) : (
                transaksiList.slice(0, 6).map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {t.nomor_invoice}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">{getDesaName(t.desa_id)}</td>
                    <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {t.tanggal}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 capitalize whitespace-nowrap">
                      {t.metode_pembayaran.replace('_', ' / ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatRupiah(t.total_amount)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                      {t.status_transaksi === 'dibatalkan' ? (
                        <span className="text-slate-400 dark:text-slate-500">Dibatalkan</span>
                      ) : (
                        <span
                          className={
                            t.status_pembayaran === 'lunas'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : t.status_pembayaran === 'dp'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-rose-700 dark:text-rose-400'
                          }
                        >
                          {t.status_pembayaran === 'lunas'
                            ? 'Lunas'
                            : t.status_pembayaran === 'dp'
                              ? 'DP'
                              : 'Belum Bayar'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
