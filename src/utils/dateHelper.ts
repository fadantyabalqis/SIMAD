const ID_MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

/**
 * Format Date menjadi YYYY-MM-DD mengikuti zona waktu lokal perangkat (menghindari pergeseran tanggal UTC).
 */
export function formatLocalDateIso(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayIso(): string {
  return formatLocalDateIso(new Date());
}

export function formatLocalDateTime(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${formatLocalDateIso(date)} ${hh}:${mm}`;
}

export function getOffsetDateIso(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return formatLocalDateIso(d);
}

export function getCurrentYear(): number {
  return new Date().getFullYear();
}

export function getCurrentYearMonthIso(): string {
  return getTodayIso().slice(0, 7);
}

export function getCurrentMonthYearLabelId(date: Date = new Date()): string {
  return `${ID_MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}
