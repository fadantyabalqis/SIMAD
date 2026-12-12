import { formatRupiah } from '../context/SimadContext';
import type { PortalOrderRecord, PortalRekeningSnapshot } from '../types/portalOrder';
import { labelStatusPembayaran } from './pembayaran';
import { getDesaCode } from './invoiceCode';

function triggerDownloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function formatTanggalDoc(iso?: string) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function exportCanvasAsPng(canvas: HTMLCanvasElement, filename: string) {
  canvas.toBlob((blob) => {
    if (blob) {
      triggerDownloadBlob(blob, filename);
    }
  }, 'image/png');
}

/**
 * Menghasilkan & mengunduh gambar PNG Bukti Pesanan resmi (tanpa butuh login).
 */
export function downloadBuktiPesananPng(order: PortalOrderRecord) {
  const width = 900;
  const scale = 2;
  const padX = 56;
  const contentW = width - padX * 2;

  const tempCanvas = document.createElement('canvas');
  const tempCtx = tempCanvas.getContext('2d');
  if (!tempCtx) return;

  tempCtx.font = '600 15px system-ui, -apple-system, sans-serif';
  const itemHeights = order.items.map((it) => {
    const lines = wrapLines(tempCtx, `${it.nama} (${it.kode})`, 410);
    return Math.max(40, lines.length * 20 + 18);
  });
  const totalItemsHeight = itemHeights.reduce((a, b) => a + b, 0);

  const noteLines = order.catatan
    ? wrapLines(tempCtx, order.catatan, contentW - 32)
    : [];
  const noteBlockHeight = noteLines.length > 0 ? 52 + noteLines.length * 20 : 0;

  const height = 470 + totalItemsHeight + noteBlockHeight + 170;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  // Canvas background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Top Header Band
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, 128);

  ctx.fillStyle = '#93c5fd';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('SIMAD DESA ONLINE · BANJARNEGARA', padX, 44);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('BUKTI PENGAJUAN PESANAN DESA', padX, 78);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Dicetak: ${formatTanggalDoc()}`, padX, 104);

  // Order Code right box
  ctx.textAlign = 'right';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('KODE PESANAN', width - padX, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(order.orderCode, width - padX, 76);
  ctx.fillStyle = '#bfdbfe';
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  const statusLabel =
    order.status === 'dikonversi'
      ? `Disetujui (${order.convertedInvoice ?? 'Invoice'})`
      : order.status === 'ditolak'
        ? 'Ditolak'
        : 'Menunggu Verifikasi Admin';
  ctx.fillText(statusLabel, width - padX, 102);
  ctx.textAlign = 'left';

  // Metadata Box
  let y = 156;
  drawRoundedRect(ctx, padX, y, contentW, 134, 12, '#f8fafc', '#e2e8f0');

  const col2X = padX + contentW / 2 + 12;
  ctx.fillStyle = '#64748b';
  ctx.font = '600 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('PEMESAN / PERWAKILAN', padX + 20, y + 30);
  ctx.fillText('DESA TUJUAN & KONTAK', col2X, y + 30);

  const orderKodeDesa = order.kodeDesa || getDesaCode(order.namaDesa, order.desaId);
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 16px system-ui, -apple-system, sans-serif';
  ctx.fillText(order.namaPemesan, padX + 20, y + 56);
  ctx.fillText(`${order.namaDesa} (${orderKodeDesa})`, col2X, y + 56);

  ctx.fillStyle = '#475569';
  ctx.font = '400 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Jabatan: ${order.jabatanPemesan}`, padX + 20, y + 80);
  ctx.fillText(`Kec. ${order.kecamatan || 'Banjarnegara'} · WA ${order.noWhatsapp}`, col2X, y + 80);

  ctx.fillStyle = '#475569';
  ctx.fillText(`Tanggal Order: ${formatTanggalDoc(order.createdAtIso)}`, padX + 20, y + 106);
  const payMethodText =
    order.metodePembayaran === 'tunai'
      ? 'Tunai / Transfer Penuh'
      : order.metodePembayaran === 'dp_pelunasan'
        ? 'DP + Pelunasan (Transfer Bank)'
        : 'Tempo (Piutang Desa)';
  ctx.fillText(`Metode: ${payMethodText}`, col2X, y + 106);

  // Table Header
  y += 162;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(padX, y, contentW, 38);
  ctx.fillStyle = '#334155';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('ITEM LAYANAN / PRODUK', padX + 16, y + 24);
  ctx.textAlign = 'center';
  ctx.fillText('QTY', padX + 510, y + 24);
  ctx.textAlign = 'right';
  ctx.fillText('HARGA', padX + 640, y + 24);
  ctx.fillText('SUBTOTAL', width - padX - 16, y + 24);
  ctx.textAlign = 'left';

  y += 38;
  order.items.forEach((it, idx) => {
    const rowH = itemHeights[idx];
    if (idx % 2 === 1) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(padX, y, contentW, rowH);
    }
    ctx.font = '600 14px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#0f172a';
    const lines = wrapLines(ctx, `${it.nama} (${it.kode})`, 410);
    lines.forEach((line, lIdx) => {
      ctx.fillText(line, padX + 16, y + 24 + lIdx * 20);
    });

    ctx.font = '500 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#334155';
    ctx.textAlign = 'center';
    ctx.fillText(`${it.qty} ${it.satuan}`, padX + 510, y + 24);

    ctx.textAlign = 'right';
    ctx.fillText(formatRupiah(it.harga), padX + 640, y + 24);
    ctx.font = '700 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(formatRupiah(it.harga * it.qty), width - padX - 16, y + 24);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y + rowH);
    ctx.lineTo(width - padX, y + rowH);
    ctx.stroke();
    y += rowH;
  });

  // Total Row
  y += 18;
  drawRoundedRect(ctx, padX, y, contentW, 64, 10, '#eff6ff', '#bfdbfe');
  ctx.fillStyle = '#1e3a8a';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('TOTAL ESTIMASI PESANAN', padX + 20, y + 38);
  ctx.textAlign = 'right';
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#1d4ed8';
  ctx.fillText(formatRupiah(order.totalEstimasi), width - padX - 20, y + 40);
  ctx.textAlign = 'left';
  y += 84;

  // Optional notes
  if (noteLines.length > 0) {
    drawRoundedRect(ctx, padX, y, contentW, 38 + noteLines.length * 20, 10, '#f8fafc', '#e2e8f0');
    ctx.fillStyle = '#475569';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.fillText('CATATAN PEMESAN', padX + 16, y + 24);
    ctx.fillStyle = '#1e293b';
    ctx.font = '400 13px system-ui, -apple-system, sans-serif';
    noteLines.forEach((line, i) => {
      ctx.fillText(line, padX + 16, y + 46 + i * 20);
    });
    y += 52 + noteLines.length * 20;
  }

  // Footer note
  ctx.strokeStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(padX, y + 12);
  ctx.lineTo(width - padX, y + 12);
  ctx.stroke();

  ctx.fillStyle = '#64748b';
  ctx.font = '400 12px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Dokumen ini dihasilkan otomatis oleh Portal SIMAD Desa Online Banjarnegara sebagai bukti pengajuan pesanan sah.',
    padX,
    y + 38
  );
  ctx.fillText(
    `Gunakan Kode Order ${order.orderCode} pada Halaman Lacak Order / Transfer Pembayaran kapan saja.`,
    padX,
    y + 58
  );

  exportCanvasAsPng(canvas, `Bukti-Pesanan-${order.orderCode}.png`);
}

/**
 * Menghasilkan & mengunduh gambar PNG Bukti Pembayaran / Instruksi Transfer resmi.
 */
export function downloadBuktiPembayaranPng(
  order: PortalOrderRecord,
  fallbackRekening?: PortalRekeningSnapshot
) {
  const width = 900;
  const height = 760;
  const scale = 2;
  const padX = 56;
  const contentW = width - padX * 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const isLunas = order.statusPembayaran === 'LUNAS';
  const isDpVerified =
    order.statusPembayaran === 'DP_DIVERIFIKASI' ||
    order.statusPembayaran === 'TERVERIFIKASI_SEMENTARA';
  const isPendingVerify =
    order.statusPembayaran === 'MENUNGGU_VERIFIKASI_DP' ||
    order.statusPembayaran === 'MENUNGGU_VERIFIKASI_PELUNASAN';
  const isRejected = order.statusPembayaran === 'DP_DITOLAK';

  // Header
  ctx.fillStyle = isLunas ? '#065f46' : '#0f172a';
  ctx.fillRect(0, 0, width, 128);

  ctx.fillStyle = isLunas ? '#a7f3d0' : '#93c5fd';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('SIMAD DESA ONLINE · BUKTI PEMBAYARAN & TRANSFER', padX, 44);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('BUKTI PEMBAYARAN PESANAN DESA', padX, 78);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '400 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Dicetak: ${formatTanggalDoc()}`, padX, 104);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('KODE PESANAN', width - padX, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(order.orderCode, width - padX, 76);
  if (order.convertedInvoice) {
    ctx.fillStyle = '#a7f3d0';
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`Invoice: ${order.convertedInvoice}`, width - padX, 102);
  }
  ctx.textAlign = 'left';

  // Status Banner
  let y = 154;
  const statusText = order.statusPembayaran
    ? labelStatusPembayaran(order.statusPembayaran)
    : order.metodePembayaran === 'tunai'
      ? 'Menunggu Pembayaran Penuh'
      : order.metodePembayaran === 'tempo'
        ? 'Pembayaran Tempo (Hutang Desa)'
        : 'Menunggu Pembayaran DP';

  const statusFill = isLunas ? '#ecfdf5' : isDpVerified ? '#eff6ff' : isRejected ? '#fff1f2' : '#fffbeb';
  const statusStroke = isLunas ? '#a7f3d0' : isDpVerified ? '#bfdbfe' : isRejected ? '#fecdd3' : '#fde68a';
  const statusColor = isLunas ? '#047857' : isDpVerified ? '#1d4ed8' : isRejected ? '#be123c' : '#b45309';

  drawRoundedRect(ctx, padX, y, contentW, 64, 12, statusFill, statusStroke);
  ctx.fillStyle = '#64748b';
  ctx.font = '700 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('STATUS PEMBAYARAN SAAT INI', padX + 20, y + 24);
  ctx.fillStyle = statusColor;
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(statusText.toUpperCase(), padX + 20, y + 49);

  // Payment breakdown boxes
  y += 86;
  const terbayarNominal =
    order.totalTerbayar ??
    (isLunas ? order.totalEstimasi : isDpVerified ? (order.nominalDp ?? 0) : 0);
  const sisaNominal =
    order.sisaPelunasan !== undefined
      ? order.sisaPelunasan
      : Math.max(0, order.totalEstimasi - terbayarNominal);

  const boxW = (contentW - 24) / 3;
  const stats = [
    { label: 'TOTAL TAGIHAN', val: formatRupiah(order.totalEstimasi), bg: '#f8fafc', fg: '#0f172a' },
    {
      label: isLunas ? 'TERBAYAR LUNAS' : 'TERVERIFIKASI SEMENTARA',
      val: formatRupiah(terbayarNominal),
      bg: '#eff6ff',
      fg: '#1d4ed8',
    },
    { label: 'SISA TAGIHAN / HUTANG', val: isLunas ? 'Rp 0 (Lunas)' : formatRupiah(sisaNominal), bg: '#f8fafc', fg: '#0f172a' },
  ];

  stats.forEach((st, idx) => {
    const bx = padX + idx * (boxW + 12);
    drawRoundedRect(ctx, bx, y, boxW, 82, 10, st.bg, '#e2e8f0');
    ctx.fillStyle = '#64748b';
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    ctx.fillText(st.label, bx + 16, y + 28);
    ctx.fillStyle = st.fg;
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(st.val, bx + 16, y + 58);
  });

  // Bank Account & Customer Info
  y += 106;
  const rek = order.rekeningAdmin ?? fallbackRekening;
  drawRoundedRect(ctx, padX, y, contentW, 134, 12, '#f8fafc', '#e2e8f0');
  const col2X = padX + contentW / 2 + 12;

  ctx.fillStyle = '#64748b';
  ctx.font = '700 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('REKENING TUJUAN RESMI', padX + 20, y + 28);
  ctx.fillText('DATA PEMESAN & DESA', col2X, y + 28);

  if (rek) {
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(rek.namaBank, padX + 20, y + 54);
    ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#1d4ed8';
    ctx.fillText(rek.nomorRekening, padX + 20, y + 80);
    ctx.fillStyle = '#475569';
    ctx.font = '400 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(`a.n. ${rek.atasNama}`, padX + 20, y + 104);
  } else {
    ctx.fillStyle = '#475569';
    ctx.font = '500 14px system-ui, -apple-system, sans-serif';
    ctx.fillText('Rekening operasional SIMAD Banjarnegara', padX + 20, y + 58);
  }

  const orderKodeDesa = order.kodeDesa || getDesaCode(order.namaDesa, order.desaId);
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${order.namaDesa} (${orderKodeDesa})`, col2X, y + 54);
  ctx.fillStyle = '#475569';
  ctx.font = '400 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${order.namaPemesan} (${order.jabatanPemesan})`, col2X, y + 80);
  ctx.fillText(`WhatsApp: ${order.noWhatsapp}`, col2X, y + 104);

  // Transfer Confirmation & Verification Timeline Box
  y += 156;
  drawRoundedRect(ctx, padX, y, contentW, 152, 12, '#ffffff', '#e2e8f0');
  ctx.fillStyle = '#334155';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('RIWAYAT KONFIRMASI & VERIFIKASI TRANSFER', padX + 20, y + 28);

  const lines: string[] = [];
  if (order.riwayatPembayaran && order.riwayatPembayaran.length > 0) {
    order.riwayatPembayaran.slice(-4).forEach((rp) => {
      const stLabel =
        rp.status === 'terverifikasi_lunas'
          ? 'VERIFIKASI LUNAS'
          : rp.status === 'terverifikasi_sementara'
            ? 'VERIFIKASI SEMENTARA'
            : rp.status === 'ditolak'
              ? 'DITOLAK'
              : 'MENUNGGU VERIFIKASI';
      lines.push(
        `Tahap #${rp.tahapKe} (${formatRupiah(rp.nominal)}) · ${rp.pengirimBank} Ref ${rp.referensiTransfer || '-'} → ${stLabel}`
      );
    });
  } else {
    if (order.pengirimBank || order.pengirimAtasNama || order.referensiTransfer) {
      lines.push(
        `Pengirim: ${order.pengirimAtasNama || '-'} (${order.pengirimBank || 'Bank'}) · Ref: ${order.referensiTransfer || '-'}`
      );
    }
    if (order.dpDikonfirmasiIso) {
      lines.push(`Konfirmasi Transfer Awal/DP: ${formatTanggalDoc(order.dpDikonfirmasiIso)}`);
    }
    if (order.verifikasiDp) {
      lines.push(
        `Verifikasi Awal/DP (${order.verifikasiDp.status.toUpperCase()}) oleh ${order.verifikasiDp.oleh} · ${formatTanggalDoc(order.verifikasiDp.waktuIso)}`
      );
    }
    if (order.pelunasanDikonfirmasiIso) {
      lines.push(`Konfirmasi Pelunasan: ${formatTanggalDoc(order.pelunasanDikonfirmasiIso)}`);
    }
    if (order.verifikasiPelunasan) {
      lines.push(
        `Verifikasi Pelunasan (${order.verifikasiPelunasan.status.toUpperCase()}) oleh ${order.verifikasiPelunasan.oleh} · ${formatTanggalDoc(order.verifikasiPelunasan.waktuIso)}`
      );
    }
  }
  if (lines.length === 0) {
    lines.push(
      isPendingVerify
        ? 'Konfirmasi transfer sedang menunggu pengecekan mutasi oleh Admin SIMAD.'
        : 'Belum ada konfirmasi transfer yang dikirim. Gunakan Halaman Transfer untuk konfirmasi pembayaran.'
    );
  }

  ctx.fillStyle = '#1e293b';
  ctx.font = '400 13px system-ui, -apple-system, sans-serif';
  lines.slice(0, 5).forEach((ln, idx) => {
    ctx.fillText(`• ${ln}`, padX + 20, y + 56 + idx * 20);
  });

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '400 12px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Bukti pembayaran resmi Portal SIMAD Desa Online Banjarnegara. Simpan dokumen ini untuk keperluan administrasi SPJ desa.',
    padX,
    height - 34
  );

  exportCanvasAsPng(canvas, `Bukti-Pembayaran-${order.orderCode}.png`);
}
