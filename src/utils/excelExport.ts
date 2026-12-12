import writeXlsxFile from 'write-excel-file/browser';
import type { CellObject, Row, Sheet } from 'write-excel-file/browser';
import { formatLocalDateIso } from './dateHelper';
import type {
  DesaItem,
  PembelianItem,
  PiutangItem,
  TransaksiItem,
  VendorItem,
} from '../types/simad';

export interface ExportLaporanExcelParams {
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
  exportedBy: string;
}

const BORDER_COLOR = '#CBD5E1';
const DARK_HEADER_BG = '#0F172A';
const SUB_HEADER_BG = '#1E293B';
const TABLE_HEADER_BG = '#1D4ED8';
const META_LABEL_BG = '#F1F5F9';
const TOTAL_ROW_BG = '#EFF6FF';
const ZEBRA_BG = '#F8FAFC';

function parseIsoDateToUtc(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

function formatIsoDateLabel(isoDate: string): string {
  const parsed = parseIsoDateToUtc(isoDate);
  if (!parsed) return isoDate;
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function buildPeriodeLabel(dateFrom: string, dateTo: string): string {
  if (dateFrom && dateTo) {
    return `${formatIsoDateLabel(dateFrom)} s/d ${formatIsoDateLabel(dateTo)}`;
  }
  if (dateFrom) {
    return `Mulai ${formatIsoDateLabel(dateFrom)}`;
  }
  if (dateTo) {
    return `Sampai ${formatIsoDateLabel(dateTo)}`;
  }
  return 'Semua Periode';
}

function formatPaymentStatusLabel(status: TransaksiItem['status_pembayaran']): string {
  if (status === 'lunas') return 'Lunas';
  if (status === 'dp') return 'DP';
  return 'Belum Bayar';
}

function formatMethodLabel(method: TransaksiItem['metode_pembayaran']): string {
  if (method === 'tunai') return 'Tunai';
  if (method === 'dp_pelunasan') return 'DP / Pelunasan';
  return 'Tempo';
}

function getPaymentStatusColors(status: TransaksiItem['status_pembayaran']): {
  bg: string;
  text: string;
} {
  if (status === 'lunas') return { bg: '#ECFDF5', text: '#065F46' };
  if (status === 'dp') return { bg: '#FFFBEB', text: '#92400E' };
  return { bg: '#FFF1F2', text: '#9F1239' };
}

function metaLabelCell(value: string, columnSpan = 2): Row {
  const cell: CellObject = {
    value,
    type: String,
    fontWeight: 'bold',
    fontSize: 10,
    textColor: '#334155',
    backgroundColor: META_LABEL_BG,
    borderColor: BORDER_COLOR,
    borderStyle: 'thin',
    alignVertical: 'center',
    columnSpan,
  };
  return [cell, ...Array<null>(columnSpan - 1).fill(null)];
}

function metaValueCell(value: string, columnSpan = 3): Row {
  const cell: CellObject = {
    value,
    type: String,
    fontSize: 10,
    textColor: '#0F172A',
    backgroundColor: '#FFFFFF',
    borderColor: BORDER_COLOR,
    borderStyle: 'thin',
    alignVertical: 'center',
    columnSpan,
  };
  return [cell, ...Array<null>(columnSpan - 1).fill(null)];
}

function tableHeaderCell(
  value: string,
  align: 'left' | 'center' | 'right' = 'left'
): CellObject {
  return {
    value,
    type: String,
    fontWeight: 'bold',
    fontSize: 10,
    textColor: '#FFFFFF',
    backgroundColor: TABLE_HEADER_BG,
    borderColor: '#93C5FD',
    borderStyle: 'thin',
    align,
    alignVertical: 'center',
    wrap: true,
    height: 26,
  };
}

function makeDateCell(
  isoDate: string,
  backgroundColor: string
): CellObject {
  const parsed = parseIsoDateToUtc(isoDate);
  if (parsed) {
    return {
      value: parsed,
      type: Date,
      format: 'dd/mm/yyyy',
      fontSize: 10,
      textColor: '#334155',
      backgroundColor,
      borderColor: BORDER_COLOR,
      borderStyle: 'thin',
      align: 'center',
      alignVertical: 'center',
    };
  }
  return {
    value: isoDate || '-',
    type: String,
    fontSize: 10,
    textColor: '#334155',
    backgroundColor,
    borderColor: BORDER_COLOR,
    borderStyle: 'thin',
    align: 'center',
    alignVertical: 'center',
  };
}

function makeCurrencyCell(
  value: number,
  backgroundColor: string,
  textColor = '#0F172A',
  fontWeight?: 'bold'
): CellObject {
  return {
    value,
    type: Number,
    format: '#,##0',
    fontSize: 10,
    fontWeight,
    textColor,
    backgroundColor,
    borderColor: BORDER_COLOR,
    borderStyle: 'thin',
    align: 'right',
    alignVertical: 'center',
  };
}

export async function exportLaporanExcel({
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
  exportedBy,
}: ExportLaporanExcelParams): Promise<void> {
  const getDesa = (id: number) => desaList.find((d) => d.id === id);
  const getVendor = (id: number) => vendorList.find((v) => v.id === id);
  const txLookup = allTransaksiList ?? transaksiList;
  const formatSaleItemsText = (items: TransaksiItem['items']): string =>
    items.length === 0
      ? '-'
      : items
          .map((it) => `${it.nama_item} (${it.qty} × Rp ${it.harga.toLocaleString('id-ID')})`)
          .join(', ');
  const formatPurchaseItemsText = (items: PembelianItem['items']): string =>
    items.length === 0
      ? '-'
      : items
          .map((it) => `${it.nama_produk} (${it.qty} × Rp ${it.harga.toLocaleString('id-ID')})`)
          .join(', ');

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
  const exportedAtLabel = now.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const totalPenjualan = transaksiList.reduce((s, t) => s + t.total_amount, 0);
  const totalPembelian = pembelianList.reduce((s, p) => s + p.total_amount, 0);
  const totalPiutang = piutangList.reduce((s, p) => s + p.sisa_piutang, 0);

  // =========================================================================
  // SHEET 1: LAPORAN PENJUALAN (11 columns)
  // =========================================================================
  const sheet1Rows: Row[] = [
    // Row 1: Title banner
    [
      {
        value: 'LAPORAN TERPADU PENJUALAN DESA — SIMAD BANJARNEGARA',
        type: String,
        fontWeight: 'bold',
        fontSize: 13,
        textColor: '#FFFFFF',
        backgroundColor: DARK_HEADER_BG,
        align: 'left',
        alignVertical: 'center',
        height: 30,
        columnSpan: 11,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ],
    // Row 2: Subtitle banner
    [
      {
        value: 'Rekapitulasi Transaksi Penjualan, Pengadaan Vendor, dan Piutang Berjalan',
        type: String,
        fontSize: 10,
        textColor: '#E2E8F0',
        backgroundColor: SUB_HEADER_BG,
        align: 'left',
        alignVertical: 'center',
        height: 20,
        columnSpan: 11,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ],
    // Row 3: Spacer
    [],
    // Row 4: Metadata 1
    [
      ...metaLabelCell('Periode Laporan', 2),
      ...metaValueCell(periodeLabel, 3),
      ...metaLabelCell('Filter Status', 2),
      ...metaValueCell(statusFilterLabel, 4),
    ],
    // Row 5: Metadata 2
    [
      ...metaLabelCell('Filter Desa', 2),
      ...metaValueCell(desaFilterLabel, 3),
      ...metaLabelCell('Tanggal Export', 2),
      ...metaValueCell(exportedAtLabel, 4),
    ],
    // Row 6: Metadata 3
    [
      ...metaLabelCell('Diekspor Oleh', 2),
      ...metaValueCell(exportedBy || 'Administrator', 3),
      ...metaLabelCell('Jumlah Invoice', 2),
      ...metaValueCell(`${transaksiList.length} Transaksi`, 4),
    ],
    // Row 7: Spacer
    [],
    // Row 8: Summary KPI strip (11 cols: 3 + 4 + 4)
    [
      {
        value: 'Total Omzet Penjualan',
        type: String,
        fontWeight: 'bold',
        fontSize: 9,
        textColor: '#475569',
        backgroundColor: '#F8FAFC',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'left',
        alignVertical: 'center',
        columnSpan: 3,
      },
      null,
      null,
      {
        value: 'Total Pembelian Vendor',
        type: String,
        fontWeight: 'bold',
        fontSize: 9,
        textColor: '#475569',
        backgroundColor: '#F8FAFC',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'left',
        alignVertical: 'center',
        columnSpan: 4,
      },
      null,
      null,
      null,
      {
        value: 'Sisa Piutang Berjalan',
        type: String,
        fontWeight: 'bold',
        fontSize: 9,
        textColor: '#9F1239',
        backgroundColor: '#FFF1F2',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'left',
        alignVertical: 'center',
        columnSpan: 4,
      },
      null,
      null,
      null,
    ],
    // Row 9: Summary KPI Values
    [
      {
        value: totalPenjualan,
        type: Number,
        format: '"Rp "#,##0',
        fontWeight: 'bold',
        fontSize: 12,
        textColor: '#0F172A',
        backgroundColor: '#FFFFFF',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'left',
        alignVertical: 'center',
        height: 24,
        columnSpan: 3,
      },
      null,
      null,
      {
        value: totalPembelian,
        type: Number,
        format: '"Rp "#,##0',
        fontWeight: 'bold',
        fontSize: 12,
        textColor: '#0F172A',
        backgroundColor: '#FFFFFF',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'left',
        alignVertical: 'center',
        height: 24,
        columnSpan: 4,
      },
      null,
      null,
      null,
      {
        value: totalPiutang,
        type: Number,
        format: '"Rp "#,##0',
        fontWeight: 'bold',
        fontSize: 12,
        textColor: '#9F1239',
        backgroundColor: '#FFFFFF',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'left',
        alignVertical: 'center',
        height: 24,
        columnSpan: 4,
      },
      null,
      null,
      null,
    ],
    // Row 10: Spacer
    [],
    // Row 11: Table Header (frozen sticky row = 11)
    [
      tableHeaderCell('No', 'center'),
      tableHeaderCell('No. Invoice', 'left'),
      tableHeaderCell('Tanggal', 'center'),
      tableHeaderCell('Nama Desa', 'left'),
      tableHeaderCell('Kecamatan', 'left'),
      tableHeaderCell('Barang / Layanan Dibeli', 'left'),
      tableHeaderCell('Metode', 'center'),
      tableHeaderCell('Status', 'center'),
      tableHeaderCell('Total Tagihan (Rp)', 'right'),
      tableHeaderCell('Terbayar (Rp)', 'right'),
      tableHeaderCell('Sisa Piutang (Rp)', 'right'),
    ],
  ];

  const sheet1StickyRows = sheet1Rows.length; // Row 11
  const s1DataStart = sheet1Rows.length + 1;

  if (transaksiList.length === 0) {
    sheet1Rows.push([
      {
        value: 'Tidak ada data transaksi yang sesuai dengan filter periode/desa/status saat ini.',
        type: String,
        fontStyle: 'italic',
        fontSize: 10,
        textColor: '#64748B',
        backgroundColor: '#FFFFFF',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'center',
        alignVertical: 'center',
        height: 24,
        columnSpan: 11,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  } else {
    transaksiList.forEach((t, idx) => {
      const desa = getDesa(t.desa_id);
      const rowBg = idx % 2 === 1 ? ZEBRA_BG : '#FFFFFF';
      const statusColors = getPaymentStatusColors(t.status_pembayaran);

      sheet1Rows.push([
        {
          value: idx + 1,
          type: Number,
          fontSize: 10,
          textColor: '#475569',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'center',
          alignVertical: 'center',
          height: 20,
        },
        {
          value: t.nomor_invoice,
          type: String,
          fontWeight: 'bold',
          fontSize: 10,
          textColor: '#0F172A',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
        },
        makeDateCell(t.tanggal, rowBg),
        {
          value: desa?.nama_desa ?? '-',
          type: String,
          fontSize: 10,
          textColor: '#0F172A',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
        },
        {
          value: desa?.kecamatan ?? '-',
          type: String,
          fontSize: 10,
          textColor: '#475569',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
        },
        {
          value: formatSaleItemsText(t.items),
          type: String,
          fontSize: 10,
          textColor: '#0F172A',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
          wrap: true,
        },
        {
          value: formatMethodLabel(t.metode_pembayaran),
          type: String,
          fontSize: 10,
          textColor: '#334155',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'center',
          alignVertical: 'center',
        },
        {
          value: formatPaymentStatusLabel(t.status_pembayaran),
          type: String,
          fontWeight: 'bold',
          fontSize: 10,
          textColor: statusColors.text,
          backgroundColor: statusColors.bg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'center',
          alignVertical: 'center',
        },
        makeCurrencyCell(t.total_amount, rowBg, '#0F172A'),
        makeCurrencyCell(t.dp_amount, rowBg, '#065F46'),
        makeCurrencyCell(
          t.sisa_amount,
          rowBg,
          t.sisa_amount > 0 ? '#9F1239' : '#64748B'
        ),
      ]);
    });

    const s1DataEnd = sheet1Rows.length;
    sheet1Rows.push([
      {
        value: 'TOTAL PENJUALAN',
        type: String,
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#1E3A8A',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
        height: 24,
        columnSpan: 8,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      {
        value: `SUM(I${s1DataStart}:I${s1DataEnd})`,
        type: 'Formula',
        format: '#,##0',
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#0F172A',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
      },
      {
        value: `SUM(J${s1DataStart}:J${s1DataEnd})`,
        type: 'Formula',
        format: '#,##0',
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#065F46',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
      },
      {
        value: `SUM(K${s1DataStart}:K${s1DataEnd})`,
        type: 'Formula',
        format: '#,##0',
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#9F1239',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
      },
    ]);
  }

  // =========================================================================
  // SHEET 2: PEMBELIAN & PIUTANG (9 columns)
  // =========================================================================
  const sheet2Rows: Row[] = [
    [
      {
        value: 'REKAP PEMBELIAN VENDOR & PIUTANG DESA — SIMAD BANJARNEGARA',
        type: String,
        fontWeight: 'bold',
        fontSize: 13,
        textColor: '#FFFFFF',
        backgroundColor: DARK_HEADER_BG,
        align: 'left',
        alignVertical: 'center',
        height: 30,
        columnSpan: 9,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ],
    [
      ...metaLabelCell('Periode Laporan', 2),
      ...metaValueCell(periodeLabel, 2),
      ...metaLabelCell('Tanggal Export', 2),
      ...metaValueCell(exportedAtLabel, 3),
    ],
    [
      ...metaLabelCell('Filter Desa', 2),
      ...metaValueCell(desaFilterLabel, 2),
      ...metaLabelCell('Diekspor Oleh', 2),
      ...metaValueCell(exportedBy || 'Administrator', 3),
    ],
    [],
    // Section A title
    [
      {
        value: 'A. DAFTAR PEMBELIAN VENDOR (PURCHASE ORDER)',
        type: String,
        fontWeight: 'bold',
        fontSize: 11,
        textColor: '#0F172A',
        backgroundColor: '#E2E8F0',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'left',
        alignVertical: 'center',
        height: 22,
        columnSpan: 9,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ],
    [
      tableHeaderCell('No', 'center'),
      tableHeaderCell('Nomor PO', 'left'),
      tableHeaderCell('Tanggal PO', 'center'),
      tableHeaderCell('Nama Vendor', 'left'),
      tableHeaderCell('Kota', 'left'),
      tableHeaderCell('Barang Dipesan', 'left'),
      tableHeaderCell('Penerimaan', 'center'),
      tableHeaderCell('Pembayaran', 'center'),
      tableHeaderCell('Total PO (Rp)', 'right'),
    ],
  ];

  const poStart = sheet2Rows.length + 1;
  if (pembelianList.length === 0) {
    sheet2Rows.push([
      {
        value: 'Tidak ada data pembelian vendor pada periode yang dipilih.',
        type: String,
        fontStyle: 'italic',
        fontSize: 10,
        textColor: '#64748B',
        backgroundColor: '#FFFFFF',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'center',
        alignVertical: 'center',
        height: 22,
        columnSpan: 9,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  } else {
    pembelianList.forEach((po, idx) => {
      const vendor = getVendor(po.vendor_id);
      const rowBg = idx % 2 === 1 ? ZEBRA_BG : '#FFFFFF';
      const isLunas = po.status_pembayaran === 'lunas';
      const isDiterima = po.status_penerimaan === 'diterima';
      const isSebagian = po.status_penerimaan === 'sebagian';
      const statusPenerimaanText = isDiterima ? 'Diterima' : isSebagian ? 'Sebagian' : 'Menunggu';
      const statusPenerimaanColor = isDiterima ? '#065F46' : isSebagian ? '#1E40AF' : '#92400E';
      const statusPenerimaanBg = isDiterima ? '#ECFDF5' : isSebagian ? '#EFF6FF' : '#FFFBEB';

      sheet2Rows.push([
        {
          value: idx + 1,
          type: Number,
          fontSize: 10,
          textColor: '#475569',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'center',
          alignVertical: 'center',
          height: 20,
        },
        {
          value: po.nomor_po,
          type: String,
          fontWeight: 'bold',
          fontSize: 10,
          textColor: '#0F172A',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
        },
        makeDateCell(po.tanggal_po, rowBg),
        {
          value: vendor?.nama_vendor ?? '-',
          type: String,
          fontSize: 10,
          textColor: '#0F172A',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
        },
        {
          value: vendor?.kota ?? '-',
          type: String,
          fontSize: 10,
          textColor: '#475569',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
        },
        {
          value: formatPurchaseItemsText(po.items),
          type: String,
          fontSize: 10,
          textColor: '#0F172A',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
          wrap: true,
        },
        {
          value: statusPenerimaanText,
          type: String,
          fontWeight: 'bold',
          fontSize: 10,
          textColor: statusPenerimaanColor,
          backgroundColor: statusPenerimaanBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'center',
          alignVertical: 'center',
        },
        {
          value: isLunas ? 'Lunas' : 'Belum Lunas',
          type: String,
          fontWeight: 'bold',
          fontSize: 10,
          textColor: isLunas ? '#065F46' : '#9F1239',
          backgroundColor: isLunas ? '#ECFDF5' : '#FFF1F2',
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'center',
          alignVertical: 'center',
        },
        makeCurrencyCell(po.total_amount, rowBg, '#0F172A'),
      ]);
    });

    const poEnd = sheet2Rows.length;
    sheet2Rows.push([
      {
        value: 'TOTAL PEMBELIAN VENDOR',
        type: String,
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#1E3A8A',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
        height: 22,
        columnSpan: 8,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      {
        value: `SUM(I${poStart}:I${poEnd})`,
        type: 'Formula',
        format: '#,##0',
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#0F172A',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
      },
    ]);
  }

  // Spacer + Section B: Piutang
  sheet2Rows.push([], [
    {
      value: 'B. DAFTAR PIUTANG BERJALAN DESA',
      type: String,
      fontWeight: 'bold',
      fontSize: 11,
      textColor: '#0F172A',
      backgroundColor: '#E2E8F0',
      borderColor: BORDER_COLOR,
      borderStyle: 'thin',
      align: 'left',
      alignVertical: 'center',
      height: 22,
      columnSpan: 9,
    },
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  sheet2Rows.push([
    tableHeaderCell('No', 'center'),
    tableHeaderCell('No. Invoice', 'left'),
    tableHeaderCell('Jatuh Tempo', 'center'),
    tableHeaderCell('Nama Desa', 'left'),
    tableHeaderCell('Barang / Layanan Dihutangi', 'left'),
    tableHeaderCell('Status Piutang', 'center'),
    tableHeaderCell('Tagihan Awal (Rp)', 'right'),
    tableHeaderCell('Sudah Dibayar (Rp)', 'right'),
    tableHeaderCell('Sisa Piutang (Rp)', 'right'),
  ]);

  const piutangStart = sheet2Rows.length + 1;
  if (piutangList.length === 0) {
    sheet2Rows.push([
      {
        value: 'Tidak ada data piutang yang sesuai filter saat ini.',
        type: String,
        fontStyle: 'italic',
        fontSize: 10,
        textColor: '#64748B',
        backgroundColor: '#FFFFFF',
        borderColor: BORDER_COLOR,
        borderStyle: 'thin',
        align: 'center',
        alignVertical: 'center',
        height: 22,
        columnSpan: 9,
      },
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  } else {
    piutangList.forEach((p, idx) => {
      const desa = getDesa(p.desa_id);
      const linkedTx = txLookup.find(
        (t) => t.id === p.transaksi_id || t.nomor_invoice === p.nomor_invoice
      );
      const rowBg = idx % 2 === 1 ? ZEBRA_BG : '#FFFFFF';
      const paid = Math.max(0, p.jumlah_awal - p.sisa_piutang);
      const isLunas = p.status === 'lunas';

      sheet2Rows.push([
        {
          value: idx + 1,
          type: Number,
          fontSize: 10,
          textColor: '#475569',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'center',
          alignVertical: 'center',
          height: 20,
        },
        {
          value: p.nomor_invoice,
          type: String,
          fontWeight: 'bold',
          fontSize: 10,
          textColor: '#0F172A',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
        },
        makeDateCell(p.tanggal_jatuh_tempo, rowBg),
        {
          value: desa?.nama_desa ?? '-',
          type: String,
          fontSize: 10,
          textColor: '#0F172A',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
        },
        {
          value: linkedTx ? formatSaleItemsText(linkedTx.items) : '-',
          type: String,
          fontSize: 10,
          textColor: '#0F172A',
          backgroundColor: rowBg,
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'left',
          alignVertical: 'center',
          wrap: true,
        },
        {
          value: isLunas ? 'Lunas' : 'Belum Lunas',
          type: String,
          fontWeight: 'bold',
          fontSize: 10,
          textColor: isLunas ? '#065F46' : '#9F1239',
          backgroundColor: isLunas ? '#ECFDF5' : '#FFF1F2',
          borderColor: BORDER_COLOR,
          borderStyle: 'thin',
          align: 'center',
          alignVertical: 'center',
        },
        makeCurrencyCell(p.jumlah_awal, rowBg, '#0F172A'),
        makeCurrencyCell(paid, rowBg, '#065F46'),
        makeCurrencyCell(p.sisa_piutang, rowBg, p.sisa_piutang > 0 ? '#9F1239' : '#64748B'),
      ]);
    });

    const piutangEnd = sheet2Rows.length;
    sheet2Rows.push([
      {
        value: 'TOTAL PIUTANG',
        type: String,
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#1E3A8A',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
        height: 22,
        columnSpan: 6,
      },
      null,
      null,
      null,
      null,
      null,
      {
        value: `SUM(G${piutangStart}:G${piutangEnd})`,
        type: 'Formula',
        format: '#,##0',
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#0F172A',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
      },
      {
        value: `SUM(H${piutangStart}:H${piutangEnd})`,
        type: 'Formula',
        format: '#,##0',
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#065F46',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
      },
      {
        value: `SUM(I${piutangStart}:I${piutangEnd})`,
        type: 'Formula',
        format: '#,##0',
        fontWeight: 'bold',
        fontSize: 10,
        textColor: '#9F1239',
        backgroundColor: TOTAL_ROW_BG,
        borderColor: '#93C5FD',
        borderStyle: 'thin',
        topBorderStyle: 'medium',
        topBorderColor: '#1D4ED8',
        align: 'right',
        alignVertical: 'center',
      },
    ]);
  }

  const sheets: Sheet<File>[] = [
    {
      sheet: 'Laporan Penjualan',
      data: sheet1Rows,
      orientation: 'landscape',
      stickyRowsCount: sheet1StickyRows,
      columns: [
        { width: 6 },
        { width: 20 },
        { width: 13 },
        { width: 20 },
        { width: 16 },
        { width: 38 },
        { width: 15 },
        { width: 13 },
        { width: 19 },
        { width: 17 },
        { width: 18 },
      ],
    },
    {
      sheet: 'Pembelian & Piutang',
      data: sheet2Rows,
      orientation: 'landscape',
      columns: [
        { width: 6 },
        { width: 20 },
        { width: 14 },
        { width: 22 },
        { width: 18 },
        { width: 36 },
        { width: 16 },
        { width: 17 },
        { width: 19 },
      ],
    },
  ];

  const dateTag = dateFrom && dateTo ? `${dateFrom}_sd_${dateTo}` : formatLocalDateIso(now);
  const fileName = `Laporan-SIMAD-${dateTag}.xlsx`;

  await writeXlsxFile(sheets, {
    fontFamily: 'Calibri',
    fontSize: 11,
    worker: false,
  }).toFile(fileName);
}
