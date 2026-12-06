/**
 * İlerleme fotoğrafları: görüntüler cihazda IndexedDB'de durur (localStorage birkaç MB ile sınırlı).
 * Yüklenen görüntü küçültülüp JPEG'e çevrilir (uzun kenar 1440 px) ve ayrıca liste için küçük
 * bir önizleme (320 px) üretilir. IndexedDB yoksa oturum belleği kullanılır.
 * "sample-" ile başlayan kimlikler örnek veridir; depoya yazılmaz, yer tutucu görsel çizilir.
 */
import { useEffect, useState } from 'react';
import type { PhotoPose } from '../types';

export type PhotoKind = 'full' | 'thumb';

interface PhotoRecord {
  id: string;
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
  createdAt: number;
}

const DB_NAME = 'denge-photos';
const STORE = 'photos';
const memory = new Map<string, PhotoRecord>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let persistent = true;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        persistent = false;
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        persistent = false;
        resolve(null);
      };
      req.onblocked = () => {
        persistent = false;
        resolve(null);
      };
    } catch {
      persistent = false;
      resolve(null);
    }
  });
  return dbPromise;
}

function request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        if (!db) return resolve(undefined);
        try {
          const tx = db.transaction(STORE, mode);
          const req = run(tx.objectStore(STORE));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error ?? new Error('Fotoğraf deposu hatası'));
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Fotoğraf deposu hatası'));
        }
      }),
  );
}

/** Fotoğraflar kalıcı depoda mı (IndexedDB), yoksa yalnızca bu oturumda mı */
export async function photoStorageIsPersistent(): Promise<boolean> {
  await openDb();
  return persistent;
}

async function putRecord(rec: PhotoRecord): Promise<void> {
  const db = await openDb();
  if (!db) {
    memory.set(rec.id, rec);
    return;
  }
  try {
    await request('readwrite', (s) => s.put(rec));
  } catch {
    memory.set(rec.id, rec);
  }
}

async function getRecord(id: string): Promise<PhotoRecord | null> {
  const mem = memory.get(id);
  if (mem) return mem;
  try {
    return ((await request<PhotoRecord>('readonly', (s) => s.get(id) as IDBRequest<PhotoRecord>)) as PhotoRecord | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function deletePhotos(ids: Iterable<string>): Promise<void> {
  for (const id of ids) {
    memory.delete(id);
    revokeUrls(id);
    if (id.startsWith('sample-')) continue;
    try {
      await request('readwrite', (s) => s.delete(id));
    } catch {
      /* zaten yok */
    }
  }
}

export async function listStoredPhotoIds(): Promise<string[]> {
  const ids = new Set<string>(memory.keys());
  try {
    const keys = await request<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
    for (const k of keys ?? []) ids.add(String(k));
  } catch {
    /* depo yok */
  }
  return [...ids];
}

/** Durumda artık kullanılmayan fotoğrafları siler (yedek geri yükleme, örnek veri, sıfırlama sonrası) */
export async function prunePhotos(keep: Set<string>): Promise<number> {
  const stored = await listStoredPhotoIds();
  const remove = stored.filter((id) => !keep.has(id));
  await deletePhotos(remove);
  return remove.length;
}

// ── Görüntü işleme ───────────────────────────────────────────────────

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* aşağıdaki yola düş */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('Bu görüntü açılamadı. JPEG ya da PNG bir fotoğraf seç.');
  }
}

function toJpeg(source: CanvasImageSource, w: number, h: number, maxSide: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale));
  const height = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Görüntü işlenemedi.'));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve({ blob, width, height }) : reject(new Error('Görüntü kaydedilemedi.'))), 'image/jpeg', quality),
  );
}

export interface StoredPhoto {
  id: string;
  width: number;
  height: number;
  bytes: number;
}

/** Dosyayı küçültür, önizlemesini üretir ve depoya yazar */
export async function storePhotoFile(file: Blob, id: string): Promise<StoredPhoto> {
  const img = await decode(file);
  try {
    const full = await toJpeg(img.source, img.width, img.height, 1440, 0.82);
    const thumb = await toJpeg(img.source, img.width, img.height, 320, 0.72);
    await putRecord({ id, full: full.blob, thumb: thumb.blob, width: full.width, height: full.height, createdAt: Date.now() });
    return { id, width: full.width, height: full.height, bytes: full.blob.size + thumb.blob.size };
  } finally {
    img.close();
  }
}

export function newPhotoId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `ph-${Date.now().toString(36)}-${rand}`;
}

// ── Görüntü adresleri ────────────────────────────────────────────────

const urlCache = new Map<string, string>();

function revokeUrls(id: string) {
  for (const kind of ['full', 'thumb'] as PhotoKind[]) {
    const key = `${id}:${kind}`;
    const url = urlCache.get(key);
    if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
    urlCache.delete(key);
  }
}

const POSE_TEXT: Record<PhotoPose, string> = { front: 'Ön', side: 'Yan', back: 'Arka', other: 'Diğer' };

/** Örnek veri için yer tutucu görsel: soyut bir figür, poz ve tarih */
function sampleSvg(id: string): string {
  // Biçim: sample-YYYY-MM-DD-poz-gün (gün: örnek verinin kaçıncı günü, 0–29)
  const m = /^sample-(\d{4}-\d{2}-\d{2})-(front|side|back|other)-(\d+)$/.exec(id);
  const date = m?.[1] ?? '';
  const pose = (m?.[2] ?? 'other') as PhotoPose;
  const dayIndex = Number(m?.[3] ?? 0);
  const [y, mo, d] = date.split('-').map(Number);
  const dateText = date ? new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, mo - 1, d))) : '';
  // Gün ilerledikçe figür biraz incelir (örnek ilerleme)
  const t = Math.max(0, Math.min(1, dayIndex / 28));
  const body = 118 - 10 * t;
  const side = pose === 'side';
  const bw = side ? body * 0.62 : body;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2a31"/><stop offset="1" stop-color="#17171b"/></linearGradient></defs>
<rect width="600" height="800" fill="url(#g)"/>
<g fill="#4a4a55">
<circle cx="300" cy="190" r="54"/>
<rect x="${300 - bw}" y="262" width="${bw * 2}" height="300" rx="${Math.min(70, bw)}"/>
<rect x="${300 - bw * 0.62}" y="520" width="${bw * 0.52}" height="210" rx="34"/>
<rect x="${300 + bw * 0.1}" y="520" width="${bw * 0.52}" height="210" rx="34"/>
${pose === 'back' ? '<rect x="292" y="280" width="16" height="240" rx="8" fill="#3c3c46"/>' : ''}
</g>
<text x="300" y="70" fill="#a1a1aa" font-family="system-ui, sans-serif" font-size="30" text-anchor="middle">Örnek fotoğraf</text>
<text x="300" y="776" fill="#f4f4f6" font-family="system-ui, sans-serif" font-size="34" font-weight="600" text-anchor="middle">${POSE_TEXT[pose]}, ${dateText}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function isSamplePhoto(id: string): boolean {
  return id.startsWith('sample-');
}

export async function photoUrl(id: string, kind: PhotoKind): Promise<string | null> {
  const key = `${id}:${kind}`;
  const cached = urlCache.get(key);
  if (cached) return cached;
  let url: string | null = null;
  if (isSamplePhoto(id)) url = sampleSvg(id);
  else {
    const rec = await getRecord(id);
    if (rec) url = URL.createObjectURL(kind === 'full' ? rec.full : rec.thumb);
  }
  if (url) urlCache.set(key, url);
  return url;
}

/** Görüntü adresi; yüklenirken null, bulunamazsa 'missing' */
export function usePhotoUrl(id: string, kind: PhotoKind): string | null | 'missing' {
  const [url, setUrl] = useState<string | null | 'missing'>(() => urlCache.get(`${id}:${kind}`) ?? null);
  useEffect(() => {
    let alive = true;
    const cached = urlCache.get(`${id}:${kind}`);
    if (cached) {
      setUrl(cached);
      return;
    }
    setUrl(null);
    void photoUrl(id, kind).then((u) => {
      if (alive) setUrl(u ?? 'missing');
    });
    return () => {
      alive = false;
    };
  }, [id, kind]);
  return url;
}

// ── Yedek ────────────────────────────────────────────────────────────

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error('Okunamadı'));
    r.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!m || !m[2]) return null;
  try {
    const bin = atob(m[3]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] || 'image/jpeg' });
  } catch {
    return null;
  }
}

/** JSON yedeğine eklenecek fotoğraflar: kimlik → JPEG data URL (büyük görüntü) */
export async function exportPhotoData(ids: Iterable<string>): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const id of ids) {
    if (isSamplePhoto(id)) continue;
    const rec = await getRecord(id);
    if (rec) out[id] = await blobToDataUrl(rec.full);
  }
  return out;
}

export function parsePhotoData(text: string): Record<string, string> | null {
  try {
    const data = JSON.parse(text) as { photoData?: unknown };
    if (!data.photoData || typeof data.photoData !== 'object') return null;
    const out: Record<string, string> = {};
    for (const [id, v] of Object.entries(data.photoData as Record<string, unknown>)) {
      if (typeof v === 'string' && v.startsWith('data:image/') && id.length < 80) out[id] = v;
    }
    return out;
  } catch {
    return null;
  }
}

/** Yedekteki fotoğrafları depoya yazar; önizlemeler yeniden üretilir */
export async function importPhotoData(map: Record<string, string>): Promise<number> {
  let n = 0;
  for (const [id, dataUrl] of Object.entries(map)) {
    const blob = dataUrlToBlob(dataUrl);
    if (!blob) continue;
    try {
      revokeUrls(id);
      await storePhotoFile(blob, id);
      n++;
    } catch {
      /* bozuk görüntü atlanır */
    }
  }
  return n;
}
