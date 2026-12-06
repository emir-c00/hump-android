/**
 * Küçük, bağımlılıksız global durum deposu (useSyncExternalStore).
 * Her değişiklik localStorage'a yazılır.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { AppState } from '../types';
import { todayISO } from '../lib/date';
import { deriveView, type DerivedView } from '../lib/derive';
import { loadState, saveState } from '../lib/storage';
import { createInitialState } from '../lib/state';

let state: AppState = loadState() ?? createInitialState();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function getState(): AppState {
  return state;
}

export function setState(update: (s: AppState) => AppState): void {
  const next = update(state);
  if (next === state) return;
  state = next;
  saveState(state);
  emit();
}

export function replaceState(next: AppState): void {
  state = next;
  saveState(state);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState, getState);
}

/** Bugünün tarihi; gece yarısı ve uygulamaya geri dönüldüğünde güncellenir */
export function useToday(): string {
  const [today, setToday] = useState(todayISO());
  useEffect(() => {
    const check = () => setToday((prev) => {
      const now = todayISO();
      return now === prev ? prev : now;
    });
    const timer = window.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);
  return today;
}

let viewCache: { state: AppState; today: string; view: DerivedView | null } | null = null;

/** Aynı durum + gün için motor yalnızca bir kez çalışır (birden çok bileşen okusa da) */
function cachedView(s: AppState, today: string): DerivedView | null {
  if (viewCache && viewCache.state === s && viewCache.today === today) return viewCache.view;
  const view = deriveView(s, today);
  viewCache = { state: s, today, view };
  return view;
}

export function useView(): { state: AppState; view: DerivedView | null; today: string } {
  const s = useAppState();
  const today = useToday();
  const view = useMemo(() => cachedView(s, today), [s, today]);
  return { state: s, view, today };
}

// ── Bildirim (toast) ─────────────────────────────────────────────────

export interface Toast {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

let toast: Toast | null = null;
const toastListeners = new Set<() => void>();
let toastTimer: number | undefined;

export function showToast(message: string, tone: Toast['tone'] = 'info'): void {
  toast = { id: Date.now(), message, tone };
  toastListeners.forEach((l) => l());
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast = null;
    toastListeners.forEach((l) => l());
  }, 2800);
}

export function useToast(): Toast | null {
  return useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toast,
    () => toast,
  );
}

// ── Açık pencere (sheet) ─────────────────────────────────────────────

export type SheetName = 'entry' | 'settings' | 'checkin';

export interface SheetState {
  name: SheetName | null;
  /** Kayıt penceresi için tarih */
  date?: string;
  /** Kayıt penceresi açılınca gösterilecek bölüm */
  focus?: 'nutrition';
}

let sheet: SheetState = { name: null };
const sheetListeners = new Set<() => void>();

export function openSheet(name: SheetName, date?: string, focus?: SheetState['focus']): void {
  sheet = { name, date, focus };
  sheetListeners.forEach((l) => l());
}

export function closeSheet(): void {
  sheet = { name: null };
  sheetListeners.forEach((l) => l());
}

export function useSheet(): SheetState {
  return useSyncExternalStore(
    (l) => {
      sheetListeners.add(l);
      return () => sheetListeners.delete(l);
    },
    () => sheet,
    () => sheet,
  );
}

// ── Fotoğraf görüntüleyici ───────────────────────────────────────────

let viewerPhoto: string | null = null;
const viewerListeners = new Set<() => void>();

export function openPhoto(id: string): void {
  viewerPhoto = id;
  viewerListeners.forEach((l) => l());
}

export function closePhoto(): void {
  viewerPhoto = null;
  viewerListeners.forEach((l) => l());
}

export function usePhotoViewer(): string | null {
  return useSyncExternalStore(
    (l) => {
      viewerListeners.add(l);
      return () => viewerListeners.delete(l);
    },
    () => viewerPhoto,
    () => viewerPhoto,
  );
}
