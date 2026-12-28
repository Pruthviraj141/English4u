package com.pruthviraj.english4u;

import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import androidx.annotation.NonNull;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

@CapacitorPlugin(name = "InstalledSpeech")
public class InstalledSpeechPlugin extends Plugin {
    @PluginMethod
    public void languages(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            resolve(call, Collections.emptyList());
            return;
        }
        getBridge().executeOnMainThread(() -> query(call));
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private void query(PluginCall call) {
        if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())) {
            resolve(call, Collections.emptyList());
            return;
        }

        final SpeechRecognizer checker;
        try {
            checker = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
        } catch (RuntimeException ignored) {
            resolve(call, Collections.emptyList());
            return;
        }
        Handler handler = new Handler(Looper.getMainLooper());
        AtomicBoolean resolved = new AtomicBoolean();
        Consumer<List<String>> finish = languages -> {
            if (!resolved.compareAndSet(false, true)) return;
            try {
                checker.destroy();
            } catch (RuntimeException ignored) {
                // The support query can still be reported if the service has disconnected.
            }
            resolve(call, languages);
        };
        Runnable timeout = () -> finish.accept(Collections.emptyList());
        handler.postDelayed(timeout, 4000);
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("locale", "en-IN"))
            .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        try {
            checker.checkRecognitionSupport(intent, getContext().getMainExecutor(), new RecognitionSupportCallback() {
                @Override
                public void onSupportResult(@NonNull RecognitionSupport support) {
                    handler.removeCallbacks(timeout);
                    // Supported and pending languages may still require a download.
                    finish.accept(support.getInstalledOnDeviceLanguages());
                }

                @Override
                public void onError(int error) {
                    handler.removeCallbacks(timeout);
                    finish.accept(Collections.emptyList());
                }
            });
        } catch (RuntimeException ignored) {
            handler.removeCallbacks(timeout);
            finish.accept(Collections.emptyList());
        }
    }

    private void resolve(PluginCall call, List<String> languages) {
        JSArray result = new JSArray();
        for (String language : languages) result.put(language);
        call.resolve(new JSObject().put("languages", result));
    }
}
