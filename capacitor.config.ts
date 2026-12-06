import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android paketi (Capacitor). Web derlemesi (dist/) uygulamanın içine gömülür; internet gerekmez.
 *   npm run build && npx cap sync android && (cd android && ./gradlew assembleRelease)
 */
const config: CapacitorConfig = {
  appId: 'app.denge.mobil',
  appName: 'Denge',
  webDir: 'dist',
  backgroundColor: '#000000',
  loggingBehavior: 'none',
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    // Koyu arka plan: durum çubuğu ve hareket çubuğu açık renkli simgelerle
    SystemBars: {
      style: 'DARK',
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
    },
  },
};

export default config;
