import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Yalnızca Latin + Latin Genişletilmiş (Türkçe ğ, ş, ı, İ) alt kümeleri
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-ext-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-ext-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-ext-600.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-ext-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-ext-600.css';
import './index.css';
import { App } from './App';
import { initHostCapabilities } from './lib/io';
import { initNative, isNative } from './lib/native';

initHostCapabilities();
void initNative();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// PWA: üretim derlemesinde, güvenli bağlamda ve en üst pencerede service worker kaydı (çevrimdışı çalışma).
// Android uygulamasında kaydedilmez.
function registerServiceWorker() {
  try {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return;
    // Android uygulamasında dosyalar zaten cihazda; önbellek eski sürümü tutup güncellemeyi engellemesin
    if (isNative()) return;
    if (window.self !== window.top) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        /* desteklenmiyor ya da engellendi */
      });
    });
  } catch {
    /* gömülü görünümlerde erişim engellenebilir */
  }
}
registerServiceWorker();
