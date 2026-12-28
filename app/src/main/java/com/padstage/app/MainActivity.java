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
  private WebView web;
  private MidiManager midi;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final Map<Integer, MidiDevice> open = new HashMap<>();
  private final Map<Integer, List<MidiInputPort>> lcdPorts = new HashMap<>();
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
        closePorts(lcdPorts.remove(d.getId()));
        close(open.remove(d.getId()));
        announce();
      }
    }, ui);
    web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
  }

  private static String deviceName(MidiDeviceInfo info) {
    String name = info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME);
    return name == null ? "Dispositivo MIDI" : name;
  }

  private static boolean isSmk37(MidiDeviceInfo info) {
    String name = deviceName(info).toUpperCase(Locale.ROOT);
    String manufacturer = info.getProperties().getString(MidiDeviceInfo.PROPERTY_MANUFACTURER);
    String product = info.getProperties().getString(MidiDeviceInfo.PROPERTY_PRODUCT);
    String identity = name + " " + (manufacturer == null ? "" : manufacturer) +
        " " + (product == null ? "" : product);
    identity = identity.toUpperCase(Locale.ROOT);
    return identity.contains("SMK") || identity.contains("M-VAVE") || identity.contains("MVAVE");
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

      // Android output ports receive MIDI emitted by the keyboard.
      for (int i = 0; i < info.getOutputPortCount(); i++) {
        final int portIndex = i;
        MidiOutputPort port = device.openOutputPort(i);
        if (port != null) port.connect(new MidiReceiver() {
          private int status, first = -1;
          @Override public void onSend(byte[] msg, int off, int count, long time) {
            for (int k = off; k < off + count; k++) {
              int x = msg[k] & 255;
              if (x >= 248) continue;
              if (x >= 128) { status = x < 240 ? x : 0; first = -1; continue; }
              if (status == 0) continue;
              int type = status & 240;
              if (type == 192 || type == 208) continue;
              if (first < 0) { first = x; continue; }
              // CC118/channel 16 is reserved for the PadStage LCD firmware acknowledgement.
              // Consume it here so it cannot be mistaken for a musical MIDI controller.
              if (isSmk37(info) && type == 0xB0 && (status & 15) == 15 && first == 118) {
                js("window.__padStageLcdAck&&window.__padStageLcdAck(" + x + ")");
                first = -1;
                continue;
              }
              js("window.__midi&&__midi(" + info.getId() + "," + portIndex +
                  ",[" + status + "," + first + "," + x + "])");
              first = -1;
            }
          }
        });
      }

      // Only expose the LCD command to a device identified as an M-VAVE SMK-37.
      // Other connected MIDI instruments never receive the reserved CC.
      if (isSmk37(info) && info.getInputPortCount() > 0) {
        List<MidiInputPort> ports = new ArrayList<>();
        for (int i = 0; i < info.getInputPortCount(); i++) {
          MidiInputPort port = device.openInputPort(i);
          if (port != null) ports.add(port);
        }
        if (!ports.isEmpty()) lcdPorts.put(info.getId(), ports);
      }
      announce();
    }, ui);
  }

  private void announce() {
    JSONArray devices = new JSONArray();
    for (MidiDevice d : open.values()) {
      MidiDeviceInfo info = d.getInfo();
      JSONObject item = new JSONObject();
      try {
        item.put("id", info.getId());
        item.put("name", deviceName(info));
        item.put("outputPorts", info.getOutputPortCount());
        item.put("inputPorts", info.getInputPortCount());
        item.put("manufacturer", info.getProperties().getString(MidiDeviceInfo.PROPERTY_MANUFACTURER));
        item.put("version", info.getProperties().getString(MidiDeviceInfo.PROPERTY_VERSION));
        devices.put(item);
      } catch (org.json.JSONException ignored) { }
    }
    js("window.__devices&&__devices(" + devices + ")");
    js("window.__padStageLcdPorts&&window.__padStageLcdPorts(" + lcdPorts.size() + ")");
  }

  private void sendLcdAnimation(int mode) {
    final int value = mode < 0 ? 127 : Math.max(0, Math.min(4, mode));
    final byte[] command = new byte[] {(byte) 0xBF, (byte) 119, (byte) value};
    int sent = 0;
    for (List<MidiInputPort> ports : lcdPorts.values()) {
      for (MidiInputPort port : ports) {
        try {
          port.send(command, 0, command.length, System.nanoTime() / 1000L);
          sent++;
        } catch (IOException | IllegalStateException ignored) { }
      }
    }
    js("window.__padStageLcdResult&&window.__padStageLcdResult(" + sent + "," + value + ")");
  }

  private void js(String code) { ui.post(() -> web.evaluateJavascript(code, null)); }
  private void close(Closeable c) { try { if (c != null) c.close(); } catch (IOException ignored) {} }
  private void closePorts(List<MidiInputPort> ports) {
    if (ports != null) for (MidiInputPort port : ports) close(port);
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
    @JavascriptInterface public void sendLcdAnimation(int mode) {
      ui.post(() -> MainActivity.this.sendLcdAnimation(mode));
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
    for (List<MidiInputPort> ports : lcdPorts.values()) closePorts(ports);
    lcdPorts.clear();
    for (MidiDevice d : open.values()) close(d);
    web.destroy();
    super.onDestroy();
  }
}
