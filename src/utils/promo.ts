import type { PortalCartItem } from '../types/portalOrder';
import type { LayananItem, ProdukItem, PromoBannerItem } from '../types/simad';

export interface EvaluatedPromoCart {
  subtotal: number;
  diskonNominal: number;
  diskonPersen: number;
  promoJudul?: string;
  totalAkhir: number;
}

/**
 * Evaluasi promo aktif terbaik berdasarkan target_layanan dan isi keranjang.
 */
export function evaluateBestPromoForCart(
  cart: PortalCartItem[],
  promoList: PromoBannerItem[],
  produkList: ProdukItem[],
  layananList: LayananItem[]
): EvaluatedPromoCart {
  const subtotal = cart.reduce((sum, item) => sum + item.harga * item.qty, 0);
  if (subtotal <= 0 || cart.length === 0) {
    return { subtotal: 0, diskonNominal: 0, diskonPersen: 0, totalAkhir: 0 };
  }

  const activePromos = promoList.filter((p) => p.status === 'aktif' && p.diskon_persen > 0);
  if (activePromos.length === 0) {
    return { subtotal, diskonNominal: 0, diskonPersen: 0, totalAkhir: subtotal };
  }

  let bestDiscount = 0;
  let bestPercent = 0;
  let bestPromoTitle: string | undefined;

  for (const promo of activePromos) {
    const target = promo.target_layanan.trim().toLowerCase();
    if (!target) continue;
    let eligibleSubtotal = 0;

    for (const item of cart) {
      if (target === 'semua' || target === 'semua item' || target === 'all') {
        eligibleSubtotal += item.harga * item.qty;
        continue;
      }

      if (item.sourceType === 'layanan') {
        const svc = layananList.find((l) => l.id === item.sourceId);
        const hay = `${item.nama} ${item.kode} ${svc?.kategori ?? ''} layanan`.toLowerCase();
        if (hay.includes(target) || target.includes('layanan') || target.includes('sid') || target.includes('website')) {
          eligibleSubtotal += item.harga * item.qty;
        }
      } else {
        const prod = produkList.find((p) => p.id === item.sourceId);
        const jenisLabel = prod?.jenis === 'barang_it' ? 'perangkat it barang_it' : prod?.jenis === 'atk' ? 'atk perlengkapan' : 'layanan';
        const hay = `${item.nama} ${item.kode} ${jenisLabel}`.toLowerCase();
        if (
          hay.includes(target) ||
          (target.includes('perangkat') && prod?.jenis === 'barang_it') ||
          (target.includes('it') && prod?.jenis === 'barang_it') ||
          (target.includes('atk') && prod?.jenis === 'atk')
        ) {
          eligibleSubtotal += item.harga * item.qty;
        }
      }
    }

    const promoDiscount = Math.round((eligibleSubtotal * promo.diskon_persen) / 100);
    if (promoDiscount > bestDiscount) {
      bestDiscount = promoDiscount;
      bestPercent = promo.diskon_persen;
      bestPromoTitle = promo.judul;
    }
  }

  return {
    subtotal,
    diskonNominal: Math.min(subtotal, bestDiscount),
    diskonPersen: bestPercent,
    promoJudul: bestDiscount > 0 ? bestPromoTitle : undefined,
    totalAkhir: Math.max(0, subtotal - bestDiscount),
  };
}
