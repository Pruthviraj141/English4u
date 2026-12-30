package com.pruthviraj.english4u;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioRecordingConfiguration;
import android.media.AudioRouting;
import android.media.AudioTimestamp;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.Process;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognitionPart;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

@CapacitorPlugin(name = "BufferedSpeech")
public class BufferedSpeechPlugin extends Plugin {
    private static final int SAMPLE_RATE = SpeechPcm.SAMPLE_RATE;
    private static final int FRAME_BYTES = 160;
    private static final int MAX_PENDING_BYTES = SAMPLE_RATE * 2 * 2;
    private static final int MAX_PROBE_BYTES = SAMPLE_RATE * 2 * 4;
    private static final int RECORDING_CHANNELS = AudioFormat.CHANNEL_IN_MONO;
    private static final int ENCODING = AudioFormat.ENCODING_PCM_16BIT;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile AudioRecord microphone;
    private volatile Turn turn;
    private SpeechRecognizer recognizer;
    private Probe probe;
    private String verifiedLanguage;
    private volatile boolean foreground = true;

    @PluginMethod
    public void checkBuffering(PluginCall call) {
        main.post(() -> {
            if (captureBlock() != null || turn != null || probe != null || Build.VERSION.SDK_INT < 33 ||
                !SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())) {
                capability(call, false);
                return;
            }
            String language = call.getString("language", "en-IN");
            if (language.equals(verifiedLanguage)) capability(call, true);
            else checkPipe(call, language);
        });
    }

    @RequiresApi(33)
    private void checkPipe(PluginCall call, String language) {
        destroyRecognizer();
        Probe candidate = new Probe(call, language);
        probe = candidate;
        try {
            candidate.pipe = new InputPipe();
            byte[] silence = new byte[FRAME_BYTES];
            // An available on-device language alone is insufficient. Require proof that
            // this recognizer drains an injected audio pipe before arming during narration.
            for (int bytes = 0; bytes < MAX_PROBE_BYTES; bytes += FRAME_BYTES) {
                if (!candidate.pipe.write(silence)) break;
                if (bytes + FRAME_BYTES >= MAX_PROBE_BYTES) throw new IOException("Audio pipe did not fill");
            }
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
            recognizer.setRecognitionListener(new Listener() {
                @Override public void onError(int error) { finishProbe(candidate, false); }
                @Override public void onResults(Bundle results) { finishProbe(candidate, false); }
            });
            recognizer.startListening(inputIntent(baseIntent(language, true, 0), candidate.pipe));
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
        capability(candidate.call, supported);
    }

    private static void capability(PluginCall call, boolean available) {
        call.resolve(new JSObject().put("available", available));
    }

    private String captureBlock() {
        if (!foreground) return "MIC_BACKGROUND";
        return getContext().checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            ? null : "MIC_PERMISSION_LOST";
    }

    @PluginMethod
    public void arm(PluginCall call) {
        main.post(() -> {
            String language = call.getString("language", "en-IN");
            String id = call.getString("turnId", "");
            boolean offline = call.getBoolean("offline", false);
            boolean buffered = call.getBoolean("buffered", false);
            String blocked = captureBlock();
            if (blocked != null || turn != null || probe != null || id.isEmpty()) {
                call.reject("The microphone is unavailable.", blocked != null ? blocked : "MIC_UNAVAILABLE");
                return;
            }
            if (buffered && (!offline || Build.VERSION.SDK_INT < 33 || !language.equals(verifiedLanguage))) {
                call.reject("Buffered audio is unavailable.", "BUFFERED_AUDIO");
                return;
            }
            Turn current = new Turn(id, language, offline, buffered, call.getInt("silenceMs", 0));
            turn = current;
            try {
                createRecognizer(current);
                if (buffered) {
                    warmMicrophone(current);
                    // The reader runs with an empty pipe. No microphone frame crosses the
                    // gate until the reference media has actually ended.
                    startRecognizer(current);
                }
                state(current, "armed", null, null);
                current.armTimeout = () -> end(current, "error", "MIC_TIMEOUT", true);
                main.postDelayed(current.armTimeout, 50000);
                call.resolve();
            } catch (IOException | ErrnoException | RuntimeException error) {
                end(current, "error", buffered ? "BUFFERED_AUDIO" : "MIC_UNAVAILABLE", true);
                call.reject("Could not prepare speech recognition.");
            }
        });
    }

    private void createRecognizer(Turn current) {
        if (current.offline) {
            if (Build.VERSION.SDK_INT < 31 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext())) {
                throw new IllegalStateException("On-device recognition is unavailable");
            }
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
        } else {
            if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                throw new IllegalStateException("System recognition is unavailable");
            }
            recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
        }
    }

    private void startRecognizer(Turn current) throws IOException, ErrnoException {
        Intent intent = baseIntent(current.language, current.offline, current.silenceMs);
        if (current.buffered) {
            current.pipe = new InputPipe();
            intent = inputIntent(intent, current.pipe);
        }
        recognizer.setRecognitionListener(new TurnListener(current, ++current.generation));
        recognizer.startListening(intent);
    }

    @PluginMethod
    public void openGate(PluginCall call) {
        main.post(() -> {
            Turn current = requestedTurn(call);
            if (current == null || current.gateNs != 0) {
                call.reject("The listening turn is no longer active.");
                return;
            }
            String blocked = captureBlock();
            if (blocked != null) {
                end(current, "error", blocked, true);
                call.reject("The microphone is unavailable.", blocked);
                return;
            }
            main.removeCallbacks(current.armTimeout);
            try {
                if (current.buffered && Build.VERSION.SDK_INT >= 29) {
                    blocked = checkInput(current, microphone, true);
                    if (blocked != null) {
                        end(current, "error", blocked, true);
                        call.reject("The microphone is unavailable.", blocked);
                        return;
                    }
                }
                // Leave focus with the example until playback ends. In direct mode
                // the Android provider owns the microphone and can manage its own focus.
                if (current.buffered && !requestCaptureFocus(current)) {
                    end(current, "error", "AUDIO_FOCUS_LOST", true);
                    call.reject("Android did not grant audio focus.", "AUDIO_FOCUS_LOST");
                    return;
                }
                // An engine can end a silent prewarm while narration is still playing.
                // Recreate its reader before opening the gate while keeping the same AudioRecord.
                if (recognizer == null) {
                    createRecognizer(current);
                    startRecognizer(current);
                } else if (!current.buffered) startRecognizer(current);
                current.gateNs = System.nanoTime();
                state(current, "gateOpened", null, null);
                current.turnTimeout = () -> finish(current);
                main.postDelayed(current.turnTimeout, 65000);
                call.resolve();
            } catch (IOException | ErrnoException | RuntimeException error) {
                end(current, "error", current.buffered ? "BUFFERED_AUDIO" : "MIC_UNAVAILABLE", true);
                call.reject("Could not open the microphone.");
            }
        });
    }

    private boolean requestCaptureFocus(Turn current) {
        AudioManager audio = getContext().getSystemService(AudioManager.class);
        if (audio == null) return false;
        AudioManager.OnAudioFocusChangeListener listener = change -> main.post(() -> {
            if (change < 0 && turn == current) end(current, "error", "AUDIO_FOCUS_LOST", true);
        });
        if (Build.VERSION.SDK_INT >= 26) {
            AudioFocusRequest request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setOnAudioFocusChangeListener(listener, main)
                .build();
            if (audio.requestAudioFocus(request) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false;
            current.abandonFocus = () -> audio.abandonAudioFocusRequest(request);
        } else {
            if (audio.requestAudioFocus(listener, AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) return false;
            current.abandonFocus = () -> audio.abandonAudioFocus(listener);
        }
        return true;
    }

    private static Intent baseIntent(String language, boolean offline, int silenceMs) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, offline)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        if (silenceMs > 0) {
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, (long) silenceMs);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, (long) silenceMs);
        }
        if (Build.VERSION.SDK_INT >= 34) intent.putExtra(RecognizerIntent.EXTRA_REQUEST_WORD_TIMING, true);
        return intent;
    }

    @RequiresApi(33)
    private static Intent inputIntent(Intent intent, InputPipe pipe) {
        return intent
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pipe.input)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, ENCODING)
            .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, SAMPLE_RATE)
            .putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
    }

    @RequiresApi(29)
    private void warmMicrophone(Turn current) {
        int minimum = AudioRecord.getMinBufferSize(SAMPLE_RATE, RECORDING_CHANNELS, ENCODING);
        if (minimum <= 0) throw new IllegalStateException("AudioRecord format is unavailable");
        AudioRecord input = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, SAMPLE_RATE,
            RECORDING_CHANNELS, ENCODING, Math.max(minimum, FRAME_BYTES * 4));
        try {
            watchInput(current, input);
            input.startRecording();
            if (input.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                throw new IllegalStateException("AudioRecord did not start");
            }
            microphone = input;
            new Thread(() -> pump(input), "English4u microphone").start();
        } catch (RuntimeException error) {
            microphone = null;
            detachInput(current);
            input.release();
            throw error;
        }
    }

    @RequiresApi(29)
    private void watchInput(Turn current, AudioRecord input) {
        AudioRouting.OnRoutingChangedListener routeListener = router -> inputChanged(current, input);
        AudioManager.AudioRecordingCallback recordingListener = new AudioManager.AudioRecordingCallback() {
            @Override public void onRecordingConfigChanged(List<AudioRecordingConfiguration> configs) {
                inputChanged(current, input);
            }
        };
        input.addOnRoutingChangedListener(routeListener, main);
        current.detachInput = () -> {
            input.removeOnRoutingChangedListener(routeListener);
            input.unregisterAudioRecordingCallback(recordingListener);
        };
        input.registerAudioRecordingCallback(main::post, recordingListener);
    }

    @RequiresApi(29)
    private void inputChanged(Turn current, AudioRecord input) {
        if (turn != current || microphone != input || current.finishing) return;
        String interrupted = checkInput(current, input, false);
        if (interrupted != null) end(current, "error", interrupted, true);
    }

    @RequiresApi(29)
    private String checkInput(Turn current, AudioRecord input, boolean openingGate) {
        String blocked = captureBlock();
        if (blocked != null) return blocked;
        if (input == null) return "BUFFERED_AUDIO";
        AudioRecordingConfiguration config = input.getActiveRecordingConfiguration();
        AudioDeviceInfo device = input.getRoutedDevice();
        boolean silenced = config != null && config.isClientSilenced();
        boolean gateOpen = current.gateNs != 0;
        return current.input.observe(device != null ? device.getId() : 0, silenced && (gateOpen || openingGate), gateOpen);
    }

    private void detachInput(Turn current) {
        if (current.detachInput == null) return;
        try { current.detachInput.run(); } catch (RuntimeException ignored) {}
        current.detachInput = null;
    }

    private void pump(AudioRecord input) {
        try { Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO); } catch (RuntimeException ignored) {}
        byte[] frame = new byte[FRAME_BYTES];
        AudioTimestamp timestamp = new AudioTimestamp();
        long framesRead = 0;
        boolean drained = false;
        String inputError = "BUFFERED_AUDIO";
        try {
            while (microphone == input) {
                Turn current = turn;
                if (current == null) break;
                long gateAtRead = current.gateNs;
                boolean accepting = !current.finishing;
                int count = input.read(frame, 0, frame.length, AudioRecord.READ_BLOCKING);
                if (microphone != input || turn != current) break;
                if (count < 0) {
                    String blocked = captureBlock();
                    if (blocked != null) inputError = blocked;
                    else if (count == AudioRecord.ERROR_DEAD_OBJECT) inputError = "MIC_ROUTE_CHANGED";
                    break;
                }
                long firstFrame = framesRead;
                framesRead += count / SpeechPcm.BYTES_PER_SAMPLE;
                long gate = current.gateNs;
                if (gate == 0 || count == 0) continue;
                int offset = 0;
                if (!current.acceptedFrame) {
                    // Trim the first hardware frame at the cutover when timestamps are
                    // available. Otherwise drop the read already in flight at gate open.
                    if (input.getTimestamp(timestamp, AudioTimestamp.TIMEBASE_MONOTONIC) == AudioRecord.SUCCESS) {
                        offset = SpeechPcm.firstSampleOffset(gate, firstFrame, timestamp.framePosition, timestamp.nanoTime, count);
                    } else if (gateAtRead == 0) {
                        continue;
                    }
                }
                if (accepting && offset < count) {
                    current.enqueue(Arrays.copyOfRange(frame, offset, count));
                    if (!current.acceptedFrame) {
                        current.acceptedFrame = true;
                        long acceptedAt = SystemClock.elapsedRealtime();
                        main.post(() -> {
                            if (turn == current) event(current, "captureAccepted", null, null, acceptedAt);
                        });
                    }
                    updateLevel(current, frame, offset, count);
                }
                if (current.flush()) {
                    drained = true;
                    break;
                }
            }
        } catch (ErrnoException | IOException | RuntimeException ignored) {
            // Report a failure unless this pump is already being replaced or closed.
        } finally {
            boolean completed = drained;
            String errorCode = inputError;
            main.post(() -> {
                // The blocking read has returned. Serialize listener removal, stop and release.
                if (microphone == input) {
                    microphone = null;
                    Turn current = turn;
                    if (current != null) {
                        detachInput(current);
                        if (!completed) end(current, "error", errorCode, true);
                    }
                }
                input.release();
            });
        }
    }

    private void updateLevel(Turn current, byte[] frame, int start, int count) {
        for (int offset = start; offset + 1 < count; offset += 2) {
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
            if (turn == current && !current.finishing) level(current, level);
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        main.post(() -> {
            Turn current = requestedTurn(call);
            if (current != null) finish(current);
            call.resolve();
        });
    }

    private void finish(Turn current) {
        if (turn != current || current.finishing) return;
        if (current.gateNs == 0) {
            end(current, "forceStop", null, true);
            return;
        }
        current.finishing = true;
        current.finishTimeout = () -> end(current, "timeout", null, true);
        main.postDelayed(current.finishTimeout, 3200);
        if (!current.buffered && recognizer != null) {
            try { recognizer.stopListening(); }
            catch (RuntimeException ignored) { end(current, "timeout", null, true); }
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        main.post(() -> {
            Turn current = requestedTurn(call);
            if (current != null) end(current, "forceStop", null, true);
            call.resolve();
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        main.post(() -> {
            closeResources(null);
            call.resolve();
        });
    }

    @Override protected void handleOnPause() {
        foreground = false;
        main.post(() -> closeResources("MIC_BACKGROUND"));
    }
    @Override protected void handleOnResume() { main.post(() -> foreground = true); }
    @Override protected void handleOnDestroy() {
        foreground = false;
        main.post(() -> closeResources("MIC_BACKGROUND"));
    }

    private Turn requestedTurn(PluginCall call) {
        Turn current = turn;
        return current != null && current.id.equals(call.getString("turnId")) ? current : null;
    }

    private void closeResources(String code) {
        if (probe != null) finishProbe(probe, false);
        if (turn != null) end(turn, "forceStop", code, true);
        else destroyRecognizer();
    }

    private void destroyRecognizer() {
        SpeechRecognizer active = recognizer;
        recognizer = null;
        if (active != null) {
            try { active.destroy(); } catch (RuntimeException ignored) {}
        }
    }

    private void state(Turn current, String state, String reason, String code) {
        event(current, state, reason, code, SystemClock.elapsedRealtime());
    }

    private void event(Turn current, String state, String reason, String code, long at) {
        JSObject event = new JSObject().put("turnId", current.id).put("state", state).put("nativeMs", at);
        if (reason != null) event.put("reason", reason);
        if (code != null) event.put("errorCode", code);
        notifyListeners("listeningState", event);
    }

    private void level(Turn current, double level) {
        notifyListeners("audioLevel", new JSObject().put("level", level).put("turnId", current.id));
    }

    private void end(Turn current, String reason, String code, boolean cancelled) {
        if (turn != current) return;
        turn = null;
        if (current.armTimeout != null) main.removeCallbacks(current.armTimeout);
        if (current.turnTimeout != null) main.removeCallbacks(current.turnTimeout);
        if (current.finishTimeout != null) main.removeCallbacks(current.finishTimeout);
        detachInput(current);
        AudioRecord active = microphone;
        microphone = null;
        if (active != null) {
            try { active.stop(); } catch (RuntimeException ignored) {}
            // The pump releases the object after the outstanding read returns.
        }
        if (current.pipe != null) current.pipe.close();
        if (cancelled && recognizer != null) {
            try { recognizer.cancel(); } catch (RuntimeException ignored) {}
        }
        destroyRecognizer();
        if (current.abandonFocus != null) {
            try { current.abandonFocus.run(); } catch (RuntimeException ignored) {}
        }
        state(current, "stopped", reason, code);
    }

    private static final class Probe {
        final PluginCall call;
        final String language;
        InputPipe pipe;
        long deadline;

        Probe(PluginCall call, String language) {
            this.call = call;
            this.language = language;
        }
    }

    private static final class Turn {
        final String id;
        final String language;
        final boolean offline;
        final boolean buffered;
        final int silenceMs;
        final ArrayDeque<byte[]> pending = new ArrayDeque<>();
        volatile boolean finishing;
        volatile long gateNs;
        volatile InputPipe pipe;
        int generation;
        final CaptureInput input = new CaptureInput();
        Runnable detachInput;
        Runnable abandonFocus;
        Runnable armTimeout;
        Runnable turnTimeout;
        Runnable finishTimeout;
        final SpeechSegments segments = new SpeechSegments();
        int pendingBytes;
        volatile boolean acceptedFrame;
        double energy;
        int samples;

        Turn(String id, String language, boolean offline, boolean buffered, int silenceMs) {
            this.id = id;
            this.language = language;
            this.offline = offline;
            this.buffered = buffered;
            this.silenceMs = silenceMs;
        }

        void enqueue(byte[] frame) throws IOException {
            pending.addLast(frame);
            pendingBytes += frame.length;
            if (pendingBytes > MAX_PENDING_BYTES) throw new IOException("Speech service stopped reading audio");
        }

        boolean flush() throws ErrnoException, IOException {
            while (!pending.isEmpty() && pipe.write(pending.peekFirst())) {
                pendingBytes -= pending.removeFirst().length;
            }
            if (!finishing || !pending.isEmpty()) return false;
            pipe.finish();
            return true;
        }
    }

    private static final class InputPipe {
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
                // Writes below PIPE_BUF are either accepted in full or retried.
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

    private final class TurnListener extends Listener {
        final Turn current;
        final int generation;
        boolean reportedReady;
        long lastMeterMs;

        TurnListener(Turn current, int generation) {
            this.current = current;
            this.generation = generation;
        }

        private boolean active() {
            return turn == current && generation == current.generation;
        }

        @Override public void onReadyForSpeech(Bundle params) {
            if (!active() || reportedReady) return;
            reportedReady = true;
            state(current, "recognizerReady", null, null);
        }

        @Override public void onBeginningOfSpeech() {
            if (!current.buffered && current.gateNs != 0) onReadyForSpeech(null);
        }

        @Override public void onRmsChanged(float rms) {
            if (!current.buffered && active() && current.gateNs != 0 && !current.finishing) {
                long now = SystemClock.elapsedRealtime();
                if (now - lastMeterMs < 55) return;
                lastMeterMs = now;
                level(current, Math.max(0, Math.min(1, (rms + 2) / 12)));
            }
        }

        private SpeechSegments.Result topMatch(Bundle results) {
            ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            String text = matches == null || matches.isEmpty() || matches.get(0) == null ? "" : matches.get(0);
            return Build.VERSION.SDK_INT >= 34 ? timedMatch(results, text) : new SpeechSegments.Result(text);
        }

        private void publish(String text, boolean isFinal) {
            notifyListeners("transcript", new JSObject().put("turnId", current.id).put("text", text)
                .put("final", isFinal).put("nativeMs", SystemClock.elapsedRealtime()));
        }

        @Override public void onPartialResults(Bundle results) {
            if (!active() || current.gateNs == 0 || (current.buffered && !current.acceptedFrame)) return;
            current.segments.revise(topMatch(results));
            publish(current.segments.live(), false);
        }

        @Override public void onSegmentResults(Bundle results) {
            if (!active() || current.gateNs == 0 || (current.buffered && !current.acceptedFrame)) return;
            SpeechSegments.Result result = topMatch(results);
            if (result.empty()) return;
            current.segments.append(result);
            publish(current.segments.live(), false);
        }

        private void complete(String text, boolean isFinal) {
            if (!active()) return;
            String blocked = captureBlock();
            if (blocked != null) {
                end(current, "error", blocked, true);
                return;
            }
            if (current.gateNs == 0) {
                resetPrewarm();
                return;
            }
            if (!current.buffered || current.acceptedFrame) publish(text, isFinal);
            end(current, current.finishing ? "userStop" : "results", null, false);
        }

        @Override public void onResults(Bundle results) {
            if (!active()) return;
            SpeechSegments.Result result = topMatch(results);
            complete(current.segments.finish(result), !result.empty() || !current.segments.hasPartial());
        }

        @Override public void onEndOfSegmentedSession() {
            complete(current.segments.live(), !current.segments.hasPartial());
        }

        @Override public void onError(int error) {
            if (!active()) return;
            if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                end(current, "error", "MIC_PERMISSION_LOST", true);
                return;
            }
            if (current.gateNs == 0) {
                resetPrewarm();
                return;
            }
            String code = error == SpeechRecognizer.ERROR_NO_MATCH ? "ERROR_NO_MATCH" :
                error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "ERROR_SPEECH_TIMEOUT" :
                error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY || error == SpeechRecognizer.ERROR_SERVER_DISCONNECTED
                    ? "MIC_INTERRUPTED" : current.buffered ? "BUFFERED_AUDIO" : "MIC_UNAVAILABLE";
            end(current, "error", code, true);
        }

        private void resetPrewarm() {
            // Invalidate callbacks before destroying a reader the provider already closed.
            current.generation++;
            if (current.pipe != null) current.pipe.close();
            current.pipe = null;
            destroyRecognizer();
            state(current, "prewarmEnded", null, null);
        }
    }

    @RequiresApi(34)
    private static SpeechSegments.Result timedMatch(Bundle results, String text) {
        ArrayList<RecognitionPart> parts = results.getParcelableArrayList(SpeechRecognizer.RECOGNITION_PARTS, RecognitionPart.class);
        if (text.isEmpty() || parts == null || parts.isEmpty()) return new SpeechSegments.Result(text);
        long first = parts.get(0).getTimestampMillis();
        long last = parts.get(parts.size() - 1).getTimestampMillis();
        // Services with no timing support can report zero for every word.
        if (first < 0 || last <= 0) return new SpeechSegments.Result(text);
        String[] words = text.trim().split("\\s+");
        long[] times = words.length == parts.size() ? new long[words.length] : null;
        long previous = first;
        for (int i = 0; i < parts.size(); i++) {
            RecognitionPart part = parts.get(i);
            long time = part.getTimestampMillis();
            if (time < previous) return new SpeechSegments.Result(text);
            previous = time;
            if (times == null) continue;
            if (!words[i].equals(part.getRawText()) && !words[i].equals(part.getFormattedText())) times = null;
            else times[i] = time;
        }
        return new SpeechSegments.Result(text, first, last, times);
    }
}
