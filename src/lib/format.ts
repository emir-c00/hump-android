/** Türkçe sayı biçimleri: ondalık virgül, binlik nokta (ör. 112,4 kg · 2.215 kcal) */
const nf0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const MINUS = '−';

export function fmtInt(n: number): string {
  return nf0.format(Math.round(n));
}

export function fmtKcal(n: number): string {
  return nf0.format(Math.round(n));
}

export function fmtKg(n: number, digits: 1 | 2 = 1): string {
  return (digits === 2 ? nf2 : nf1).format(n);
}

function signOf(n: number, zeroSign: string): string {
  if (n > 0) return '+';
  if (n < 0) return MINUS;
  return zeroSign;
}

/** İşaretli kg: +1,1 / −0,4 / ±0,0 */
export function fmtSignedKg(n: number, digits: 1 | 2 = 1): string {
  const rounded = Number(n.toFixed(digits));
  return `${signOf(rounded, '±')}${(digits === 2 ? nf2 : nf1).format(Math.abs(rounded))}`;
}

export function fmtSignedKcal(n: number): string {
  const r = Math.round(n);
  return `${signOf(r, '±')}${nf0.format(Math.abs(r))}`;
}

/** Türkçede yüzde işareti başa gelir: %0,75 */
export function fmtPct(n: number, digits = 1): string {
  const f = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: digits });
  return `%${f.format(n)}`;
}

/**
 * Türkçe iyelik eki ("%21’i", "%20’si", "%0,76’sı"): sayının okunuşundaki son kelimeye göre seçilir.
 */
export function possessiveSuffix(numberText: string): string {
  const digits = numberText.replace(/[^0-9]/g, '');
  if (!digits || /^0+$/.test(digits)) return 'ı';
  const UNIT = ['', 'i', 'si', 'ü', 'ü', 'i', 'sı', 'si', 'i', 'u'];
  const TENS = ['', 'u', 'si', 'u', 'ı', 'si', 'ı', 'i', 'i', 'ı'];
  const last = Number(digits[digits.length - 1]);
  if (last !== 0) return UNIT[last];
  const tens = digits.length >= 2 ? Number(digits[digits.length - 2]) : 0;
  if (tens !== 0) return TENS[tens];
  if (digits.length >= 3 && digits[digits.length - 3] !== '0') return 'ü'; // yüz
  return 'i'; // bin
}

/** Yüzde + iyelik eki: fmtPctPoss(21) → "%21’i", fmtPctPoss(0.76, 2) → "%0,76’sı" */
export function fmtPctPoss(n: number, digits = 1): string {
  const text = fmtPct(n, digits);
  return `${text}’${possessiveSuffix(text)}`;
}

export function fmtSignedPct(n: number, digits = 1): string {
  const f = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const rounded = Number(n.toFixed(digits));
  return `${signOf(rounded, '±')}%${f.format(Math.abs(rounded))}`;
}

/** Kullanıcı girdisi: "112,4", "112.4" ve "2.215" (binlik) biçimlerini kabul eder */
export function parseDecimal(input: string): number | undefined {
  const s = input.trim().replace(/\s/g, '');
  if (!s) return undefined;
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) ? v : undefined;
}

/** Kalori girdisi: "2.215" veya "2,215" → 2215 (binlik ayırıcıyı tanır) */
export function parseKcal(input: string): number | undefined {
  const s = input.trim().replace(/\s/g, '');
  if (!s) return undefined;
  const thousands = /^\d{1,2}[.,]\d{3}$/.test(s);
  const v = Number(thousands ? s.replace(/[.,]/, '') : s.replace(',', '.'));
  return Number.isFinite(v) ? Math.round(v) : undefined;
}

/** Sayıyı input alanında göstermek için (ondalık virgül, binlik ayırıcı yok) */
export function toInputValue(n: number | undefined | null, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return '';
  const fixed = Number.isInteger(n) ? String(n) : n.toFixed(digits).replace(/\.?0+$/, '');
  return fixed.replace('.', ',');
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function round5(n: number): number {
  return Math.round(n / 5) * 5;
}
