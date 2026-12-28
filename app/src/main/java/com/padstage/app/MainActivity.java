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
import org.json.JSONObject;

public class MainActivity extends Activity {
  private static final int MAX_SYSEX_BYTES = 1024;
  private static final long IDENTITY_PORT_HOLD_MS = 3000L;

  // Documented, read-only M-VAVE identity query. No settings, presets or firmware are written.
  private static final byte[] STOCK_IDENTITY_QUERY = new byte[] {
      (byte) 0xF0, 0x00, 0x32, 0x45, 0x00, 0x00, 0x00, 0x40, 0x7F, (byte) 0xF7
  };

  private WebView web;
  private MidiManager midi;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final Map<Integer, MidiDevice> open = new HashMap<>();
  private final Map<Integer, MidiInputPort> identityInputPorts = new HashMap<>();
  private final Map<Integer, Runnable> identityPortClosers = new HashMap<>();
  private final Set<Integer> wanted = new HashSet<>();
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
      @Override public void onPageFinished(WebView v, String url) {
        super.onPageFinished(v, url);
        // Enumerate devices already attached before the WebView finished loading.
        ui.post(() -> {
          if (midi != null) for (MidiDeviceInfo info : midi.getDevices()) connect(info);
          announce();
        });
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
        closeIdentityInputPort(d.getId());
        close(open.remove(d.getId()));
        announce();
      }
    }, ui);
    web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
  }

  private static String property(MidiDeviceInfo info, String key) {
    String value = info.getProperties().getString(key);
    return value == null ? "" : value;
  }

  private static String deviceName(MidiDeviceInfo info) {
    String name = property(info, MidiDeviceInfo.PROPERTY_NAME);
    return name.isEmpty() ? "Dispositivo MIDI" : name;
  }

  private static boolean isSmk37Pro(MidiDeviceInfo info) {
    String identity = (deviceName(info) + " " +
        property(info, MidiDeviceInfo.PROPERTY_MANUFACTURER) + " " +
        property(info, MidiDeviceInfo.PROPERTY_PRODUCT)).toUpperCase(Locale.ROOT);
    String compact = identity.replaceAll("[^A-Z0-9]", "");
    return compact.contains("SMK37PRO")
        && !compact.contains("ELITE")
        && !compact.contains("MKEP37")
        && !compact.contains("STARRYKEY");
  }

  private void connect(MidiDeviceInfo info) {
    if ((info.getOutputPortCount() == 0 && info.getInputPortCount() == 0) ||
        !wanted.add(info.getId())) return;
    midi.openDevice(info, device -> {
      if (device == null) {
        wanted.remove(info.getId());
        announce();
        return;
      }
      open.put(info.getId(), device);

      // Device OUTPUT ports are messages arriving from the keyboard to Android.
      for (MidiDeviceInfo.PortInfo portInfo : info.getPorts()) {
        if (portInfo.getType() != MidiDeviceInfo.PortInfo.TYPE_OUTPUT) continue;
        final int portIndex = portInfo.getPortNumber();
        MidiOutputPort port = device.openOutputPort(portIndex);
        if (port != null) port.connect(new MidiReceiver() {
          private int status, first = -1;
          private ByteArrayOutputStream sysex;

          @Override public void onSend(byte[] msg, int off, int count, long time) {
            for (int k = off; k < off + count; k++) {
              int x = msg[k] & 255;

              // Preserve complete SysEx frames for the explicit identity probe.
              if (sysex != null) {
                if (x == 0xF7) {
                  sysex.write(x);
                  publishSysEx(info.getId(), portIndex, sysex.toByteArray());
                  sysex = null;
                } else if (x == 0xF0) {
                  sysex.reset();
                  sysex.write(x);
                } else if (x >= 0xF8) {
                  // Real-time messages may be interleaved with SysEx.
                } else if (x < 0x80) {
                  sysex.write(x);
                  if (sysex.size() > MAX_SYSEX_BYTES) sysex = null;
                } else {
                  sysex = null; // Malformed/interrupted SysEx: discard it.
                }
                continue;
              }

              if (x == 0xF0) {
                sysex = new ByteArrayOutputStream();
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
              js("window.__midi&&__midi(" + info.getId() + "," + portIndex +
                  ",[" + status + "," + first + "," + x + "])");
              first = -1;
            }
          }
        });
      }

      announce();
    }, ui);
  }

  private MidiDeviceInfo.PortInfo findIdentityInputPort(MidiDeviceInfo info) {
    MidiDeviceInfo.PortInfo onlyInput = null;
    MidiDeviceInfo.PortInfo privateInput = null;
    int count = 0;
    for (MidiDeviceInfo.PortInfo portInfo : info.getPorts()) {
      if (portInfo.getType() != MidiDeviceInfo.PortInfo.TYPE_INPUT) continue;
      count++;
      onlyInput = portInfo;
      String name = portInfo.getName();
      if (name != null && name.toLowerCase(Locale.ROOT).contains("private")) {
        if (privateInput != null) return null; // Ambiguous: refuse to guess.
        privateInput = portInfo;
      }
    }
    if (privateInput != null) return privateInput;
    return count == 1 ? onlyInput : null;
  }

  private void sendStockIdentityQuery(int deviceId) {
    MidiDevice device = open.get(deviceId);
    if (device == null) {
      probeStatus(deviceId, "error", "O dispositivo MIDI não está conectado.");
      return;
    }
    MidiDeviceInfo info = device.getInfo();
    if (!isSmk37Pro(info)) {
      probeStatus(deviceId, "blocked", "Bloqueado: dispositivo não identificado como SMK-37 Pro.");
      return;
    }
    if (info.getType() != MidiDeviceInfo.TYPE_USB) {
      probeStatus(deviceId, "blocked", "Bloqueado: esta consulta exige USB físico, não Bluetooth.");
      return;
    }
    if (identityInputPorts.containsKey(deviceId)) {
      probeStatus(deviceId, "busy", "Já existe uma consulta de identidade em andamento.");
      return;
    }

    MidiDeviceInfo.PortInfo portInfo = findIdentityInputPort(info);
    if (portInfo == null) {
      probeStatus(deviceId, "blocked",
          "Não encontrei uma única porta MIDI de entrada inequívoca. Nenhuma mensagem foi enviada.");
      return;
    }

    MidiInputPort target = device.openInputPort(portInfo.getPortNumber());
    if (target == null) {
      probeStatus(deviceId, "error",
          "O Android não conseguiu abrir a porta de entrada MIDI. Nenhuma mensagem foi enviada.");
      return;
    }

    try {
      target.send(STOCK_IDENTITY_QUERY, 0, STOCK_IDENTITY_QUERY.length, System.nanoTime());
      identityInputPorts.put(deviceId, target);
      Runnable closer = () -> closeIdentityInputPort(deviceId);
      identityPortClosers.put(deviceId, closer);
      ui.postDelayed(closer, IDENTITY_PORT_HOLD_MS);
      probeStatus(deviceId, "sent",
          "Consulta SysEx de identidade (somente leitura) enviada. Aguardando resposta.");
    } catch (IOException | RuntimeException error) {
      try { target.close(); } catch (IOException ignored) { }
      probeStatus(deviceId, "error", "Falha ao enviar consulta: " + safeMessage(error));
    }
  }

  private static String safeMessage(Throwable error) {
    String message = error == null ? "" : error.getMessage();
    return message == null || message.trim().isEmpty() ? "erro MIDI" : message;
  }

  private void closeIdentityInputPort(int deviceId) {
    Runnable closer = identityPortClosers.remove(deviceId);
    if (closer != null) ui.removeCallbacks(closer);
    MidiInputPort port = identityInputPorts.remove(deviceId);
    if (port != null) {
      try { port.close(); } catch (IOException ignored) { }
    }
  }

  private static boolean isStockIdentityReply(byte[] message) {
    // Exact framing observed from the factory V016 emulator after the documented identity query.
    return message != null && message.length == 41
        && (message[0] & 255) == 0xF0
        && (message[1] & 255) == 0x00
        && (message[2] & 255) == 0x32
        && (message[3] & 255) == 0x45
        && (message[4] & 255) == 0x58
        && (message[5] & 255) == 0x01
        && (message[6] & 255) == 0x00
        && (message[7] & 255) == 0x40
        && (message[message.length - 1] & 255) == 0xF7;
  }

  private void publishSysEx(int deviceId, int portIndex, byte[] message) {
    // Do not mistake unrelated device SysEx traffic for the identity response.
    if (!isStockIdentityReply(message)) return;
    JSONArray data = new JSONArray();
    for (byte value : message) data.put(value & 255);
    js("window.__padStageIdentityReply&&window.__padStageIdentityReply(" +
        deviceId + "," + portIndex + "," + data + ")");
    closeIdentityInputPort(deviceId);
  }

  private void probeStatus(int deviceId, String state, String detail) {
    js("window.__padStageProbeStatus&&window.__padStageProbeStatus(" +
        deviceId + "," + JSONObject.quote(state) + "," + JSONObject.quote(detail) + ")");
  }

  private void announce() {
    JSONArray devices = new JSONArray();
    for (MidiDevice d : open.values()) {
      MidiDeviceInfo info = d.getInfo();
      JSONObject item = new JSONObject();
      JSONArray inputNames = new JSONArray();
      JSONArray outputNames = new JSONArray();
      try {
        for (MidiDeviceInfo.PortInfo port : info.getPorts()) {
          if (port.getType() == MidiDeviceInfo.PortInfo.TYPE_INPUT) inputNames.put(port.getName());
          else outputNames.put(port.getName());
        }
        item.put("id", info.getId());
        item.put("name", deviceName(info));
        item.put("outputPorts", info.getOutputPortCount());
        item.put("inputPorts", info.getInputPortCount());
        item.put("inputPortNames", inputNames);
        item.put("outputPortNames", outputNames);
        item.put("manufacturer", property(info, MidiDeviceInfo.PROPERTY_MANUFACTURER));
        item.put("product", property(info, MidiDeviceInfo.PROPERTY_PRODUCT));
        item.put("version", property(info, MidiDeviceInfo.PROPERTY_VERSION));
        item.put("usb", info.getType() == MidiDeviceInfo.TYPE_USB);
        item.put("smk37ProCandidate", isSmk37Pro(info));
        devices.put(item);
      } catch (org.json.JSONException ignored) { }
    }
    String payload = devices.toString();
    js("window.__padStageLcdDevices&&__padStageLcdDevices(" + payload + ")");
    js("window.__devices&&__devices(" + payload + ")");
  }

  private void js(String code) { ui.post(() -> web.evaluateJavascript(code, null)); }
  private void close(Closeable c) { try { if (c != null) c.close(); } catch (IOException ignored) {} }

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
    @JavascriptInterface public void probeStockIdentity(int deviceId) {
      ui.post(() -> sendStockIdentityQuery(deviceId));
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
    for (Integer id : new ArrayList<>(identityInputPorts.keySet())) closeIdentityInputPort(id);
    for (MidiDevice d : open.values()) close(d);
    open.clear();
    web.destroy();
    super.onDestroy();
  }
}
