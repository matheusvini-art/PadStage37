package com.padstage.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioDeviceCallback;
import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.midi.MidiDevice;
import android.media.midi.MidiDeviceInfo;
import android.media.midi.MidiInputPort;
import android.media.midi.MidiManager;
import android.media.midi.MidiOutputPort;
import android.media.midi.MidiReceiver;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public class MainActivity extends Activity implements PadAudioEngine.Listener {
    private static final int REQ_OPEN_FILE = 1;
    private static final int REQ_SAVE_BACKUP = 2;
    private static final int REQ_SAVE_FILE = 3;
    private static final int REQ_SAVE_RECORDING = 4;
    private static final int REQ_OPEN_RAM_IMAGE = 5;
    private static final String PREFS = "padstage37";
    private static final String PREF_OUTPUT_ID = "audio_output_id";
    private static final String PREF_SELECTED_USB = "audio_selected_usb";
    private static final String PREF_PENDING_USB = "audio_pending_usb_reconnect";

    private WebView web;
    private MidiManager midi;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private boolean legacyAudioFocusHeld;
    private final AudioManager.OnAudioFocusChangeListener audioFocusListener = focusChange -> {
        PadAudioEngine engine = audioEngine;
        if (engine == null) return;
        if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            engine.setFocusGain(1.0f);
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            engine.setFocusGain(0.25f);
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            engine.setFocusGain(0.0f);
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            engine.setFocusGain(0.0f);
            engine.stopAll();
        }
    };
    private PadAudioEngine audioEngine;
    private MidiManager.DeviceCallback midiCallback;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Map<Integer, MidiDevice> openDevices = new HashMap<>();
    private final Map<Integer, List<MidiOutputPort>> openPorts = new HashMap<>();
    private final Map<Integer, MidiInputPort> inputPorts = new HashMap<>();
    private final Map<Integer, Integer> ramNonces = new HashMap<>();
    private final Map<Integer, Integer> heartbeatSequences = new HashMap<>();
    private final Set<Integer> ramSessions = new HashSet<>();
    private final Set<Integer> wantedDevices = new HashSet<>();
    private boolean heartbeatScheduled;
    private final Runnable heartbeatTick = new Runnable() {
        @Override public void run() {
            heartbeatScheduled = false;
            for (Integer deviceId : new ArrayList<>(ramSessions)) {
                MidiInputPort input = inputPorts.get(deviceId);
                Integer nonce = ramNonces.get(deviceId);
                if (input == null || nonce == null) {
                    stopHeartbeat(deviceId);
                    continue;
                }
                int sequence = (heartbeatSequences.getOrDefault(deviceId, 0) + 1) & 0x3FFF;
                heartbeatSequences.put(deviceId, sequence);
                byte[] frame = PadStageLinkProtocol.heartbeat(nonce, sequence);
                try {
                    input.send(frame, 0, frame.length);
                } catch (IOException e) {
                    stopHeartbeat(deviceId);
                }
            }
            if (!ramSessions.isEmpty()) {
                heartbeatScheduled = true;
                ui.postDelayed(this, 1000L);
            }
        }
    };
    private ValueCallback<Uri[]> picker;
    private String backup;
    private byte[] pendingBytes;
    private String pendingName;
    private String pendingMime;
    private boolean pageReady;
    private AudioDeviceCallback audioCallback;
    private PadStageRamController ramLoader;

    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        audioEngine = new PadAudioEngine(this);
        ramLoader = new PadStageRamController(this, (message, percent, finished, success) ->
                js("window.__ramLoaderStatus&&__ramLoaderStatus(" +
                        JSONObject.quote(message) + "," + percent + "," + finished + "," + success + ")"));

        web = new WebView(this);
        web.setBackgroundColor(0xFF101114);
        setContentView(web);

        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }
            @Override public void onPageFinished(WebView view, String url) {
                pageReady = true;
                announceMidiDevices();
                announceAudioDevices();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                startActivityForResult(intent, REQ_OPEN_FILE);
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        web.loadUrl("https://appassets.androidplatform.net/assets/index.html");

        midi = (MidiManager) getSystemService(Context.MIDI_SERVICE);
        if (midi != null) {
            midiCallback = new MidiManager.DeviceCallback() {
                @Override public void onDeviceAdded(MidiDeviceInfo info) { connectMidi(info); }
                @Override public void onDeviceRemoved(MidiDeviceInfo info) { disconnectMidi(info.getId()); }
            };
            midi.registerDeviceCallback(midiCallback, ui);
            ui.postDelayed(this::scanMidi, 300);
        }

        audioCallback = new AudioDeviceCallback() {
            @Override public void onAudioDevicesAdded(AudioDeviceInfo[] added) { handleAudioDeviceChange(); }
            @Override public void onAudioDevicesRemoved(AudioDeviceInfo[] removed) { handleAudioDeviceChange(); }
        };
        if (audioManager != null) audioManager.registerAudioDeviceCallback(audioCallback, ui);
    }

    private void handleAudioDeviceChange() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        int selected = selectedOutputId();
        AudioDeviceInfo selectedDevice = findOutput(selected);
        boolean wasUsb = prefs.getBoolean(PREF_SELECTED_USB, false);
        boolean pendingUsb = prefs.getBoolean(PREF_PENDING_USB, false);

        if (selected >= 0 && selectedDevice == null) {
            // The selected endpoint was removed. Fall back immediately, but keep the
            // user's USB preference so a re-enumerated USB Audio sink can be restored.
            prefs.edit().putInt(PREF_OUTPUT_ID, -1).putBoolean(PREF_PENDING_USB, wasUsb).apply();
            AudioDeviceInfo speaker = findBuiltinSpeaker();
            if (audioEngine != null && audioEngine.isRunning()) {
                audioEngine.restart(speaker);
                audioEngine.setMirrorDevice(findSmkUsbAudio());
            }
            js("window.__audioRouteLost&&__audioRouteLost()");
        } else if (selected >= 0 && selectedDevice != null) {
            if (audioEngine != null && audioEngine.isRunning() && isUsbAudio(selectedDevice))
                audioEngine.restart(selectedDevice);
            else if (audioEngine != null && audioEngine.isRunning()) audioEngine.setPreferredDevice(selectedDevice);
            if (audioEngine != null && audioEngine.isRunning())
                audioEngine.setMirrorDevice(isSmkAudio(selectedDevice) ? findBuiltinSpeaker() : findSmkUsbAudio());
        } else if (selected < 0 && pendingUsb) {
            AudioDeviceInfo reconnected = findUsbAudio();
            if (reconnected != null) {
                prefs.edit().putInt(PREF_OUTPUT_ID, reconnected.getId())
                        .putBoolean(PREF_SELECTED_USB, true).putBoolean(PREF_PENDING_USB, false).apply();
                if (audioEngine != null && audioEngine.isRunning()) {
                    audioEngine.restart(reconnected);
                    audioEngine.setMirrorDevice(isSmkAudio(reconnected) ? findBuiltinSpeaker() : findSmkUsbAudio());
                }
                js("window.__audioUsbReconnected&&__audioUsbReconnected()");
            }
        } else if (selected < 0 && audioEngine != null && audioEngine.isRunning()) {
            audioEngine.setMirrorDevice(findSmkUsbAudio());
        }
        announceAudioDevices();
    }

    private void scanMidi() {
        if (midi == null) return;
        for (MidiDeviceInfo info : midi.getDevices()) connectMidi(info);
        announceMidiDevices();
    }

    private void connectMidi(MidiDeviceInfo info) {
        if (midi == null || info.getOutputPortCount() <= 0 || !wantedDevices.add(info.getId())) return;
        midi.openDevice(info, device -> {
            if (device == null) {
                wantedDevices.remove(info.getId());
                js("window.__midiStatus&&__midiStatus('Não foi possível abrir o dispositivo MIDI USB.')");
                return;
            }
            openDevices.put(info.getId(), device);
            if (info.getInputPortCount() > 0) {
                MidiInputPort input = device.openInputPort(0);
                if (input != null) inputPorts.put(info.getId(), input);
            }
            List<MidiOutputPort> ports = new ArrayList<>();
            for (int index = 0; index < info.getOutputPortCount(); index++) {
                MidiOutputPort port = device.openOutputPort(index);
                if (port == null) continue;
                ports.add(port);
                try {
                    port.connect(new MidiReceiver() {
                    private int status = 0;
                    private int expected = 0;
                    private int count = 0;
                    private final int[] data = new int[2];
                    private boolean inSysEx;
                    private final ByteArrayOutputStream sysex = new ByteArrayOutputStream(32);
                    @Override public void onSend(byte[] message, int offset, int length, long timestamp) {
                        for (int i = offset; i < offset + length; i++) {
                            int value = message[i] & 0xFF;
                            if (inSysEx) {
                                if (value == 0xF7) {
                                    sysex.write(value);
                                    byte[] frame = sysex.toByteArray();
                                    sysex.reset();
                                    inSysEx = false;
                                    handleDeviceSysEx(info.getId(), frame);
                                    continue;
                                }
                                if (value >= 0xF8) continue;
                                if (value == 0xF0) {
                                    sysex.reset();
                                    sysex.write(value);
                                    continue;
                                }
                                if (value >= 0x80 || sysex.size() >= 64) {
                                    sysex.reset();
                                    inSysEx = false;
                                    status = 0; count = 0; expected = 0;
                                    continue;
                                }
                                sysex.write(value);
                                continue;
                            }
                            if (value == 0xF0) {
                                inSysEx = true;
                                sysex.reset();
                                sysex.write(value);
                                status = 0; count = 0; expected = 0;
                                continue;
                            }
                            if (value >= 0xF8) continue; // realtime clock/transport bytes
                            if (value >= 0x80) {
                                if (value >= 0xF0) { status = 0; count = 0; expected = 0; continue; }
                                status = value;
                                int type = status & 0xF0;
                                expected = (type == 0xC0 || type == 0xD0) ? 1 : 2;
                                count = 0;
                                continue;
                            }
                            if (status == 0 || expected == 0) continue;
                            data[count++] = value;
                            if (count >= expected) {
                                int d1 = data[0];
                                int d2 = expected > 1 ? data[1] : 0;
                                js("window.__midi&&__midi([" + status + "," + d1 + "," + d2 + "])");
                                count = 0; // retain channel status for MIDI running status
                            }
                        }
                    }
                    });
                } catch (IOException e) {
                    close(port);
                    ports.remove(port);
                    onAudioError("Falha ao conectar a porta MIDI: " + e.getMessage());
                }
            }
            openPorts.put(info.getId(), ports);
            announceMidiDevices();
        }, ui);
    }

    private MidiInputPort findSmkMidiInputPort() {
        MidiInputPort onlyCandidate = null;
        int candidates = 0;
        MidiInputPort namedCandidate = null;
        for (Map.Entry<Integer, MidiInputPort> entry : inputPorts.entrySet()) {
            MidiInputPort port = entry.getValue();
            if (port == null) continue;
            candidates++;
            onlyCandidate = port;
            MidiDevice device = openDevices.get(entry.getKey());
            if (device == null) continue;
            MidiDeviceInfo info = device.getInfo();
            android.os.Bundle properties = info.getProperties();
            String identity = (
                    properties.getString(MidiDeviceInfo.PROPERTY_NAME, "") + " " +
                    properties.getString(MidiDeviceInfo.PROPERTY_MANUFACTURER, "") + " " +
                    properties.getString(MidiDeviceInfo.PROPERTY_PRODUCT, "")
            ).toLowerCase(java.util.Locale.ROOT);
            if (identity.contains("smk") || identity.contains("m-vave") ||
                    identity.contains("m vave") || identity.contains("jieli")) {
                if (namedCandidate != null && namedCandidate != port) return null;
                namedCandidate = port;
            }
        }
        if (namedCandidate != null) return namedCandidate;
        return candidates == 1 ? onlyCandidate : null;
    }

    private void askRamLoadConfirmation() {
        new AlertDialog.Builder(this)
                .setTitle("Carregar firmware visual temporário")
                .setMessage("O PadStage37 vai reiniciar o SMK-37 Pro no modo UBOOT, enviar o firmware visual para a SRAM e executá-lo sem gravar a memória Flash. O som continuará sendo produzido pelo Android. Para voltar ao firmware original, desconecte o cabo USB e aguarde o watchdog reiniciar o teclado.")
                .setNegativeButton("Cancelar", (dialog, which) ->
                        reportRamLoadStatus("Operação cancelada."))
                .setNeutralButton("Escolher outro .bin", (dialog, which) -> openRamImagePicker())
                .setPositiveButton("Carregar firmware incluído", (dialog, which) -> beginBundledRamLoad())
                .show();
    }

    private void openRamImagePicker() {
        Intent pickerIntent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("*/*");
        startActivityForResult(pickerIntent, REQ_OPEN_RAM_IMAGE);
    }

    private void reportRamLoadStatus(String message) {
        js("window.__ramLoaderStatus&&__ramLoaderStatus(" +
                JSONObject.quote(message) + ",0,true,false)");
    }

    private byte[] readRamImage(java.io.InputStream source) throws IOException {
        if (source == null) throw new IOException("Não foi possível abrir a imagem de firmware.");
        try (java.io.InputStream input = source;
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) {
                if (output.size() + count >
                        PadStageRamProtocol.RAM_END_EXCLUSIVE - PadStageRamProtocol.RAM_START) {
                    throw new IOException("A imagem é maior que a região SRAM segura do SMK-37 Pro.");
                }
                output.write(buffer, 0, count);
            }
            byte[] image = output.toByteArray();
            PadStageRamProtocol.validateImage(image);
            return image;
        }
    }

    private void beginBundledRamLoad() {
        try {
            byte[] image = readRamImage(getAssets().open("jellybean37_ram.bin"));
            startRamLoadImage(image);
        } catch (Exception e) {
            String message = e.getMessage() == null
                    ? "O firmware visual não está incluído nesta versão da APK."
                    : e.getMessage();
            reportRamLoadStatus("Falha ao abrir o firmware incluído: " + message);
        }
    }

    private void beginRamLoad(Uri uri) {
        try {
            startRamLoadImage(readRamImage(getContentResolver().openInputStream(uri)));
        } catch (Exception e) {
            String message = e.getMessage() == null ? "Arquivo de firmware inválido." : e.getMessage();
            reportRamLoadStatus("Falha ao preparar a imagem RAM: " + message);
        }
    }

    private void startRamLoadImage(byte[] image) {
        try {
            PadStageRamProtocol.validateImage(image);
        } catch (IllegalArgumentException e) {
            reportRamLoadStatus(e.getMessage());
            return;
        }

        MidiInputPort input = findSmkMidiInputPort();
        if (input == null) {
            reportRamLoadStatus("Não encontrei uma porta MIDI de saída do SMK-37 Pro. Conecte o teclado por USB e deixe apenas um controlador MIDI conectado.");
            return;
        }

        for (Integer id : new ArrayList<>(ramSessions)) stopHeartbeat(id);
        if (ramLoader == null) {
            ramLoader = new PadStageRamController(this, (message, percent, finished, success) ->
                    js("window.__ramLoaderStatus&&__ramLoaderStatus(" +
                            JSONObject.quote(message) + "," + percent + "," + finished + "," + success + ")"));
        }
        ramLoader.start(image, input);
    }

    private void disconnectMidi(int id) {
        wantedDevices.remove(id);
        stopHeartbeat(id);
        closeInputPort(inputPorts.remove(id));
        List<MidiOutputPort> ports = openPorts.remove(id);
        if (ports != null) for (MidiOutputPort port : ports) close(port);
        MidiDevice device = openDevices.remove(id);
        close(device);
        announceMidiDevices();
    }

    private void handleDeviceSysEx(int deviceId, byte[] frame) {
        if (!PadStageLinkProtocol.isReady(frame)) return;
        int nonce = PadStageLinkProtocol.readyNonce(frame);
        ui.post(() -> startHeartbeat(deviceId, nonce));
    }

    private void startHeartbeat(int deviceId, int nonce) {
        if (!inputPorts.containsKey(deviceId)) {
            js("window.__padStageRamSession&&__padStageRamSession(false,'MIDI IN indisponível')");
            return;
        }
        if (ramLoader != null) ramLoader.onRamReady();
        Integer currentNonce = ramNonces.get(deviceId);
        if (ramSessions.contains(deviceId) && currentNonce != null && currentNonce == nonce) return;
        ramNonces.put(deviceId, nonce);
        heartbeatSequences.put(deviceId, 0);
        ramSessions.add(deviceId);
        js("window.__padStageRamSession&&__padStageRamSession(true,'SMK RAM ativo')");
        if (!heartbeatScheduled) {
            heartbeatScheduled = true;
            ui.post(heartbeatTick);
        }
    }

    private void stopHeartbeat(int deviceId) {
        ramSessions.remove(deviceId);
        ramNonces.remove(deviceId);
        heartbeatSequences.remove(deviceId);
        if (ramSessions.isEmpty() && heartbeatScheduled) {
            ui.removeCallbacks(heartbeatTick);
            heartbeatScheduled = false;
        }
        js("window.__padStageRamSession&&__padStageRamSession(false,'Sessão RAM encerrada')");
    }

    private void closeInputPort(MidiInputPort input) {
        try { if (input != null) input.close(); } catch (IOException ignored) {}
    }

    private void announceMidiDevices() {
        JSONArray names = new JSONArray();
        for (MidiDevice device : openDevices.values()) {
            String name = device.getInfo().getProperties().getString(MidiDeviceInfo.PROPERTY_NAME);
            names.put(name == null ? "Controlador MIDI USB" : name);
        }
        js("window.__devices&&__devices(" + names.toString() + ")");
        js("window.__midiStatus&&__midiStatus(" + JSONObject.quote(openDevices.isEmpty()
                ? "MIDI aguardando controlador USB" : "MIDI conectado: " + openDevices.size() + " dispositivo(s)") + ")");
    }

    private AudioDeviceInfo[] outputs() {
        return audioManager == null ? new AudioDeviceInfo[0]
                : audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
    }

    private AudioDeviceInfo findOutput(int id) {
        if (id < 0) return null;
        for (AudioDeviceInfo device : outputs()) if (device.getId() == id && device.isSink()) return device;
        return null;
    }

    private AudioDeviceInfo findUsbAudio() {
        for (AudioDeviceInfo device : outputs()) if (device.isSink() && isUsbAudio(device)) return device;
        return null;
    }

    /** Only mirror to the SMK-37 when Android exposes an actual USB Audio sink for it. */
    private AudioDeviceInfo findSmkUsbAudio() {
        for (AudioDeviceInfo device : outputs()) {
            if (!device.isSink() || !isUsbAudio(device)) continue;
            String name = device.getProductName() == null ? "" : device.getProductName().toString().toLowerCase(Locale.ROOT);
            if (name.contains("smk-37") || name.contains("smk37")
                    || name.contains("m-vave") || name.contains("mvave") || name.contains("m vave")) return device;
        }
        return null;
    }

    private boolean isSmkAudio(AudioDeviceInfo device) {
        if (device == null) return false;
        String name = device.getProductName() == null ? "" : device.getProductName().toString().toLowerCase(Locale.ROOT);
        return isUsbAudio(device) && (name.contains("smk-37") || name.contains("smk37")
                || name.contains("m-vave") || name.contains("mvave") || name.contains("m vave"));
    }

    private AudioDeviceInfo findBuiltinSpeaker() {
        for (AudioDeviceInfo device : outputs())
            if (device.isSink() && device.getType() == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER) return device;
        return null;
    }

    private static boolean isUsbAudio(AudioDeviceInfo d) {
        return d.getType() == AudioDeviceInfo.TYPE_USB_DEVICE
                || d.getType() == AudioDeviceInfo.TYPE_USB_HEADSET
                || d.getType() == AudioDeviceInfo.TYPE_USB_ACCESSORY;
    }

    private JSONArray outputDevicesJson() {
        JSONArray result = new JSONArray();
        for (AudioDeviceInfo device : outputs()) {
            if (!device.isSink()) continue;
            int type = device.getType();
            boolean usb = isUsbAudio(device);
            boolean speaker = type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER;
            boolean wired = type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES || type == AudioDeviceInfo.TYPE_WIRED_HEADSET;
            if (!usb && !speaker && !wired) continue;
            JSONObject row = new JSONObject();
            try {
                row.put("id", device.getId());
                row.put("name", device.getProductName() == null ? (usb ? "USB Audio" : "Saída de áudio") : device.getProductName().toString());
                row.put("type", type);
                row.put("usb", usb);
                row.put("speaker", speaker);
                row.put("wired", wired);
                result.put(row);
            } catch (Exception ignored) {}
        }
        return result;
    }

    private void announceAudioDevices() {
        JSONArray devices = outputDevicesJson();
        js("window.__audioDevices&&__audioDevices(" + devices.toString() + "," + selectedOutputId() + ")");
    }

    private int selectedOutputId() {
        return getSharedPreferences(PREFS, MODE_PRIVATE).getInt(PREF_OUTPUT_ID, -1);
    }

    private boolean requestPerformanceAudioFocus() {
        if (audioManager == null) return false;
        try {
            int result;
            if (Build.VERSION.SDK_INT >= 26) {
                if (audioFocusRequest == null) {
                    AudioAttributes attributes = new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_GAME)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                            .build();
                    audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                            .setAudioAttributes(attributes)
                            .setAcceptsDelayedFocusGain(false)
                            .setWillPauseWhenDucked(false)
                            .setOnAudioFocusChangeListener(audioFocusListener, ui)
                            .build();
                }
                result = audioManager.requestAudioFocus(audioFocusRequest);
            } else {
                result = audioManager.requestAudioFocus(audioFocusListener,
                        AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
                legacyAudioFocusHeld = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
            }
            return result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        } catch (RuntimeException error) {
            onAudioError("Não foi possível obter foco de áudio: " + error.getMessage());
            return false;
        }
    }

    private void abandonPerformanceAudioFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 26 && audioFocusRequest != null) {
                audioManager.abandonAudioFocusRequest(audioFocusRequest);
            } else if (legacyAudioFocusHeld) {
                audioManager.abandonAudioFocus(audioFocusListener);
            }
        } catch (RuntimeException ignored) {}
        legacyAudioFocusHeld = false;
    }

    private boolean startAudio() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        int id = selectedOutputId();
        AudioDeviceInfo target = id >= 0 ? findOutput(id) : findBuiltinSpeaker();
        if (id >= 0 && target == null) {
            boolean wasUsb = prefs.getBoolean(PREF_SELECTED_USB, false);
            prefs.edit().putInt(PREF_OUTPUT_ID, -1).putBoolean(PREF_PENDING_USB, wasUsb).apply();
            target = findBuiltinSpeaker();
        }
        if (id < 0 && prefs.getBoolean(PREF_PENDING_USB, false)) {
            AudioDeviceInfo usb = findUsbAudio();
            if (usb != null) {
                prefs.edit().putInt(PREF_OUTPUT_ID, usb.getId())
                        .putBoolean(PREF_SELECTED_USB, true).putBoolean(PREF_PENDING_USB, false).apply();
                target = usb;
            }
        }
        if (audioEngine == null || !requestPerformanceAudioFocus()) return false;
        boolean started = audioEngine.start(target);
        if (!started) { abandonPerformanceAudioFocus(); return false; }
        if (started && audioEngine != null) {
            AudioDeviceInfo smkAudio = findSmkUsbAudio();
            audioEngine.setMirrorDevice(isSmkAudio(target) ? findBuiltinSpeaker() : smkAudio);
        }
        return started;
    }

    private boolean chooseOutput(int id) {
        AudioDeviceInfo target = id < 0 ? findBuiltinSpeaker() : findOutput(id);
        if (target == null && id >= 0) return false;
        if (audioEngine != null && audioEngine.isRunning() && !audioEngine.setPreferredDevice(target)) return false;
        if (audioEngine != null && audioEngine.isRunning()) {
            AudioDeviceInfo smkAudio = findSmkUsbAudio();
            audioEngine.setMirrorDevice(isSmkAudio(target) ? findBuiltinSpeaker() : smkAudio);
        }
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putInt(PREF_OUTPUT_ID, id)
                .putBoolean(PREF_SELECTED_USB, id >= 0 && isUsbAudio(target))
                .putBoolean(PREF_PENDING_USB, false)
                .apply();
        announceAudioDevices();
        return true;
    }

    private void js(String code) {
        if (web == null || !pageReady) return;
        web.post(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    private void close(Closeable closeable) {
        try { if (closeable != null) closeable.close(); } catch (IOException ignored) {}
    }

    @Override public void onAudioError(String message) {
        js("window.__audioError&&__audioError(" + JSONObject.quote(message) + ")");
    }

    class Bridge {
        @JavascriptInterface public void requestRamLoad() {
            ui.post(MainActivity.this::askRamLoadConfirmation);
        }
        @JavascriptInterface public int volume() {
            return audioManager == null ? 0 : audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
        }
        @JavascriptInterface public String outputs() {
            StringBuilder b = new StringBuilder();
            for (int i = 0; i < outputDevicesJson().length(); i++) {
                JSONObject item = outputDevicesJson().optJSONObject(i);
                if (item != null) b.append(item.optString("name")).append("; ");
            }
            return b.toString();
        }
        @JavascriptInterface public String outputDevices() { return outputDevicesJson().toString(); }
        @JavascriptInterface public int selectedOutput() { return selectedOutputId(); }
        @JavascriptInterface public int routedOutput() { return audioEngine == null ? -1 : audioEngine.routedDeviceId(); }
        @JavascriptInterface public String routedOutputName() {
            int id = audioEngine == null ? -1 : audioEngine.routedDeviceId();
            AudioDeviceInfo d = findOutput(id);
            return d == null ? "Rota ainda não confirmada" : String.valueOf(d.getProductName());
        }
        @JavascriptInterface public boolean selectOutput(int id) { return chooseOutput(id); }
        @JavascriptInterface public boolean startAudio() { return MainActivity.this.startAudio(); }
        @JavascriptInterface public boolean audioReady() { return audioEngine != null && audioEngine.isRunning(); }
        @JavascriptInterface public boolean usbAudioAvailable() {
            for (AudioDeviceInfo device : outputs()) if (device.isSink() && isUsbAudio(device)) return true;
            return false;
        }
        @JavascriptInterface public float meter() { return audioEngine == null ? 0f : audioEngine.meterPeak(); }
        @JavascriptInterface public boolean loadSample(String key, String base64, int sampleRate) {
            try {
                if (audioEngine == null) return false;
                String safe = key == null ? "sample" : key.replaceAll("[^A-Za-z0-9_-]", "_");
                byte[] bytes = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
                if (bytes.length == 0 || bytes.length > 1_500_000 || (bytes.length % 4) != 0) {
                    onAudioError("O sample importado deve ter até 5 segundos e estar em PCM float.");
                    return false;
                }
                java.nio.ByteBuffer buffer = java.nio.ByteBuffer.wrap(bytes).order(java.nio.ByteOrder.LITTLE_ENDIAN);
                float[] mono = new float[bytes.length / 4];
                for (int i = 0; i < mono.length; i++) mono[i] = Math.max(-1f, Math.min(1f, buffer.getFloat()));
                return audioEngine.loadSample(safe, mono, sampleRate);
            } catch (Exception e) {
                onAudioError("Não foi possível carregar o áudio importado: " + e.getMessage());
                return false;
            }
        }
        @JavascriptInterface public boolean loadSfzInstrument(String relativePath) {
            if (audioEngine == null || relativePath == null) return false;
            try {
                File root = new File(getFilesDir(), "PadStageInstruments").getCanonicalFile();
                File selected = new File(root, relativePath).getCanonicalFile();
                String rootPath = root.getPath() + File.separator;
                if (!selected.getPath().startsWith(rootPath) || !selected.isFile()) return false;
                return audioEngine.loadSfz(selected.getPath());
            } catch (Exception error) {
                onAudioError("Não foi possível carregar o instrumento SFZ: " + error.getMessage());
                return false;
            }
        }
        @JavascriptInterface public boolean loadSf2Instrument(String relativePath, int bank, int preset) {
            if (audioEngine == null || relativePath == null) return false;
            try {
                File root = new File(getFilesDir(), "PadStageInstruments").getCanonicalFile();
                File selected = new File(root, relativePath).getCanonicalFile();
                String rootPath = root.getPath() + File.separator;
                if (!selected.getPath().startsWith(rootPath) || !selected.isFile()) return false;
                return audioEngine.loadSf2(selected.getPath(), bank, preset);
            } catch (Exception error) {
                onAudioError("Não foi possível carregar o SoundFont: " + error.getMessage());
                return false;
            }
        }
        @JavascriptInterface public boolean playSample(String key, float volume, float rate, float pan) {
            return audioEngine != null && startAudio() && audioEngine.playSample(key, volume, rate, pan);
        }
        @JavascriptInterface public void beep() { if (audioEngine != null && startAudio()) audioEngine.beep(); }
        @JavascriptInterface public void setMix(String json) { if (audioEngine != null) audioEngine.setMix(json); }
        @JavascriptInterface public void setLayerVolume(int index, float value) { if (audioEngine != null) audioEngine.setLayerVolume(index, value); }
        @JavascriptInterface public void noteOn(int id, int note, float velocity, String layers, float bright) {
            if (startAudio()) audioEngine.noteOn(id, note, velocity, layers, bright);
        }
        @JavascriptInterface public void noteOff(int id, float release) { if (audioEngine != null) audioEngine.noteOff(id, release); }
        @JavascriptInterface public void playVoice(int id, float hz, int timbre, float amplitude, float attack, float pan) {
            if (startAudio()) audioEngine.playVoice(id, hz, timbre, amplitude, attack, pan);
        }
        @JavascriptInterface public void playPad(int sound, float pitch, float velocity, float volume, float pan,
                                                   float low, float high, int delayMs) {
            if (startAudio()) audioEngine.playPad(sound, pitch, velocity, volume, pan, low, high, delayMs);
        }
        @JavascriptInterface public void playTone(float f0, float f1, float duration, float amplitude, int waveform, int delayMs) {
            if (startAudio()) audioEngine.playTone(f0, f1, duration, amplitude, waveform, delayMs);
        }
        @JavascriptInterface public void playNoise(float hz, float duration, float amplitude, int filter, int delayMs) {
            if (startAudio()) audioEngine.playNoise(hz, duration, amplitude, filter, delayMs);
        }
        @JavascriptInterface public void pitchBend(float semitones) { if (audioEngine != null) audioEngine.pitchBend(semitones); }
        @JavascriptInterface public void aftertouch(float pressure) { if (audioEngine != null) audioEngine.aftertouch(pressure); }
        @JavascriptInterface public void stopAll() { if (audioEngine != null) audioEngine.stopAll(); }
        @JavascriptInterface public boolean startRecording() { return audioEngine != null && startAudio() && audioEngine.startRecording(); }
        @JavascriptInterface public void stopRecording() {
            if (audioEngine == null) return;
            pendingBytes = audioEngine.stopRecordingWav();
            if (pendingBytes == null || pendingBytes.length <= 44) {
                js("window.__recordingSaved&&__recordingSaved(false)"); return;
            }
            pendingName = "padstage-" + System.currentTimeMillis() + ".wav";
            pendingMime = "audio/wav";
            ui.post(() -> startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType(pendingMime)
                    .putExtra(Intent.EXTRA_TITLE, pendingName), REQ_SAVE_RECORDING));
        }
        @JavascriptInterface public void scan() { ui.post(MainActivity.this::scanMidi); }
        @JavascriptInterface public void stage(boolean on) {
            ui.post(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                getWindow().getDecorView().setSystemUiVisibility(on
                        ? View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : 0);
            });
        }
        @JavascriptInterface public void saveFile(String base64, String name, String mime) {
            try {
                pendingBytes = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
                pendingName = name; pendingMime = mime;
                ui.post(() -> startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType(pendingMime)
                        .putExtra(Intent.EXTRA_TITLE, pendingName), REQ_SAVE_FILE));
            } catch (IllegalArgumentException e) { js("window.__audioError&&__audioError('Arquivo inválido para salvar.')"); }
        }
        @JavascriptInterface public void saveBackup(String text) {
            backup = text;
            ui.post(() -> startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE, "padstage-backup.json"), REQ_SAVE_BACKUP));
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (requestCode == REQ_OPEN_RAM_IMAGE) {
            if (uri == null) {
                js("window.__ramLoaderStatus&&__ramLoaderStatus('Seleção da imagem RAM cancelada.',0,true,false)");
            } else {
                beginRamLoad(uri);
            }
            return;
        }
        if (requestCode == REQ_OPEN_FILE && picker != null) {
            picker.onReceiveValue(uri == null ? null : new Uri[]{uri});
            picker = null;
            return;
        }
        if (requestCode == REQ_SAVE_BACKUP && uri != null && backup != null) {
            writeBytes(uri, backup.getBytes(java.nio.charset.StandardCharsets.UTF_8), "window.__backupSaved");
            backup = null;
            return;
        }
        if (requestCode == REQ_SAVE_BACKUP && uri == null) {
            js("window.__backupSaved&&__backupSaved(false)"); backup = null; return;
        }
        if ((requestCode == REQ_SAVE_FILE || requestCode == REQ_SAVE_RECORDING) && uri != null && pendingBytes != null) {
            String callback = requestCode == REQ_SAVE_RECORDING ? "window.__recordingSaved" : "window.__fileSaved";
            writeBytes(uri, pendingBytes, callback);
        } else if (requestCode == REQ_SAVE_RECORDING) {
            js("window.__recordingSaved&&__recordingSaved(false)");
        } else if (requestCode == REQ_SAVE_FILE) {
            js("window.__fileSaved&&__fileSaved(false)");
        }
        if (requestCode == REQ_SAVE_FILE || requestCode == REQ_SAVE_RECORDING) {
            pendingBytes = null; pendingName = null; pendingMime = null;
        }
    }

    private void writeBytes(Uri uri, byte[] bytes, String callback) {
        boolean ok = false;
        try (OutputStream out = getContentResolver().openOutputStream(uri)) {
            if (out != null) { out.write(bytes); out.flush(); ok = true; }
        } catch (IOException e) { onAudioError("Não foi possível salvar o arquivo: " + e.getMessage()); }
        js(callback + "&&" + callback.substring(callback.indexOf(".") + 1) + "(" + ok + ")");
    }

    @Override protected void onDestroy() {
        if (ramLoader != null) ramLoader.close();
        if (midi != null && midiCallback != null) midi.unregisterDeviceCallback(midiCallback);
        if (audioManager != null && audioCallback != null) audioManager.unregisterAudioDeviceCallback(audioCallback);
        for (int id : new ArrayList<>(openDevices.keySet())) disconnectMidi(id);
        abandonPerformanceAudioFocus();
        if (audioEngine != null) audioEngine.close();
        if (web != null) { web.removeJavascriptInterface("Android"); web.destroy(); web = null; }
        super.onDestroy();
    }
}