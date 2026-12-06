/**
 * JSON yedek ve CSV dışa/içe aktarma.
 * CSV sütunları: tarih, tarti_kg, etiketler, kalori_kcal, protein_g, karb_g, yag_g, durum,
 * bel_cm, boyun_cm, kalca_cm (+ dışa aktarımda hesaplanan: trend_kg, tahmini_gercek_kg, tdee_kcal, hedef_kcal).
 * İçe aktarmada hesaplanan sütunlar yok sayılır; aynı tarihteki kayıtların girilen alanları güncellenir.
 */
import { isNative, SaveFile } from './native';
import type { AppState, DayLog, ISODate, NutritionStatus, WeightTag } from '../types';
import { isValidISODate, todayISO } from './date';
import type { EngineResult } from './engine';
import { WEIGHT_TAGS } from './labels';
import { normalizeLogs, normalizeState, saveDay, summarizeLogs, type MergeSummary } from './state';

export function stateToJSON(state: AppState): string {
  return JSON.stringify({ app: 'denge', exportedAt: new Date().toISOString(), ...state }, null, 2);
}

/**
 * Birleştirme dosyası: yalnızca günlük kayıtlar ({ app: 'denge', kind: 'denge-merge', logs }).
 * Ör. MacroFactor dışa aktarımından üretilen tartı, kalori, makro ve yiyecek listeleri.
 * Yedek değilse null döner.
 */
export interface MergeFile {
  source: string | null;
  logs: Record<ISODate, DayLog>;
  summary: MergeSummary;
}

export function parseMergeJSON(text: string): MergeFile | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const d = data as { kind?: unknown; logs?: unknown; source?: unknown };
  if (d.kind !== 'denge-merge') return null;
  const logs = normalizeLogs(d.logs);
  if (!Object.keys(logs).length) throw new Error('Dosyada aktarılacak günlük kayıt yok.');
  return { source: typeof d.source === 'string' ? d.source.slice(0, 60) : null, logs, summary: summarizeLogs(logs) };
}

export function mergeFileToJSON(logs: Record<ISODate, DayLog>, source: string): string {
  return JSON.stringify({ app: 'denge', kind: 'denge-merge', version: 1, source, exportedAt: new Date().toISOString(), logs }, null, 2);
}

export function parseBackupJSON(text: string): AppState {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Dosya okunamadı: geçerli bir JSON değil.');
  }
  return normalizeState(data);
}

const STATUS_OUT: Record<NutritionStatus, string> = { logged: 'girildi', estimated: 'tahmini', skipped: 'eksik' };

function csvCell(value: string | number | null | undefined): string {
  if (value == null) return '';
  const s = String(value);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function stateToCSV(
  state: AppState,
  result: EngineResult | null,
  targetFor: (date: ISODate) => number | null = () => null,
): string {
  const header = [
    'tarih', 'tarti_kg', 'etiketler', 'kalori_kcal', 'protein_g', 'karb_g', 'yag_g', 'durum',
    'bel_cm', 'boyun_cm', 'kalca_cm', 'yag_orani_pct', 'trend_kg', 'tahmini_gercek_kg', 'tdee_kcal', 'hedef_kcal',
    'yag_orani_hesap_pct', 'foto_sayisi',
  ];
  const dates = new Set<ISODate>(Object.keys(state.logs));
  result?.days.forEach((d) => dates.add(d.date));
  const rows = [...dates].sort().map((date) => {
    const log = state.logs[date];
    const day = result?.byDate.get(date);
    const target = targetFor(date);
    const tags = (log?.tags ?? []).map((t) => WEIGHT_TAGS.find((x) => x.id === t)?.label ?? t).join('|');
    return [
      date,
      log?.weightKg,
      tags,
      log?.nutrition?.calories,
      log?.nutrition?.protein,
      log?.nutrition?.carbs,
      log?.nutrition?.fat,
      log?.nutrition ? STATUS_OUT[log.nutrition.status] : '',
      log?.measurements?.waistCm,
      log?.measurements?.neckCm,
      log?.measurements?.hipCm,
      log?.measurements?.bodyFatPct,
      day?.trend != null ? day.trend.toFixed(2) : '',
      day?.implied != null ? day.implied.toFixed(2) : '',
      day ? Math.round(day.tdee) : '',
      target,
      day?.bodyFat != null ? day.bodyFat.toFixed(1) : '',
      log?.photos?.length || '',
    ].map(csvCell).join(',');
  });
  return [header.join(','), ...rows].join('\n');
}

/** Basit CSV ayrıştırıcı (tırnaklı alanlar, virgül ya da noktalı virgül ayırıcı) */
function parseCSV(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const ALIASES: Record<string, string[]> = {
  date: ['tarih', 'date', 'gun'],
  weight: ['tarti_kg', 'tarti', 'weight', 'weight_kg', 'kilo', 'kilo_kg'],
  tags: ['etiketler', 'etiket', 'tags'],
  calories: ['kalori_kcal', 'kalori', 'calories', 'kcal'],
  protein: ['protein_g', 'protein'],
  carbs: ['karb_g', 'karbonhidrat_g', 'karb', 'carbs', 'carbs_g'],
  fat: ['yag_g', 'yag', 'fat', 'fat_g'],
  status: ['durum', 'status'],
  waist: ['bel_cm', 'bel', 'waist', 'waist_cm'],
  neck: ['boyun_cm', 'boyun', 'neck', 'neck_cm'],
  hip: ['kalca_cm', 'kalca', 'hip', 'hip_cm'],
  bodyFat: ['yag_orani_pct', 'yag_orani', 'bodyfat', 'body_fat', 'body_fat_pct'],
};

const normalizeHeader = (h: string) =>
  h
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/\s+/g, '_');

const toNum = (s: string | undefined): number | undefined => {
  if (s == null) return undefined;
  const t = s.trim().replace(',', '.');
  if (!t) return undefined;
  const v = Number(t);
  return Number.isFinite(v) ? v : undefined;
};

function parseStatus(s: string | undefined, hasCalories: boolean): NutritionStatus | undefined {
  const v = normalizeHeader(s ?? '');
  if (['eksik', 'skipped', 'eksik_sayildi', 'atla'].includes(v)) return 'skipped';
  if (['tahmini', 'estimated', 'estimate'].includes(v)) return 'estimated';
  if (['girildi', 'logged', 'kayitli'].includes(v)) return hasCalories ? 'logged' : undefined;
  return hasCalories ? 'logged' : undefined;
}

function parseTags(s: string | undefined): WeightTag[] {
  if (!s) return [];
  return s
    .split('|')
    .map((x) => x.trim())
    .map((x) => WEIGHT_TAGS.find((t) => t.id === x || t.label.toLocaleLowerCase('tr-TR') === x.toLocaleLowerCase('tr-TR'))?.id)
    .filter((x): x is WeightTag => !!x);
}

export interface CsvImportResult {
  state: AppState;
  imported: number;
  skipped: number;
}

export function importCSV(state: AppState, text: string): CsvImportResult {
  const rows = parseCSV(text.replace(/^\uFEFF/, ''));
  if (rows.length < 2) throw new Error('CSV dosyasında veri satırı bulunamadı.');
  const header = rows[0].map(normalizeHeader);
  const col = (key: keyof typeof ALIASES) => header.findIndex((h) => ALIASES[key].includes(h));
  const idx = Object.fromEntries(Object.keys(ALIASES).map((k) => [k, col(k as keyof typeof ALIASES)])) as Record<
    keyof typeof ALIASES,
    number
  >;
  if (idx.date < 0) throw new Error('CSV başlığında "tarih" sütunu yok.');
  let next = state;
  let imported = 0;
  let skipped = 0;
  for (const r of rows.slice(1)) {
    const get = (k: keyof typeof ALIASES) => (idx[k] >= 0 ? r[idx[k]] : undefined);
    const date = (get('date') ?? '').trim();
    if (!isValidISODate(date) || date > todayISO()) {
      skipped++;
      continue;
    }
    const weight = toNum(get('weight'));
    const calories = toNum(get('calories'));
    const status = parseStatus(get('status'), calories != null);
    const patch: Parameters<typeof saveDay>[2] = {};
    if (weight != null && weight > 20 && weight < 400) {
      patch.weightKg = weight;
      patch.tags = parseTags(get('tags'));
    }
    if (status) {
      patch.nutrition =
        status === 'skipped'
          ? { status }
          : { status, calories, protein: toNum(get('protein')), carbs: toNum(get('carbs')), fat: toNum(get('fat')) };
    }
    const waist = toNum(get('waist'));
    const neck = toNum(get('neck'));
    const hip = toNum(get('hip'));
    const bfRaw = toNum(get('bodyFat'));
    const bodyFatPct = bfRaw != null && bfRaw >= 2 && bfRaw <= 70 ? bfRaw : undefined;
    if (waist != null || neck != null || hip != null || bodyFatPct != null)
      patch.measurements = { waistCm: waist, neckCm: neck, hipCm: hip, bodyFatPct };
    if (Object.keys(patch).length === 0) {
      skipped++;
      continue;
    }
    next = saveDay(next, date, patch);
    imported++;
  }
  return { state: next, imported, skipped };
}

// ── Dosya kaydetme ───────────────────────────────────────────────────
// Bağımsız PWA'da klasik Blob indirmesi kullanılır. Claude yapıtı (artifact) içinde çalışırken sayfa
// doğrudan indirme başlatamaz; o ortamın sağladığı "downloads" yeteneği varsa onunla kaydedilir.

interface HostDownloads {
  save: (request: { filename: string; data: string }) => Promise<{ status: string }>;
}
interface ClaudeHost {
  use?: (name: string) => Promise<unknown>;
}

let hostDownloads: Promise<HostDownloads | null> | null = null;

function host(): ClaudeHost | null {
  try {
    const h = (window as unknown as { claude?: ClaudeHost }).claude;
    return h && typeof h.use === 'function' ? h : null;
  } catch {
    return null;
  }
}

/** Uygulama açılışında çağrılır; gömülü ortam yoksa hiçbir şey yapmaz */
export function initHostCapabilities(): void {
  const h = host();
  if (!h || hostDownloads) return;
  hostDownloads = (h.use as (name: string) => Promise<unknown>)('downloads')
    .then((ns) => (ns && typeof (ns as HostDownloads).save === 'function' ? (ns as HostDownloads) : null))
    .catch(() => null);
}

export type SaveOutcome = 'saved' | 'declined' | 'failed';

export async function saveTextFile(filename: string, text: string, mime: string): Promise<SaveOutcome> {
  if (isNative()) {
    try {
      const res = await SaveFile.save({ filename, mimeType: mime, data: text });
      return res.saved ? 'saved' : 'declined';
    } catch {
      return 'failed';
    }
  }
  if (host()) {
    initHostCapabilities();
    const ns = hostDownloads ? await hostDownloads : null;
    if (ns) {
      try {
        await ns.save({ filename, data: text });
        return 'saved';
      } catch (err) {
        return (err as { code?: string })?.code === 'declined' ? 'declined' : 'failed';
      }
    }
  }
  return downloadText(filename, text, mime) ? 'saved' : 'failed';
}

/** Panoya kopyalama (yalnızca tıklama içinde çağrılır) */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Dosya indirme (Blob + geçici bağlantı) */
export function downloadText(filename: string, text: string, mime: string): boolean {
  try {
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  } catch {
    return false;
  }
}

