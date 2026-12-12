import type { BankItem, MutasiKasItem } from '../types/simad';

export interface BankBalanceItem extends BankItem {
  masuk: number;
  keluar: number;
  saldo_akhir: number;
}

export interface SaldoBankSummary {
  bankBalances: BankBalanceItem[];
  totalSaldoAwal: number;
  totalPemasukan: number;
  totalPengeluaran: number;
  totalSaldoBank: number;
}

export function resolveValidBankId(bankList: BankItem[], preferredBankId?: number | null): number {
  if (preferredBankId != null && bankList.some((b) => b.id === preferredBankId)) {
    return preferredBankId;
  }
  const active = bankList.find((b) => b.status === 'aktif');
  return active?.id ?? bankList[0]?.id ?? preferredBankId ?? 1;
}

/**
 * Menghitung posisi Saldo Bank secara konsisten:
 * Saldo Akhir per bank = saldo_awal + pemasukan - pengeluaran
 * Total Saldo Bank (Saldo Saat Ini) = total Saldo Akhir seluruh rekening bank & kas.
 * Mutasi yang bank_id-nya tidak cocok (jika ada data lama) tetap dipetakan ke rekening fallback
 * agar pemasukan & pengeluaran selalu sinkron 100% dengan Saldo Saat Ini.
 */
export function calculateSaldoBankSummary(
  bankList: BankItem[],
  mutasiList: MutasiKasItem[]
): SaldoBankSummary {
  const fallbackBankId = resolveValidBankId(bankList);
  const validBankIds = new Set(bankList.map((b) => b.id));

  const mapByBank = new Map<number, { masuk: number; keluar: number }>();
  bankList.forEach((b) => mapByBank.set(b.id, { masuk: 0, keluar: 0 }));

  mutasiList.forEach((m) => {
    const targetId = validBankIds.has(m.bank_id) ? m.bank_id : fallbackBankId;
    const bucket = mapByBank.get(targetId);
    if (!bucket) return;
    const amount = Math.abs(Math.round(Number(m.nominal) || 0));
    if (m.jenis === 'pemasukan') {
      bucket.masuk += amount;
    } else if (m.jenis === 'pengeluaran') {
      bucket.keluar += amount;
    }
  });

  const bankBalances: BankBalanceItem[] = bankList.map((b) => {
    const bucket = mapByBank.get(b.id) ?? { masuk: 0, keluar: 0 };
    const saldoAwal = Math.round(Number(b.saldo_awal) || 0);
    return {
      ...b,
      saldo_awal: saldoAwal,
      masuk: bucket.masuk,
      keluar: bucket.keluar,
      saldo_akhir: saldoAwal + bucket.masuk - bucket.keluar,
    };
  });

  const totalSaldoAwal = bankBalances.reduce((s, b) => s + b.saldo_awal, 0);
  const totalPemasukan = bankBalances.reduce((s, b) => s + b.masuk, 0);
  const totalPengeluaran = bankBalances.reduce((s, b) => s + b.keluar, 0);
  const totalSaldoBank = bankBalances.reduce((s, b) => s + b.saldo_akhir, 0);

  return {
    bankBalances,
    totalSaldoAwal,
    totalPemasukan,
    totalPengeluaran,
    totalSaldoBank,
  };
}
