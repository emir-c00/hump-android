package app.denge.mobil;

import android.graphics.Color;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.WebSettings;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;
import java.io.File;

public class MainActivity extends BridgeActivity {

    /** Kamera ile çekilen geçici fotoğraflar uygulamaya aktarıldıktan sonra bu süreden eski olanlar silinir */
    private static final long CAPTURE_TEMP_MAX_AGE_MS = 24L * 60 * 60 * 1000;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Yerel eklentiler köprü kurulmadan önce kaydedilir
        registerPlugin(SaveFilePlugin.class);
        super.onCreate(savedInstanceState);

        // Uygulama her zaman koyu: sistem çubuklarında açık renkli simgeler
        EdgeToEdge.enable(this, SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT));

        // Sayfa zaten koyu tasarlandı; WebView'in otomatik koyulaştırması renkleri bozmasın
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebSettings settings = getBridge().getWebView().getSettings();
            if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
                WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, false);
            }
        }

        cleanUpCaptureTempFiles();
    }

    private void cleanUpCaptureTempFiles() {
        new Thread(() -> {
            try {
                File dir = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
                File[] files = dir != null ? dir.listFiles() : null;
                if (files == null) return;
                long now = System.currentTimeMillis();
                for (File f : files) {
                    if (f.isFile() && f.getName().startsWith("JPEG_") && now - f.lastModified() > CAPTURE_TEMP_MAX_AGE_MS) {
                        //noinspection ResultOfMethodCallIgnored
                        f.delete();
                    }
                }
            } catch (Exception ignored) {
                // Temizlik başarısız olursa bir sonraki açılışta yeniden denenir
            }
        }).start();
    }
}
