package com.pruthviraj.english4u;

import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Collections;
import java.util.Comparator;
import java.util.stream.Collectors;
import java.util.Set;

@CapacitorPlugin(name = "DeviceNarrator")
public class DeviceNarratorPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private TextToSpeech engine;
    private boolean ready;
    private boolean foreground = true;
    private PluginCall speaking;
    private String utteranceId;

    @Override public void load() {
        main.post(() -> engine = new TextToSpeech(getContext(), status -> main.post(() -> initialize(status))));
    }

    private void initialize(int status) {
        if (engine == null || status != TextToSpeech.SUCCESS) return;
        ready = engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {
                main.post(() -> {
                    if (id.equals(utteranceId)) notifyListeners("started", new JSObject().put("id", id));
                });
            }
            @Override public void onDone(String id) { main.post(() -> finish(id, null)); }
            @Override public void onError(String id) { main.post(() -> finish(id, "Android could not speak using this voice.")); }
            @Override public void onStop(String id, boolean interrupted) {
                main.post(() -> finish(id, "Narration stopped."));
            }
        }) == TextToSpeech.SUCCESS;
    }

    @PluginMethod
    public void getVoices(PluginCall call) {
        main.post(() -> {
            JSArray result = new JSArray();
            installedVoices().stream().sorted(Comparator.comparing(Voice::getName)).forEach(voice ->
                result.put(new JSObject().put("voiceURI", voice.getName())
                    .put("lang", voice.getLocale().toLanguageTag())));
            call.resolve(new JSObject().put("voices", result).put("ready", ready));
        });
    }

    private Set<Voice> installedVoices() {
        Set<Voice> voices = ready ? engine.getVoices() : null;
        return voices == null ? Collections.emptySet() : voices.stream()
            .filter(voice -> "en".equals(voice.getLocale().getLanguage()) && !voice.isNetworkConnectionRequired()
                && (voice.getFeatures() == null || !voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)))
            .collect(Collectors.toSet());
    }

    @PluginMethod
    public void speak(PluginCall call) {
        main.post(() -> {
            String id = call.getString("id", "");
            String key = call.getString("voiceId", "");
            String text = call.getString("text", "");
            if (!foreground || id.isEmpty() || text.trim().isEmpty()) {
                call.reject("Narration is unavailable.");
                return;
            }
            Voice voice = installedVoices().stream().filter(item -> key.equals(item.getName())).findFirst().orElse(null);
            if (voice == null) {
                call.reject("This offline Android voice is unavailable.");
                return;
            }
            stopActive();
            if (engine.setVoice(voice) != TextToSpeech.SUCCESS ||
                engine.setSpeechRate(call.getFloat("rate", 1f)) != TextToSpeech.SUCCESS) {
                call.reject("Android could not select this voice.");
                return;
            }
            speaking = call;
            utteranceId = id;
            if (engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) {
                finish(id, "Android could not start narration.");
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            String id = call.getString("id");
            if (id == null || id.equals(utteranceId)) stopActive();
            call.resolve();
        });
    }

    private void finish(String id, String error) {
        if (!id.equals(utteranceId)) return;
        PluginCall call = speaking;
        speaking = null;
        utteranceId = null;
        if (error == null) call.resolve();
        else call.reject(error);
    }

    private void stopActive() {
        if (utteranceId == null) return;
        finish(utteranceId, "Narration stopped.");
        engine.stop();
    }

    @Override protected void handleOnPause() {
        main.post(() -> {
            foreground = false;
            stopActive();
        });
    }

    @Override protected void handleOnResume() { main.post(() -> foreground = true); }

    @Override protected void handleOnDestroy() {
        main.post(() -> {
            foreground = false;
            ready = false;
            stopActive();
            if (engine != null) engine.shutdown();
            engine = null;
        });
    }
}
