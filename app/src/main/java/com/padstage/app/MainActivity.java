package com.padstage.app;

import android.app.Activity;
import android.content.Intent;
import android.media.midi.*;
import android.net.Uri;
import android.os.*;
import android.view.View;
import android.view.WindowManager;
import android.webkit.*;
import androidx.webkit.WebViewAssetLoader;
import java.io.*;
import java.util.*;
import org.json.JSONArray;

public class MainActivity extends Activity {
  private WebView web;
  private MidiManager midi;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final Map<Integer, MidiDevice> open = new HashMap<>();
  private final Map<Integer, MidiInputPort> inputPorts = new HashMap<>();
  private final Map<Integer, Integer> ramNonces = new HashMap<>();
  private final Map<Integer, Integer> heartbeatSequences = new HashMap<>();
  private final Set<Integer> ramSessions = new HashSet<>();
  private final Set<Integer> wanted = new HashSet<>();
  private boolean heartbeatScheduled;
  private final Runnable heartbeatTick = new Runnable() {
    @Override public void run() {
      heartbeatScheduled = false;
      for (Integer deviceId : new ArrayList<>(ramSessions)) {
        MidiInputPort port = inputPorts.get(deviceId);
        Integer nonce = ramNonces.get(deviceId);
        if (port == null || nonce == null) {
          stopHeartbeat(deviceId);
          continue;
        }
        int sequence = (heartbeatSequences.getOrDefault(deviceId, 0) + 1) & 0x3FFF;
        heartbeatSequences.put(deviceId, sequence);
        byte[] frame = PadStageLinkProtocol.heartbeat(nonce, sequence);
        try {
          port.send(frame, 0, frame.length);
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
  private byte[] file;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    web = new WebView(this);
    setContentView(web);
    final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setDatabaseEnabled(true);
    s.setMediaPlaybackRequiresUserGesture(false);
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        return loader.shouldInterceptRequest(r.getUrl());
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
        if (picker != null) picker.onReceiveValue(null);
        picker = cb;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        startActivityForResult(i, 1);
        return true;
      }
    });
    web.addJavascriptInterface(new Bridge(), "Android");
    midi = (MidiManager) getSystemService(MIDI_SERVICE);
    if (midi != null) midi.registerDeviceCallback(new MidiManager.DeviceCallback() {
      @Override public void onDeviceAdded(MidiDeviceInfo d) { connect(d); }
      @Override public void onDeviceRemoved(MidiDeviceInfo d) {
        wanted.remove(d.getId());
        stopHeartbeat(d.getId());
        closeInputPort(inputPorts.remove(d.getId()));
        close(open.remove(d.getId()));
        announce();
      }
    }, ui);
    web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
  }

  private void connect(MidiDeviceInfo info) {
    if (info.getOutputPortCount() == 0 || !wanted.add(info.getId())) return;
    midi.openDevice(info, device -> {
      if (device == null) { wanted.remove(info.getId()); return; }
      if (!wanted.contains(info.getId())) { close(device); return; }
      open.put(info.getId(), device);
      if (info.getInputPortCount() > 0) {
        MidiInputPort input = device.openInputPort(0);
        if (input != null) inputPorts.put(info.getId(), input);
      }
      for (int i = 0; i < info.getOutputPortCount(); i++) {
        MidiOutputPort port = device.openOutputPort(i);
        if (port != null) port.connect(new DeviceMidiReceiver(info.getId()));
      }
      announce();
    }, ui);
  }

  private void announce() {
    JSONArray names = new JSONArray();
    for (MidiDevice d : open.values())
      names.put(String.valueOf(d.getInfo().getProperties().getString(MidiDeviceInfo.PROPERTY_NAME)));
    js("window.__devices&&__devices(" + names + ")");
  }

  private void js(String code) { ui.post(() -> web.evaluateJavascript(code, null)); }
  private void close(Closeable c) { try { if (c != null) c.close(); } catch (IOException ignored) {} }
  private void closeInputPort(MidiInputPort port) {
    try { if (port != null) port.close(); } catch (IOException ignored) {}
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

  private final class DeviceMidiReceiver extends MidiReceiver {
    private final int deviceId;
    private int status, first = -1;
    private boolean inSysEx;
    private final ByteArrayOutputStream sysex = new ByteArrayOutputStream(32);

    DeviceMidiReceiver(int deviceId) { this.deviceId = deviceId; }

    @Override public void onSend(byte[] msg, int off, int count, long time) {
      for (int k = off; k < off + count; k++) {
        int x = msg[k] & 0xFF;
        if (inSysEx) {
          if (x == 0xF7) {
            sysex.write(x);
            byte[] frame = sysex.toByteArray();
            sysex.reset();
            inSysEx = false;
            handleDeviceSysEx(deviceId, frame);
            continue;
          }
          if (x >= 0xF8) continue; // MIDI realtime may be interleaved with SysEx.
          if (x == 0xF0) {
            sysex.reset();
            sysex.write(x);
            continue;
          }
          if (x >= 0x80 || sysex.size() >= 64) {
            sysex.reset();
            inSysEx = false;
            status = 0;
            first = -1;
            continue;
          }
          sysex.write(x);
          continue;
        }
        if (x == 0xF0) {
          inSysEx = true;
          sysex.reset();
          sysex.write(x);
          status = 0;
          first = -1;
          continue;
        }
        if (x >= 248) continue;
        if (x >= 128) { status = x < 240 ? x : 0; first = -1; continue; }
        if (status == 0) continue;
        int type = status & 240;
        if (type == 192 || type == 208) continue;
        if (first < 0) { first = x; continue; }
        js("window.__midi&&__midi([" + status + "," + first + "," + x + "])");
        first = -1;
      }
    }
  }

  class Bridge {
    @JavascriptInterface public String outputs() {
      android.media.AudioManager am = (android.media.AudioManager) getSystemService(AUDIO_SERVICE);
      StringBuilder b = new StringBuilder();
      for (android.media.AudioDeviceInfo d : am.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS))
        b.append(d.getProductName()).append(d.getType() == 11 || d.getType() == 22 ? " (USB); " : "; ");
      return b.toString();
    }
    @JavascriptInterface public void scan() {
      ui.post(() -> {
        if (midi != null) for (MidiDeviceInfo d : midi.getDevices()) connect(d);
        announce();
      });
    }
    @JavascriptInterface public void stage(boolean on) {
      ui.post(() -> {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setSystemUiVisibility(on ? View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY : 0);
      });
    }
    @JavascriptInterface public void saveFile(String b64, String name, String mime) {
      file = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
      ui.post(() -> startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
          .addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE, name), 3));
    }
    @JavascriptInterface public void saveBackup(String text) {
      backup = text;
      ui.post(() -> startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
          .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
          .putExtra(Intent.EXTRA_TITLE, "padstage-backup.json"), 2));
    }
  }

  @Override protected void onActivityResult(int req, int res, Intent data) {
    Uri uri = res == RESULT_OK && data != null ? data.getData() : null;
    if (req == 1 && picker != null) {
      picker.onReceiveValue(uri == null ? null : new Uri[]{uri});
      picker = null;
    }
    if (req == 3 && uri != null && file != null) {
      try (OutputStream o = getContentResolver().openOutputStream(uri)) { o.write(file); }
      catch (IOException e) { js("alert('Não foi possível salvar o áudio.')"); }
    }
    if (req == 2 && uri != null && backup != null) {
      try (OutputStream o = getContentResolver().openOutputStream(uri)) {
        o.write(backup.getBytes("UTF-8"));
      } catch (IOException e) { js("alert('Não foi possível salvar o backup.')"); }
    }
  }

  @Override protected void onDestroy() {
    ui.removeCallbacks(heartbeatTick);
    heartbeatScheduled = false;
    ramSessions.clear();
    ramNonces.clear();
    heartbeatSequences.clear();
    for (MidiInputPort p : inputPorts.values()) closeInputPort(p);
    inputPorts.clear();
    for (MidiDevice d : open.values()) close(d);
    web.destroy();
    super.onDestroy();
  }
}
