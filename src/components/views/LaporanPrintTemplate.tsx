import React from 'react';
import { formatRupiah } from '../../context/SimadContext';
import type {
  DesaItem,
  PembelianItem,
  PiutangItem,
  TransaksiItem,
  VendorItem,
} from '../../types/simad';
import { buildPeriodeLabel } from '../../utils/excelExport';

interface LaporanPrintTemplateProps {
  transaksiList: TransaksiItem[];
  allTransaksiList?: TransaksiItem[];
  pembelianList: PembelianItem[];
  piutangList: PiutangItem[];
  desaList: DesaItem[];
  vendorList: VendorItem[];
  dateFrom: string;
  dateTo: string;
  paymentStatus: 'semua' | 'lunas' | 'dp' | 'belum_bayar';
  desaFilterId: 'semua' | number;
  printedBy: string;
}

function formatDateSlash(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate || '-';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export const LaporanPrintTemplate: React.FC<LaporanPrintTemplateProps> = ({
  transaksiList,
  allTransaksiList,
  pembelianList,
  piutangList,
  desaList,
  vendorList,
  dateFrom,
  dateTo,
  paymentStatus,
  desaFilterId,
  printedBy,
}) => {
  const getDesa = (id: number) => desaList.find((d) => d.id === id);
  const getVendor = (id: number) => vendorList.find((v) => v.id === id);
  const txLookup = allTransaksiList ?? transaksiList;

  const periodeLabel = buildPeriodeLabel(dateFrom, dateTo);
  const statusFilterLabel =
    paymentStatus === 'semua'
      ? 'Semua Status'
      : paymentStatus === 'lunas'
        ? 'Lunas'
        : paymentStatus === 'dp'
          ? 'DP'
          : 'Belum Bayar';
  const desaFilterLabel =
    desaFilterId === 'semua'
      ? 'Semua Desa'
      : getDesa(desaFilterId)?.nama_desa ?? `Desa #${desaFilterId}`;

  const now = new Date();
  const printedAtLabel = now.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const printedDateOnly = now.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const totalPenjualan = transaksiList.reduce((s, t) => s + t.total_amount, 0);
  const totalTerbayar = transaksiList.reduce((s, t) => s + t.dp_amount, 0);
  const totalSisaTransaksi = transaksiList.reduce((s, t) => s + t.sisa_amount, 0);
  const totalPembelian = pembelianList.reduce((s, p) => s + p.total_amount, 0);
  const activePiutang = piutangList.filter((p) => p.status !== 'dibatalkan');
  const totalPiutangAwal = activePiutang.reduce((s, p) => s + p.jumlah_awal, 0);
  const totalPiutangDibayar = activePiutang.reduce(
    (s, p) => s + Math.max(0, p.jumlah_awal - p.sisa_piutang),
    0
  );
  const totalSisaPiutang = activePiutang.reduce((s, p) => s + p.sisa_piutang, 0);

  return (
    <div className="hidden print:block text-slate-900 bg-white space-y-5 text-[11px] leading-snug">
      {/* Kop / Title Banner */}
      <div className="rounded-lg overflow-hidden border border-slate-300 print-section-avoid-break">
        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-base font-bold tracking-wide uppercase">
              LAPORAN TERPADU PENJUALAN DESA — SIMAD BANJARNEGARA
            </h1>
            <p className="text-xs text-slate-300 mt-0.5">
              Rekapitulasi Transaksi Penjualan, Pengadaan Vendor, dan Piutang Berjalan
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
              SIMAD · Desa Online
            </div>
            <div className="text-xs font-mono-tabular text-white mt-0.5">{printedAtLabel}</div>
          </div>
        </div>

        {/* Metadata Table mirroring Excel template */}
        <table className="w-full border-collapse text-[11px]">
          <tbody>
            <tr>
              <td className="w-[15%] bg-slate-100 border-t border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-700">
                Periode Laporan
              </td>
              <td className="w-[35%] border-t border-r border-slate-300 px-3 py-1.5 text-slate-900 font-medium">
                {periodeLabel}
              </td>
              <td className="w-[15%] bg-slate-100 border-t border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-700">
                Filter Status
              </td>
              <td className="w-[35%] border-t border-slate-300 px-3 py-1.5 text-slate-900">
                {statusFilterLabel}
              </td>
            </tr>
            <tr>
              <td className="bg-slate-100 border-t border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-700">
                Filter Desa
              </td>
              <td className="border-t border-r border-slate-300 px-3 py-1.5 text-slate-900">
                {desaFilterLabel}
              </td>
              <td className="bg-slate-100 border-t border-r border-slate-300 px-3 py-1.5 font-semibold text-slate-700">
                Dicetak Oleh
              </td>
              <td className="border-t border-slate-300 px-3 py-1.5 text-slate-900">
                {printedBy || 'Administrator'}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 3 Summary KPI Strips */}
      <div className="grid grid-cols-3 gap-3 print-section-avoid-break">
        <div className="border border-slate-300 rounded-md overflow-hidden">
          <div className="bg-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase text-slate-600 border-b border-slate-300">
            Total Omzet Penjualan
          </div>
          <div className="px-3 py-2 flex items-baseline justify-between gap-2">
            <span className="text-sm font-bold font-mono-tabular text-slate-900">
              {formatRupiah(totalPenjualan)}
            </span>
            <span className="text-[10px] text-slate-500">{transaksiList.length} invoice</span>
          </div>
        </div>
        <div className="border border-slate-300 rounded-md overflow-hidden">
          <div className="bg-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase text-slate-600 border-b border-slate-300">
            Total Pembelian Vendor
          </div>
          <div className="px-3 py-2 flex items-baseline justify-between gap-2">
            <span className="text-sm font-bold font-mono-tabular text-slate-900">
              {formatRupiah(totalPembelian)}
            </span>
            <span className="text-[10px] text-slate-500">{pembelianList.length} PO</span>
          </div>
        </div>
        <div className="border border-slate-300 rounded-md overflow-hidden">
          <div className="bg-rose-50 px-3 py-1.5 text-[10px] font-bold uppercase text-rose-800 border-b border-slate-300">
            Sisa Piutang Berjalan
          </div>
          <div className="px-3 py-2 flex items-baseline justify-between gap-2">
            <span className="text-sm font-bold font-mono-tabular text-rose-700">
              {formatRupiah(totalSisaPiutang)}
            </span>
            <span className="text-[10px] text-slate-500">
              {activePiutang.filter((p) => p.status === 'belum_lunas').length} tagihan
            </span>
          </div>
        </div>
      </div>

      {/* Section A: Penjualan */}
      <div className="space-y-1.5">
        <div className="bg-slate-200 border border-slate-300 px-3 py-1.5 font-bold text-slate-900 text-xs uppercase tracking-wide">
          A. Rincian Transaksi Penjualan ({transaksiList.length} Transaksi)
        </div>
        <table className="w-full border-collapse border border-slate-300 text-[10.5px]">
          <thead className="bg-blue-700 text-white">
            <tr>
              <th className="border border-blue-400 px-2 py-1.5 text-center w-9">No</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-left">No. Invoice</th>
              <th className="border border-blue-400 px-2 py-1.5 text-center">Tanggal</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-left">Nama Desa</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-left">Barang / Layanan Dibeli</th>
              <th className="border border-blue-400 px-2 py-1.5 text-center">Metode</th>
              <th className="border border-blue-400 px-2 py-1.5 text-center">Status</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-right">Total Tagihan</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-right">Terbayar</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-right">Sisa Piutang</th>
            </tr>
          </thead>
          <tbody>
            {transaksiList.length === 0 ? (
              <tr>
                <td colSpan={10} className="border border-slate-300 px-3 py-4 text-center italic text-slate-500">
                  Tidak ada transaksi yang sesuai dengan filter periode/desa/status saat ini.
                </td>
              </tr>
            ) : (
              transaksiList.map((t, idx) => {
                const desa = getDesa(t.desa_id);
                const statusBadge =
                  t.status_pembayaran === 'lunas'
                    ? 'bg-emerald-50 text-emerald-800'
                    : t.status_pembayaran === 'dp'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-rose-50 text-rose-800';
                const statusText =
                  t.status_pembayaran === 'lunas'
                    ? 'Lunas'
                    : t.status_pembayaran === 'dp'
                      ? 'DP'
                      : 'Belum Bayar';

                return (
                  <tr key={t.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                    <td className="border border-slate-300 px-2 py-1.5 text-center text-slate-600 tabular-nums align-top">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap align-top">
                      {t.nomor_invoice}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono-tabular text-slate-700 whitespace-nowrap align-top">
                      {formatDateSlash(t.tanggal)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-900 font-medium align-top">
                      <div>{desa?.nama_desa ?? '-'}</div>
                      <div className="text-[9.5px] font-normal text-slate-500">{desa?.kecamatan ?? '-'}</div>
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800 align-top">
                      {t.items.length === 0 ? (
                        '-'
                      ) : (
                        <ul className="space-y-0.5">
                          {t.items.map((it, i) => (
                            <li key={`${it.produk_id}-${i}`}>
                              {it.nama_item} <span className="font-mono-tabular text-slate-600">({it.qty} × {formatRupiah(it.harga)})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center capitalize text-slate-700 whitespace-nowrap align-top">
                      {t.metode_pembayaran.replace('_', ' / ')}
                    </td>
                    <td
                      className={`border border-slate-300 px-2 py-1.5 text-center font-bold whitespace-nowrap align-top ${statusBadge}`}
                    >
                      {statusText}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono-tabular text-slate-900 whitespace-nowrap align-top">
                      {formatRupiah(t.total_amount)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono-tabular text-emerald-800 whitespace-nowrap align-top">
                      {formatRupiah(t.dp_amount)}
                    </td>
                    <td
                      className={`border border-slate-300 px-2.5 py-1.5 text-right font-mono-tabular whitespace-nowrap align-top ${
                        t.sisa_amount > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {formatRupiah(t.sisa_amount)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {transaksiList.length > 0 && (
            <tfoot>
              <tr className="bg-blue-50 font-bold border-t-2 border-blue-700">
                <td colSpan={7} className="border border-slate-300 px-3 py-2 text-right text-blue-900 uppercase">
                  Total Penjualan ({transaksiList.length} Transaksi)
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right font-mono-tabular text-slate-900 whitespace-nowrap">
                  {formatRupiah(totalPenjualan)}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right font-mono-tabular text-emerald-800 whitespace-nowrap">
                  {formatRupiah(totalTerbayar)}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right font-mono-tabular text-rose-800 whitespace-nowrap">
                  {formatRupiah(totalSisaTransaksi)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Section B: Pembelian Vendor */}
      <div className="space-y-1.5 print-section-avoid-break">
        <div className="bg-slate-200 border border-slate-300 px-3 py-1.5 font-bold text-slate-900 text-xs uppercase tracking-wide">
          B. Daftar Pembelian Vendor (Purchase Order) ({pembelianList.length} PO)
        </div>
        <table className="w-full border-collapse border border-slate-300 text-[10.5px]">
          <thead className="bg-blue-700 text-white">
            <tr>
              <th className="border border-blue-400 px-2 py-1.5 text-center w-9">No</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-left">Nomor PO</th>
              <th className="border border-blue-400 px-2 py-1.5 text-center">Tanggal PO</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-left">Nama Vendor</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-left">Barang Dipesan</th>
              <th className="border border-blue-400 px-2 py-1.5 text-center">Penerimaan</th>
              <th className="border border-blue-400 px-2 py-1.5 text-center">Pembayaran</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-right">Total PO</th>
            </tr>
          </thead>
          <tbody>
            {pembelianList.length === 0 ? (
              <tr>
                <td colSpan={8} className="border border-slate-300 px-3 py-3 text-center italic text-slate-500">
                  Tidak ada data pembelian vendor pada periode yang dipilih.
                </td>
              </tr>
            ) : (
              pembelianList.map((po, idx) => {
                const vendor = getVendor(po.vendor_id);
                const isDiterima = po.status_penerimaan === 'diterima';
                const isSebagian = po.status_penerimaan === 'sebagian';
                const isLunas = po.status_pembayaran === 'lunas';
                return (
                  <tr key={po.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                    <td className="border border-slate-300 px-2 py-1.5 text-center text-slate-600 tabular-nums align-top">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap align-top">
                      {po.nomor_po}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono-tabular text-slate-700 whitespace-nowrap align-top">
                      {formatDateSlash(po.tanggal_po)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-900 font-medium align-top">
                      <div>{vendor?.nama_vendor ?? '-'}</div>
                      <div className="text-[9.5px] font-normal text-slate-500">{vendor?.kota ?? '-'}</div>
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800 align-top">
                      {po.items.length === 0 ? (
                        '-'
                      ) : (
                        <ul className="space-y-0.5">
                          {po.items.map((it, i) => (
                            <li key={`${it.produk_id}-${i}`}>
                              {it.nama_produk} <span className="font-mono-tabular text-slate-600">({it.qty} × {formatRupiah(it.harga)})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td
                      className={`border border-slate-300 px-2 py-1.5 text-center font-bold whitespace-nowrap align-top ${
                        isDiterima
                          ? 'bg-emerald-50 text-emerald-800'
                          : isSebagian
                            ? 'bg-blue-50 text-blue-800'
                            : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {isDiterima ? 'Diterima' : isSebagian ? 'Sebagian' : 'Menunggu'}
                    </td>
                    <td
                      className={`border border-slate-300 px-2 py-1.5 text-center font-bold whitespace-nowrap align-top ${
                        isLunas ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                      }`}
                    >
                      {isLunas ? 'Lunas' : 'Belum Lunas'}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono-tabular text-slate-900 whitespace-nowrap align-top">
                      {formatRupiah(po.total_amount)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {pembelianList.length > 0 && (
            <tfoot>
              <tr className="bg-blue-50 font-bold border-t-2 border-blue-700">
                <td colSpan={7} className="border border-slate-300 px-3 py-2 text-right text-blue-900 uppercase">
                  Total Pembelian Vendor
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right font-mono-tabular text-slate-900 whitespace-nowrap">
                  {formatRupiah(totalPembelian)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Section C: Piutang Berjalan */}
      <div className="space-y-1.5 print-section-avoid-break">
        <div className="bg-slate-200 border border-slate-300 px-3 py-1.5 font-bold text-slate-900 text-xs uppercase tracking-wide">
          C. Daftar Piutang Berjalan Desa ({activePiutang.length} Tagihan)
        </div>
        <table className="w-full border-collapse border border-slate-300 text-[10.5px]">
          <thead className="bg-blue-700 text-white">
            <tr>
              <th className="border border-blue-400 px-2 py-1.5 text-center w-9">No</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-left">No. Invoice</th>
              <th className="border border-blue-400 px-2 py-1.5 text-center">Jatuh Tempo</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-left">Nama Desa</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-left">Barang / Layanan Dihutangi</th>
              <th className="border border-blue-400 px-2 py-1.5 text-center">Status</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-right">Tagihan Awal</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-right">Sudah Dibayar</th>
              <th className="border border-blue-400 px-2.5 py-1.5 text-right">Sisa Piutang</th>
            </tr>
          </thead>
          <tbody>
            {activePiutang.length === 0 ? (
              <tr>
                <td colSpan={9} className="border border-slate-300 px-3 py-3 text-center italic text-slate-500">
                  Tidak ada data piutang yang sesuai filter saat ini.
                </td>
              </tr>
            ) : (
              activePiutang.map((p, idx) => {
                const desa = getDesa(p.desa_id);
                const linkedTx = txLookup.find(
                  (t) => t.id === p.transaksi_id || t.nomor_invoice === p.nomor_invoice
                );
                const paid = Math.max(0, p.jumlah_awal - p.sisa_piutang);
                const isLunas = p.status === 'lunas';
                return (
                  <tr key={p.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                    <td className="border border-slate-300 px-2 py-1.5 text-center text-slate-600 tabular-nums align-top">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap align-top">
                      {p.nomor_invoice}
                    </td>
                    <td className="border border-slate-300 px-2 py-1.5 text-center font-mono-tabular text-slate-700 whitespace-nowrap align-top">
                      {formatDateSlash(p.tanggal_jatuh_tempo)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-900 font-medium align-top">
                      {desa?.nama_desa ?? '-'}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-slate-800 align-top">
                      {!linkedTx || linkedTx.items.length === 0 ? (
                        '-'
                      ) : (
                        <ul className="space-y-0.5">
                          {linkedTx.items.map((it, i) => (
                            <li key={`${it.produk_id}-${i}`}>
                              {it.nama_item} <span className="font-mono-tabular text-slate-600">({it.qty} × {formatRupiah(it.harga)})</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td
                      className={`border border-slate-300 px-2 py-1.5 text-center font-bold whitespace-nowrap align-top ${
                        isLunas ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'
                      }`}
                    >
                      {isLunas ? 'Lunas' : 'Belum Lunas'}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono-tabular text-slate-900 whitespace-nowrap align-top">
                      {formatRupiah(p.jumlah_awal)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono-tabular text-emerald-800 whitespace-nowrap align-top">
                      {formatRupiah(paid)}
                    </td>
                    <td
                      className={`border border-slate-300 px-2.5 py-1.5 text-right font-mono-tabular whitespace-nowrap align-top ${
                        p.sisa_piutang > 0 ? 'text-rose-700 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {formatRupiah(p.sisa_piutang)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {activePiutang.length > 0 && (
            <tfoot>
              <tr className="bg-blue-50 font-bold border-t-2 border-blue-700">
                <td colSpan={6} className="border border-slate-300 px-3 py-2 text-right text-blue-900 uppercase">
                  Total Piutang
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right font-mono-tabular text-slate-900 whitespace-nowrap">
                  {formatRupiah(totalPiutangAwal)}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right font-mono-tabular text-emerald-800 whitespace-nowrap">
                  {formatRupiah(totalPiutangDibayar)}
                </td>
                <td className="border border-slate-300 px-2.5 py-2 text-right font-mono-tabular text-rose-800 whitespace-nowrap">
                  {formatRupiah(totalSisaPiutang)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Signature / Pengesahan Block */}
      <div className="pt-4 flex justify-end print-section-avoid-break">
        <div className="w-64 text-center text-[11px] space-y-12">
          <div>
            <div>Banjarnegara, {printedDateOnly}</div>
            <div className="font-semibold text-slate-800 mt-0.5">Penanggung Jawab Laporan</div>
          </div>
          <div className="border-t border-slate-400 pt-1.5 font-bold text-slate-900">
            {printedBy || 'Administrator'}
          </div>
        </div>
      </div>
    </div>
  );
};
