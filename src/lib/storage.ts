/**
 * Kalıcı saklama: localStorage (tek anahtar, sürümlü JSON).
 * Günlük kayıtlar küçük olduğu için (yılda ~40 KB) localStorage yeterli; tarayıcı depolamayı
 * engellerse (gizli sekme, bazı gömülü görünümler) veriler oturum boyunca bellekte tutulur.
 */
import type { AppState } from '../types';
import { normalizeState } from './state';

const KEY = 'denge.state.v1';
let memoryCopy: string | null = null;
let available = true;

export function isStorageAvailable(): boolean {
  return available;
}

export function loadState(): AppState | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    available = false;
    raw = memoryCopy;
  }
  if (!raw) return null;
  try {
    return normalizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveState(state: AppState): void {
  const raw = JSON.stringify(state);
  memoryCopy = raw;
  try {
    window.localStorage.setItem(KEY, raw);
    available = true;
  } catch {
    available = false;
  }
}

export function clearStoredState(): void {
  memoryCopy = null;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* depolama yok */
  }
}

/** Ana ekrana eklenmiş PWA'da tarayıcının verileri silmemesi için kalıcı depolama izni ister */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage && 'persist' in navigator.storage) {
      const persisted = await navigator.storage.persisted();
      if (!persisted) await navigator.storage.persist();
    }
  } catch {
    /* desteklenmiyor */
  }
}
