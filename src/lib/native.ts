/**
 * Android uygulaması (Capacitor) ile tarayıcı arasındaki farklar burada toplanır.
 * Tarayıcıda bu dosyadaki her şey etkisizdir.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

export function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Dokunmatik cihaz ya da uygulama: fotoğraf için ayrı "Kamera" seçeneği gösterilir */
export function prefersCameraOption(): boolean {
  if (isNative()) return true;
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

interface SaveFilePlugin {
  /** Android'in "Farklı kaydet" penceresini açar; kullanıcı klasörü ve adı seçer */
  save(options: { filename: string; mimeType: string; data: string }): Promise<{ saved: boolean }>;
}

/** Yerel eklenti: android/app/src/main/java/app/denge/mobil/SaveFilePlugin.java */
export const SaveFile = registerPlugin<SaveFilePlugin>('SaveFile');

function escapeOpenLayer(): boolean {
  if (!document.querySelector('[role="dialog"]')) return false;
  // Pencereler ve fotoğraf görüntüleyici Escape ile kapanır; geri tuşu aynı yolu kullanır
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return true;
}

/**
 * Android geri tuşu / geri hareketi: önce açık pencereyi kapatır, sonra sekme geçmişinde geri gider,
 * en sonda uygulamayı arka plana alır (kapatmaz, veriler korunur).
 */
export async function initNative(): Promise<void> {
  if (!isNative()) return;
  try {
    const { App } = await import('@capacitor/app');
    await App.addListener('backButton', ({ canGoBack }) => {
      if (escapeOpenLayer()) return;
      if (canGoBack) window.history.back();
      else void App.minimizeApp();
    });
  } catch {
    /* eklenti yoksa varsayılan davranış */
  }
}
