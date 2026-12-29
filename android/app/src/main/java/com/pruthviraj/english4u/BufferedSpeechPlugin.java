package com.pruthviraj.english4u;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.Process;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;

@CapacitorPlugin(name = "BufferedSpeech")
public class BufferedSpeechPlugin extends Plugin {
    private static final int SAMPLE_RATE = 16000;
    private static final int FRAME_BYTES = 160;
    private static final int MAX_PENDING_BYTES = SAMPLE_RATE * 2 * 4;
    private static final int RECORDING_CHANNELS = AudioFormat.CHANNEL_IN_MONO;
    private static final int ENCODING = AudioFormat.ENCODING_PCM_16BIT;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile AudioRecord microphone;
    private volatile Turn turn;
    private SpeechRecognizer recognizer;
    private Probe probe;
    private String verifiedLanguage;
    private String rejectedLanguage;
    private boolean foreground = true;
    private int nextId;

    @PluginMethod
    public void open(PluginCall call) {
        main.post(() -> {
            if (!foreground || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                getContext().checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                opened(call, false);
                return;
            }
            openBuffered(call, call.getString("language", "en-IN"));
        });
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private void openBuffered(PluginCall call, String language) {
        if (language.equals(verifiedLanguage)) {
            opened(call, warmMicrophone());
            return;
        }
        if (language.equals(rejectedLanguage) || probe != null) {
            opened(call, false);
            return;
        }
        closeResources();
        Probe candidate = new Probe(call, language);
        probe = candidate;
        try {
            candidate.pipe = new InputPipe();
            byte[] silence = new byte[FRAME_BYTES];
            // The pipe is full before the recognizer sees it. Writable space proves it read our audio.
            for (int bytes = 0; bytes < MAX_PENDING_BYTES; bytes += FRAME_BYTES) {
                if (!candidate.pipe.write(silence)) break;
                if (bytes + FRAME_BYTES >= MAX_PENDING_BYTES) throw new IOException("Audio pipe did not fill");
            }
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new Listener() {
                @Override public void onError(int error) { finishProbe(candidate, false); }
                @Override public void onResults(Bundle results) { finishProbe(candidate, false); }
            });
            recognizer.startListening(inputIntent(language, candidate.pipe));
            candidate.deadline = SystemClock.uptimeMillis() + 1200;
            checkProbe(candidate, silence);
        } catch (IOException | ErrnoException | RuntimeException error) {
            finishProbe(candidate, false);
        }
    }

    private void checkProbe(Probe candidate, byte[] silence) {
        if (probe != candidate) return;
        try {
            if (candidate.pipe.write(silence)) {
                finishProbe(candidate, true);
                return;
            }
        } catch (ErrnoException | IOException error) {
            finishProbe(candidate, false);
            return;
        }
        if (SystemClock.uptimeMillis() >= candidate.deadline) finishProbe(candidate, false);
        else main.postDelayed(() -> checkProbe(candidate, silence), 20);
    }

    private void finishProbe(Probe candidate, boolean supported) {
        if (probe != candidate) return;
        probe = null;
        if (candidate.pipe != null) candidate.pipe.close();
        destroyRecognizer();
        if (supported) verifiedLanguage = candidate.language;
        else rejectedLanguage = candidate.language;
        opened(candidate.call, supported && foreground && warmMicrophone());
    }

    private static void opened(PluginCall call, boolean available) {
        call.resolve(new JSObject().put("available", available));
    }

    private boolean warmMicrophone() {
        if (microphone != null) return true;
        int minimum = AudioRecord.getMinBufferSize(SAMPLE_RATE, RECORDING_CHANNELS, ENCODING);
        if (minimum <= 0) return false;
        AudioRecord input = null;
        try {
            input = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, SAMPLE_RATE,
                RECORDING_CHANNELS, ENCODING, Math.max(minimum, FRAME_BYTES * 4));
            input.startRecording();
            if (input.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                input.release();
                return false;
            }
            microphone = input;
            AudioRecord opened = input;
            new Thread(() -> pump(opened), "English4u microphone").start();
            return true;
        } catch (RuntimeException error) {
            microphone = null;
            if (input != null) input.release();
            return false;
        }
    }

    private void pump(AudioRecord input) {
        try { Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO); } catch (RuntimeException ignored) {}
        byte[] frame = new byte[FRAME_BYTES];
        try {
            while (microphone == input) {
                // Only frames whose read began during this turn can reach the recognizer.
                Turn current = turn;
                int count = input.read(frame, 0, frame.length, AudioRecord.READ_BLOCKING);
                if (microphone != input) return;
                if (count < 0) break;
                if (current == null || turn != current || count == 0) continue;
                current.feed(frame, count);
                if (!current.finishing) updateLevel(current, frame, count);
            }
        } catch (ErrnoException | IOException | RuntimeException ignored) {
            // The capture failure is handled on the main thread below.
        } finally {
            input.release();
            main.post(() -> {
                if (microphone != input) return;
                microphone = null;
                if (turn != null) end(turn, "error", "BUFFERED_AUDIO");
                destroyRecognizer();
            });
        }
    }

    private void updateLevel(Turn current, byte[] frame, int count) {
        for (int offset = 0; offset + 1 < count; offset += 2) {
            short sample = (short) ((frame[offset] & 0xff) | (frame[offset + 1] << 8));
            current.energy += (double) sample * sample;
            current.samples++;
        }
        if (current.samples < SAMPLE_RATE / 18) return;
        double rms = Math.sqrt(current.energy / current.samples) / 32768;
        double decibels = 20 * Math.log10(Math.max(rms, 0.0001));
        double level = Math.max(0, Math.min(1, (decibels + 60) / 42));
        current.energy = 0;
        current.samples = 0;
        main.post(() -> {
            if (turn == current && !current.finishing) {
                notifyListeners("audioLevel", new JSObject().put("level", level).put("sessionId", current.id));
            }
        });
    }

    @PluginMethod
    public void start(PluginCall call) {
        main.post(() -> {
            String language = call.getString("language", "en-IN");
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || !foreground ||
                microphone == null || turn != null || !language.equals(verifiedLanguage)) {
                call.reject("Buffered microphone is unavailable.", "BUFFERED_AUDIO");
                return;
            }
            startTurn(call, language);
        });
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private void startTurn(PluginCall call, String language) {
        Turn current = null;
        try {
            current = new Turn(++nextId, new InputPipe());
            turn = current;
            state(current, "startingListening", null, null);
            if (recognizer == null) recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new TurnListener(current));
            recognizer.startListening(inputIntent(language, current.pipe));
            state(current, "started", null, null);
            state(current, "ready", null, null);
            call.resolve();
        } catch (IOException | ErrnoException | RuntimeException error) {
            if (current != null) end(current, "error", "BUFFERED_AUDIO");
            destroyRecognizer();
            call.reject("Could not start buffered speech recognition.", "BUFFERED_AUDIO");
        }
    }

    @RequiresApi(Build.VERSION_CODES.TIRAMISU)
    private static Intent inputIntent(String language, InputPipe pipe) {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe.input)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, ENCODING)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, SAMPLE_RATE)
            .putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            if (turn != null) turn.finishing = true;
            call.resolve();
        });
    }

    @PluginMethod
    public void forceStop(PluginCall call) {
        main.post(() -> {
            if (turn != null) end(turn, "forceStop", null);
            destroyRecognizer();
            call.resolve();
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        main.post(() -> {
            closeResources();
            call.resolve();
        });
    }

    @Override protected void handleOnPause() { main.post(() -> { foreground = false; closeResources(); }); }
    @Override protected void handleOnResume() { main.post(() -> foreground = true); }
    @Override protected void handleOnDestroy() { main.post(this::closeResources); }

    private void closeResources() {
        if (probe != null) {
            Probe active = probe;
            probe = null;
            if (active.pipe != null) active.pipe.close();
            opened(active.call, false);
        }
        if (turn != null) end(turn, "forceStop", null);
        destroyRecognizer();
        AudioRecord active = microphone;
        microphone = null;
        if (active != null) {
            try { active.stop(); } catch (RuntimeException ignored) {}
            // The pump releases the object after its outstanding read returns.
        }
    }

    private void destroyRecognizer() {
        SpeechRecognizer active = recognizer;
        recognizer = null;
        if (active != null) {
            try { active.destroy(); } catch (RuntimeException ignored) {}
        }
    }

    private void state(Turn current, String state, String reason, String code) {
        JSObject event = new JSObject().put("sessionId", current.id).put("state", state);
        if (reason != null) event.put("reason", reason);
        if (code != null) event.put("errorCode", code);
        notifyListeners("listeningState", event);
    }

    private void end(Turn current, String reason, String code) {
        if (turn != current) return;
        turn = null;
        current.pipe.close();
        state(current, "stopped", reason, code);
    }

    private static class Probe {
        final PluginCall call;
        final String language;
        InputPipe pipe;
        long deadline;

        Probe(PluginCall call, String language) {
            this.call = call;
            this.language = language;
        }
    }

    private static class Turn {
        final int id;
        final InputPipe pipe;
        final ArrayDeque<byte[]> pending = new ArrayDeque<>();
        volatile boolean finishing;
        String committed = "";
        int pendingBytes;
        double energy;
        int samples;

        Turn(int id, InputPipe pipe) {
            this.id = id;
            this.pipe = pipe;
        }

        void feed(byte[] frame, int count) throws ErrnoException, IOException {
            if (!finishing) {
                pending.addLast(Arrays.copyOf(frame, count));
                pendingBytes += count;
                if (pendingBytes > MAX_PENDING_BYTES) throw new IOException("Speech service stopped reading audio");
            }
            while (!pending.isEmpty() && pipe.write(pending.peekFirst())) {
                pendingBytes -= pending.removeFirst().length;
            }
            if (finishing && pending.isEmpty()) pipe.finish();
        }
    }

    private static class InputPipe {
        final ParcelFileDescriptor input;
        final ParcelFileDescriptor output;
        boolean finished;

        InputPipe() throws IOException, ErrnoException {
            ParcelFileDescriptor[] pipe = ParcelFileDescriptor.createPipe();
            input = pipe[0];
            output = pipe[1];
            try {
                Os.fcntlInt(output.getFileDescriptor(), OsConstants.F_SETFL, OsConstants.O_NONBLOCK);
            } catch (ErrnoException error) {
                close();
                throw error;
            }
        }

        synchronized boolean write(byte[] audio) throws ErrnoException, IOException {
            if (finished) return true;
            try {
                return Os.write(output.getFileDescriptor(), audio, 0, audio.length) == audio.length;
            } catch (ErrnoException error) {
                if (error.errno == OsConstants.EAGAIN) return false;
                throw error;
            }
        }

        synchronized void finish() {
            if (finished) return;
            finished = true;
            try { output.close(); } catch (IOException ignored) {}
        }

        synchronized void close() {
            finish();
            try { input.close(); } catch (IOException ignored) {}
        }
    }

    private abstract static class Listener implements RecognitionListener {
        @Override public void onReadyForSpeech(Bundle params) {}
        @Override public void onBeginningOfSpeech() {}
        @Override public void onRmsChanged(float rms) {}
        @Override public void onBufferReceived(byte[] buffer) {}
        @Override public void onEndOfSpeech() {}
        @Override public void onEvent(int event, Bundle params) {}
        @Override public void onPartialResults(Bundle results) {}
    }

    private class TurnListener extends Listener {
        final Turn current;

        TurnListener(Turn current) { this.current = current; }

        private String topMatch(Bundle results) {
            ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            return matches == null || matches.isEmpty() ? "" : matches.get(0).trim();
        }

        private void publish(String partial) {
            if (turn != current) return;
            notifyListeners("partialResults", new JSObject().put("sessionId", current.id)
                .put("accumulated", current.committed)
                .put("matches", new JSArray().put(partial)));
        }

        @Override public void onPartialResults(Bundle results) {
            publish(topMatch(results));
        }

        @Override public void onSegmentResults(Bundle results) {
            if (turn != current) return;
            String text = topMatch(results);
            if (text.isEmpty()) return;
            current.committed = current.committed.isEmpty() ? text : current.committed + " " + text;
            publish("");
        }

        @Override public void onResults(Bundle results) {
            if (turn != current) return;
            String text = topMatch(results);
            if (!text.isEmpty()) {
                current.committed = text;
                publish("");
            }
            end(current, current.finishing ? "userStop" : "results", null);
        }

        @Override public void onEndOfSegmentedSession() {
            end(current, current.finishing ? "userStop" : "results", null);
        }

        @Override public void onError(int error) {
            String code = error == SpeechRecognizer.ERROR_NO_MATCH ? "ERROR_NO_MATCH" :
                error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "ERROR_SPEECH_TIMEOUT" : "BUFFERED_AUDIO";
            end(current, "error", code);
        }
    }
}
