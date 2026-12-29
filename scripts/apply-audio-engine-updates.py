#!/usr/bin/env python3
"""Apply the PadStage 37 v17 native MIDI/audio path after Android source reconstruction."""
from pathlib import Path

ROOT = Path.cwd()

def replace(path, old, new, label):
    p = ROOT / path
    s = p.read_text(encoding="utf-8")
    if new in s:
        return
    if s.count(old) != 1:
        raise SystemExit(f"{label}: expected one source anchor, found {s.count(old)}")
    p.write_text(s.replace(old, new, 1), encoding="utf-8")

def insert_before(path, anchor, value, label):
    p = ROOT / path
    s = p.read_text(encoding="utf-8")
    if value.strip() in s:
        return
    if s.count(anchor) != 1:
        # The reconstructed v10 Activity uses its RAM-aware DeviceMidiReceiver,
        # not the older handleDeviceSysEx insertion point. The v20 Activity is
        # restored after legacy patches and contains its own native MIDI path.
        if label == "native MIDI dispatch helper" and "DeviceMidiReceiver" in s:
            print("Skipped obsolete v17 MIDI dispatcher: DeviceMidiReceiver is already the active input path.")
            return
        raise SystemExit(f"{label}: expected one insertion anchor, found {s.count(anchor)}")
    p.write_text(s.replace(anchor, value + "\n" + anchor, 1), encoding="utf-8")

E = "app/src/main/java/com/padstage/app/PadAudioEngine.java"
A = "app/src/main/java/com/padstage/app/MainActivity.java"

replace(E,
"import java.util.ArrayList;\nimport java.util.Arrays;\nimport java.util.concurrent.ConcurrentHashMap;",
"import java.util.ArrayDeque;\nimport java.util.ArrayList;\nimport java.util.Arrays;\nimport java.util.HashMap;\nimport java.util.HashSet;\nimport java.util.Map;\nimport java.util.Set;\nimport java.util.concurrent.ConcurrentHashMap;\nimport java.util.concurrent.atomic.AtomicInteger;",
"audio imports")

replace(E,
"    private volatile int activeVoices;\n\n    PadAudioEngine(Listener listener)",
"""    private volatile int activeVoices;
    private static final AtomicInteger MIDI_VOICE_IDS = new AtomicInteger(1000000);
    private final Object midiStateLock = new Object();
    private final Map<Long, ArrayDeque<Integer>> midiHeldVoices = new HashMap<>();
    private final Map<Long, ArrayDeque<Integer>> midiSustainedVoices = new HashMap<>();
    private final Set<Long> midiSustainChannels = new HashSet<>();
    private volatile MidiPerformanceConfig midiPerformanceConfig;

    PadAudioEngine(Listener listener)""",
"MIDI state fields")

old_note = """    void noteOn(int voiceId, int midiNote, float velocity, String layersJson, float brightness) {
        final float vel = clamp(velocity, 0f, 1f);
        final float bright = clamp(brightness, 0f, 1f);
        final ArrayList<int[]> layerData = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(layersJson == null ? "[]" : layersJson);
            for (int i = 0; i < Math.min(4, a.length()); i++) {
                JSONObject o = a.getJSONObject(i);
                int timbre = timbreId(o.optString("t", "Piano"));
                float volume = clamp((float) o.optDouble("v", i == 0 ? 1 : 0), 0f, 1.5f);
                layerData.add(new int[]{timbre, Float.floatToIntBits(volume)});
            }
        } catch (Exception e) { Log.w(TAG, "Bad layer description", e); }
        final float freq = (float) (440.0 * Math.pow(2.0, (midiNote - 69) / 12.0));
        commands.add(() -> {
            removeVoicesForId(voiceId);
            for (int i = 0; i < layerData.size(); i++) {
                int[] d = layerData.get(i);
                float volume = Float.intBitsToFloat(d[1]);
                if (volume <= .001f) continue;
                Voice v = Voice.instrument(voiceId, freq, d[0], vel * .24f, bright);
                v.midiNote = midiNote;
                v.layer = i; v.bendRatio = globalBendRatio; v.pressure = aftertouch;
                addVoice(v);
            }
        });
    }
"""
new_note = """    void noteOn(int voiceId, int midiNote, float velocity, String layersJson, float brightness) {
        final int[] timbres = new int[4];
        final boolean[] enabled = new boolean[4];
        try {
            JSONArray a = new JSONArray(layersJson == null ? "[]" : layersJson);
            for (int i = 0; i < Math.min(4, a.length()); i++) {
                JSONObject o = a.getJSONObject(i);
                timbres[i] = timbreId(o.optString("t", "Piano"));
                float volume = clamp((float) o.optDouble("v", i == 0 ? 1 : 0), 0f, 1.5f);
                enabled[i] = volume > .001f;
            }
        } catch (Exception e) { Log.w(TAG, "Bad layer description", e); }
        enqueueInstrumentLayers(voiceId, midiNote, velocity, brightness, timbres, enabled, new float[4], new boolean[4]);
    }

    private void enqueueInstrumentLayers(int voiceId, int midiNote, float velocity, float brightness,
                                         int[] timbres, boolean[] enabled, float[] volumeOverrides, boolean[] useVolumeOverride) {
        final float vel = clamp(velocity, 0f, 1f);
        final float velocityBrightness = clamp(brightness * (.58f + .42f * (float) Math.sqrt(vel)), 0f, 1f);
        final float freq = (float) (440.0 * Math.pow(2.0, (midiNote - 69) / 12.0));
        final int[] layerTimbres = timbres.clone();
        final boolean[] activeLayers = enabled.clone();
        final float[] layerGainValues = volumeOverrides.clone();
        final boolean[] layerGainOverrides = useVolumeOverride.clone();
        commands.add(() -> {
            removeVoicesForId(voiceId);
            for (int i = 0; i < Math.min(4, activeLayers.length); i++) {
                if (!activeLayers[i]) continue;
                int timbre = layerTimbres[i];
                float attack = timbre == 3
                        ? Math.max(.08f, .32f - .20f * (float) Math.sqrt(vel))
                        : .0025f + (1f - vel) * .0085f;
                Voice v = Voice.instrument(voiceId, freq, timbre, vel * .24f, velocityBrightness, attack, 0f);
                v.midiNote = midiNote;
                v.layer = i;
                v.layerGain = layerGainValues[i];
                v.layerGainOverride = layerGainOverrides[i];
                v.bendRatio = globalBendRatio;
                v.pressure = aftertouch;
                addVoice(v);
            }
        });
    }

    /** Called when configuration changes, never from the per-note real-time path. */
    void setMidiPerformanceConfig(String json) {
        try {
            JSONObject root = new JSONObject(json == null ? "{}" : json);
            int[] timbres = new int[4];
            float[] volumes = new float[4];
            JSONArray layerArray = root.optJSONArray("layers");
            for (int i = 0; i < 4; i++) {
                JSONObject layer = layerArray != null && i < layerArray.length() ? layerArray.optJSONObject(i) : null;
                timbres[i] = timbreId(layer == null ? "Piano" : layer.optString("t", "Piano"));
                volumes[i] = clamp((float) (layer == null ? (i == 0 ? 1 : 0) : layer.optDouble("v", i == 0 ? 1 : 0)), 0f, 1.5f);
            }
            ArrayList<MidiPad> pads = new ArrayList<>();
            JSONArray padArray = root.optJSONArray("pads");
            if (padArray != null) for (int i = 0; i < Math.min(16, padArray.length()); i++) {
                JSONObject p = padArray.optJSONObject(i);
                if (p == null) continue;
                int note = p.optInt("note", -1);
                if (note < 0 || note > 127) continue;
                pads.add(new MidiPad(i, note, Math.max(0, Math.min(7, p.optInt("sound", 0))),
                        clamp((float) p.optDouble("volume", 1f), 0f, 1.5f),
                        clamp((float) p.optDouble("pitch", 1f), .25f, 4f),
                        clamp((float) p.optDouble("pan", 0f), -1f, 1f),
                        clamp((float) p.optDouble("low", 0f), -12f, 12f),
                        clamp((float) p.optDouble("high", 0f), -12f, 12f), p.optString("sample", "")));
            }
            midiPerformanceConfig = new MidiPerformanceConfig(timbres, volumes, pads,
                    clamp((float) root.optDouble("brightness", 1f), 0f, 1f),
                    clamp((float) root.optDouble("curve", 1f), .4f, 2.5f),
                    Math.max(-24, Math.min(24, root.optInt("transpose", 0))),
                    Math.max(-3, Math.min(3, root.optInt("octave", 0))),
                    Math.max(24, Math.min(96, root.optInt("splitNote", 48))),
                    root.optBoolean("split", true), root.optBoolean("channel10", false),
                    root.optBoolean("fixedPads", false));
        } catch (Exception e) {
            Log.w(TAG, "Invalid MIDI performance configuration", e);
            midiPerformanceConfig = null;
        }
    }

    boolean hasMidiPerformanceConfig() { return midiPerformanceConfig != null; }

    /** Returns -2 when not ready, -1 for an instrument note, or the mapped pad index. */
    int midiNoteOn(int deviceId, int channel, int note, int velocity) {
        MidiPerformanceConfig config = midiPerformanceConfig;
        if (config == null || !running) return -2;
        int safeNote = Math.max(0, Math.min(127, note));
        int safeVelocity = Math.max(0, Math.min(127, velocity));
        long noteKey = midiNoteKey(deviceId, channel, safeNote);
        for (MidiPad pad : config.pads) {
            if (pad.note != safeNote || (config.channel10 && channel != 9)) continue;
            synchronized (midiStateLock) {
                midiHeldVoices.computeIfAbsent(noteKey, ignored -> new ArrayDeque<>()).addLast(0);
            }
            float padVelocity = config.fixedPads ? 1f : safeVelocity / 127f;
            boolean samplePlayed = !pad.sample.isEmpty() && playSample(pad.sample, pad.volume * padVelocity, pad.pitch, pad.pan);
            if (!samplePlayed) playPad(pad.sound, pad.pitch, padVelocity, pad.volume, pad.pan, pad.low, pad.high, 0);
            return pad.index;
        }

        float shapedVelocity = (float) Math.pow(safeVelocity / 127f, config.velocityCurve);
        int transposedNote = Math.max(0, Math.min(127, safeNote + config.transpose + 12 * config.octave));
        int[] noteTimbres = config.timbres.clone();
        boolean[] enabled = new boolean[4];
        float[] layerGainOverrides = new float[4];
        boolean[] useLayerGainOverride = new boolean[4];
        for (int i = 0; i < 4; i++) enabled[i] = config.layerVolumes[i] > .001f;
        if (config.split && transposedNote < config.splitNote) {
            noteTimbres[0] = 5;
            enabled[0] = true;
            layerGainOverrides[0] = Math.max(config.layerVolumes[0], .75f);
            useLayerGainOverride[0] = true;
            for (int i = 1; i < 4; i++) enabled[i] = false;
        }
        int voiceId = MIDI_VOICE_IDS.getAndIncrement();
        synchronized (midiStateLock) {
            midiHeldVoices.computeIfAbsent(noteKey, ignored -> new ArrayDeque<>()).addLast(voiceId);
        }
        enqueueInstrumentLayers(voiceId, transposedNote, shapedVelocity, config.brightness,
                noteTimbres, enabled, layerGainOverrides, useLayerGainOverride);
        return -1;
    }

    void midiNoteOff(int deviceId, int channel, int note) {
        int voiceId;
        long noteKey = midiNoteKey(deviceId, channel, note);
        long channelKey = midiChannelKey(deviceId, channel);
        synchronized (midiStateLock) {
            ArrayDeque<Integer> stack = midiHeldVoices.get(noteKey);
            if (stack == null || stack.isEmpty()) return;
            voiceId = stack.removeLast();
            if (stack.isEmpty()) midiHeldVoices.remove(noteKey);
            if (voiceId > 0 && midiSustainChannels.contains(channelKey)) {
                midiSustainedVoices.computeIfAbsent(channelKey, ignored -> new ArrayDeque<>()).addLast(voiceId);
                voiceId = 0;
            }
        }
        if (voiceId > 0) noteOff(voiceId, .4f);
    }

    void midiSustain(int deviceId, int channel, boolean enabled) {
        long key = midiChannelKey(deviceId, channel);
        ArrayDeque<Integer> release = null;
        synchronized (midiStateLock) {
            if (enabled) midiSustainChannels.add(key);
            else {
                midiSustainChannels.remove(key);
                release = midiSustainedVoices.remove(key);
            }
        }
        if (release != null) for (Integer id : release) if (id != null && id > 0) noteOff(id, .4f);
    }

    void releaseMidiDevice(int deviceId) {
        ArrayList<Integer> release = new ArrayList<>();
        long prefix = deviceId & 0xffffffffL;
        synchronized (midiStateLock) {
            midiHeldVoices.entrySet().removeIf(entry -> {
                if ((entry.getKey() >>> 32) != prefix) return false;
                for (Integer id : entry.getValue()) if (id != null && id > 0) release.add(id);
                return true;
            });
            midiSustainedVoices.entrySet().removeIf(entry -> {
                if ((entry.getKey() >>> 8) != prefix) return false;
                for (Integer id : entry.getValue()) if (id != null && id > 0) release.add(id);
                return true;
            });
            midiSustainChannels.removeIf(key -> (key >>> 8) == prefix);
        }
        for (Integer id : release) noteOff(id, .06f);
    }

    private static long midiNoteKey(int deviceId, int channel, int note) {
        return ((deviceId & 0xffffffffL) << 32) | ((long) (channel & 0x0f) << 8) | (note & 0x7f);
    }
    private static long midiChannelKey(int deviceId, int channel) {
        return ((deviceId & 0xffffffffL) << 8) | (channel & 0x0f);
    }
"""
replace(E, old_note, new_note, "native note engine")

insert_before(E, "    private static final class Sample {", """    private static final class MidiPerformanceConfig {
        final int[] timbres;
        final float[] layerVolumes;
        final ArrayList<MidiPad> pads;
        final float brightness, velocityCurve;
        final int transpose, octave, splitNote;
        final boolean split, channel10, fixedPads;
        MidiPerformanceConfig(int[] timbres, float[] layerVolumes, ArrayList<MidiPad> pads,
                              float brightness, float velocityCurve, int transpose, int octave,
                              int splitNote, boolean split, boolean channel10, boolean fixedPads) {
            this.timbres = timbres.clone(); this.layerVolumes = layerVolumes.clone();
            this.pads = new ArrayList<>(pads); this.brightness = brightness;
            this.velocityCurve = velocityCurve; this.transpose = transpose; this.octave = octave;
            this.splitNote = splitNote; this.split = split; this.channel10 = channel10; this.fixedPads = fixedPads;
        }
    }
    private static final class MidiPad {
        final int index, note, sound;
        final float volume, pitch, pan, low, high;
        final String sample;
        MidiPad(int index, int note, int sound, float volume, float pitch, float pan,
                float low, float high, String sample) {
            this.index = index; this.note = note; this.sound = sound; this.volume = volume;
            this.pitch = pitch; this.pan = pan; this.low = low; this.high = high;
            this.sample = sample == null ? "" : sample.replaceAll("[^A-Za-z0-9_-]", "_");
        }
    }

""", "MIDI config data types")

replace(E,
"                    if (v.layer >= 0 && v.layer < faders.length) sample *= faders[v.layer];",
"                    if (v.layer >= 0 && v.layer < faders.length) sample *= v.layerGainOverride ? v.layerGain : faders[v.layer];",
"per-voice split gain")

replace(E,
"        float frequency, endFrequency, amplitude, pan, pitch, bright;",
"        float frequency, endFrequency, amplitude, pan, pitch, bright, layerGain = 1f;\n        boolean layerGainOverride;",
"voice layer gain state")

replace(E,
"    void stopAll() { commands.add(() -> { for (Voice v : voices) { v.releaseAt = v.age; v.releaseSeconds = .035f; } }); }",
"""    void stopAll() {
        synchronized (midiStateLock) { midiHeldVoices.clear(); midiSustainedVoices.clear(); midiSustainChannels.clear(); }
        commands.add(() -> { for (Voice v : voices) { v.releaseAt = v.age; v.releaseSeconds = .035f; } });
    }""",
"clear MIDI state on panic")

replace(A,
"    private boolean pageReady;\n    private AudioDeviceCallback audioCallback;",
"    private boolean pageReady;\n    private volatile boolean midiLearnPending;\n    private AudioDeviceCallback audioCallback;",
"MIDI Learn state")

replace(A,
'                                js("window.__midi&&__midi([" + status + "," + d1 + "," + d2 + "])");',
"                                dispatchMidiMessage(info.getId(), status, d1, d2);",
"native MIDI event interception")

insert_before(A, "    private void handleDeviceSysEx(int deviceId, byte[] frame) {", """    private void dispatchMidiMessage(int deviceId, int status, int data1, int data2) {
        int type = status & 0xF0;
        int channel = status & 0x0F;
        int note = data1 & 0x7F;
        int value = data2 & 0x7F;
        boolean ready = audioEngine != null && audioEngine.isRunning() && audioEngine.hasMidiPerformanceConfig();

        // MIDI Learn consumes only Note On. Existing held notes still receive Note Off.
        boolean learningNote = midiLearnPending && type == 0x90 && value > 0;
        if (learningNote || !ready) {
            js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            return;
        }
        if (type == 0x90 && value > 0) {
            int route = audioEngine.midiNoteOn(deviceId, channel, note, value);
            if (route == -2) {
                js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            } else if (route >= 0) {
                js("window.__nativeMidiPadHit&&__nativeMidiPadHit(" + route + ")");
            } else {
                js("window.__padStageVirtualKey&&__padStageVirtualKey(" + note + ", 'midi-" + channel + "', true)");
            }
            return;
        }
        if (type == 0x80 || (type == 0x90 && value == 0)) {
            audioEngine.midiNoteOff(deviceId, channel, note);
            js("window.__padStageVirtualKey&&__padStageVirtualKey(" + note + ", 'midi-" + channel + "', false)");
            return;
        }
        if (type == 0xB0 && note == 64) {
            audioEngine.midiSustain(deviceId, channel, value >= 64);
            js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            return;
        }
        if (type == 0xE0) {
            int bend14 = ((value << 7) | note) - 8192;
            audioEngine.pitchBend((bend14 / 8192f) * 2f);
            return;
        }
        if (type == 0xD0) { audioEngine.aftertouch(note / 127f); return; }
        if (type == 0xA0) { audioEngine.polyAftertouch(note, value / 127f); return; }
        js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
    }

""", "native MIDI dispatch helper")

replace(A,
"        if (audioEngine != null) audioEngine.stopAll();\n        announceMidiDevices();",
"        if (audioEngine != null) audioEngine.releaseMidiDevice(id);\n        announceMidiDevices();",
"release notes from disconnected MIDI device")

replace(A,
'        @JavascriptInterface public void setMix(String json) { if (audioEngine != null) audioEngine.setMix(json); }',
"""        @JavascriptInterface public void setMix(String json) { if (audioEngine != null) audioEngine.setMix(json); }
        @JavascriptInterface public void setMidiPerformanceConfig(String json) {
            if (audioEngine != null) audioEngine.setMidiPerformanceConfig(json);
        }
        @JavascriptInterface public void setMidiLearnPending(boolean pending) { midiLearnPending = pending; }""",
"native MIDI bridge methods")

N = "native-audio.js"
replace(N,
"""window.__nativeMixSync=()=>{
  if(!nativeActive||!window.Android)return;
  try{Android.setMix(JSON.stringify(nativeMixData()))}catch(e){window.__audioError?.('Falha ao atualizar o mixer nativo: '+e.message)}
};""",
"""window.__nativeMixSync=()=>{
  if(!nativeActive||!window.Android)return;
  try{Android.setMix(JSON.stringify(nativeMixData()))}catch(e){window.__audioError?.('Falha ao atualizar o mixer nativo: '+e.message)}
};

window.__nativeMidiConfigSync=()=>{
  if(!nativeActive||!window.Android?.setMidiPerformanceConfig)return;
  try{
    const opt=typeof O==='function'?O():{};
    const activeLayers=typeof layers==='function'?layers():[];
    const config={
      brightness:S.bright??1,curve:opt.curve??1,transpose:opt.trans??0,octave:opt.oct??0,
      split:opt.split!==false,splitNote:opt.splitNote??48,channel10:!!S.ch10,fixedPads:!!opt.fixed,
      layers:activeLayers.slice(0,4).map(l=>({t:timbreNames.has(l.t)?l.t:'Piano',v:Number(l.v)||0})),
      pads:(S.pads||[]).slice(0,16).map((p,i)=>({
        index:i,note:Number.isInteger(+p.note)?+p.note:-1,sound:soundIds[p.sound]??0,
        volume:Number(p.vol??1),pitch:Number(p.pitch??1),pan:Number(p.pan||0),
        low:Number(p.lo||0),high:Number(p.hi||0),sample:p.sample?String(p.sample):''
      }))
    };
    Android.setMidiPerformanceConfig(JSON.stringify(config));
  }catch(e){window.__audioError?.('Falha ao sincronizar a configuração MIDI nativa: '+e.message)}
};""",
"native MIDI config synchronization")

replace(N,
"  window.__nativeMixSync();\n  await loadSamplesToNative();",
"  window.__nativeMixSync();\n  await loadSamplesToNative();\n  window.__nativeMidiConfigSync();",
"sync after samples are loaded")

replace(N,
"setMix=(k,v)=>{originalSetMix(k,v);window.__nativeMixSync?.()};",
"setMix=(k,v)=>{originalSetMix(k,v);window.__nativeMixSync?.();window.__nativeMidiConfigSync?.()};",
"resync on fader/mix change")

F = "faders.js"
replace(F,
"sel.onchange=()=>{$('panic').click();layers()[n-1].t=sel.value;save()};",
"sel.onchange=()=>{$('panic').click();layers()[n-1].t=sel.value;save();window.__nativeMidiConfigSync?.()};",
"resync layer timbre change")
replace(F,
"const ch=el('input',{type:'checkbox'});ch.onchange=()=>{S.ch10=ch.checked;save()};",
"const ch=el('input',{type:'checkbox'});ch.onchange=()=>{S.ch10=ch.checked;save();window.__nativeMidiConfigSync?.()};",
"resync MIDI channel selection")

X = "extra.js"
replace(X,
"window.__nativeMixSync?.();\n if(lastSize!==o.size)",
"window.__nativeMixSync?.();window.__nativeMidiConfigSync?.();\n if(lastSize!==o.size)",
"resync expressive performance settings")

J = "app.js"
replace(J,
"const samples={}, held={};\nconst save=()=>store('state',S);",
"""const samples={}, held={};
const save=()=>store('state',S);
window.__syncNativeMidiLearn=()=>{
 if(window.Android?.setMidiLearnPending)Android.setMidiLearnPending(!!(learning&&target!==null));
};
window.__nativeMidiPadHit=index=>{
 const position=Number(index)-bank*8;
 const item=$('drums').children[position];
 if(item){item.classList.add('hit');setTimeout(()=>item.classList.remove('hit'),120)}
};""",
"native MIDI UI helpers")
replace(J,
"if(learning&&target!==null){S.pads[target].note=a;target=null;save();draw();return}",
"if(learning&&target!==null){S.pads[target].note=a;target=null;window.__syncNativeMidiLearn?.();save();draw();return}",
"clear native MIDI learn after mapping")
replace(J,
"b.onpointerdown=async()=>{await init();if(learning){target=i;draw()}else if(editing)open(i);else hit(i)};",
"b.onpointerdown=async()=>{await init();if(learning){target=i;window.__syncNativeMidiLearn?.();draw()}else if(editing)open(i);else hit(i)};",
"arm native MIDI Learn target")
replace(J,
"$('learn').onclick=()=>{learning=!learning;target=null;$('learn').classList.toggle('on',learning);draw()};",
"$('learn').onclick=()=>{learning=!learning;target=null;window.__syncNativeMidiLearn?.();$('learn').classList.toggle('on',learning);draw()};",
"sync MIDI Learn toggle")

R = "runtime.js"
replace(R,
"(() => {\n  const status = message =>",
"""(() => {
  const drawBeforeNativeMidiSync = draw;
  draw = (...args) => {
    const result = drawBeforeNativeMidiSync(...args);
    window.__nativeMixSync?.();
    window.__nativeMidiConfigSync?.();
    window.__syncNativeMidiLearn?.();
    return result;
  };
  const status = message =>""",
"wrap final redraw for state synchronization")

G = "app/build.gradle"
p = ROOT / G
s = p.read_text(encoding="utf-8").replace("versionCode 16", "versionCode 17", 1).replace("versionName '16.0'", "versionName '17.0'", 1)
p.write_text(s, encoding="utf-8")
print("PadStage 37 v17 native audio/MIDI performance update applied.")
