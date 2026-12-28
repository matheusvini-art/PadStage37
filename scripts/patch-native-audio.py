from pathlib import Path

engine = Path("app/src/main/java/com/padstage/app/PadAudioEngine.java")
source = engine.read_text()

# Keep independent headroom for sustained keyboard layers and one-shot pads.
# The old shared 64-voice ceiling allowed a four-layer chord to consume the
# entire pool; the next drum hit could then steal a sustained keyboard voice.
voice_limit = "    private static final int MAX_VOICES = 64;"
voice_limit_new = """    private static final int MAX_VOICES = 96;
    private static final int MAX_KEY_VOICES = 64;
    private static final int MAX_PAD_VOICES = 32;"""
if voice_limit in source:
    source = source.replace(voice_limit, voice_limit_new, 1)
elif "private static final int MAX_VOICES = 96;" not in source:
    raise SystemExit("Voice limit anchor not found")

old_add_voice = """    private void addVoice(Voice v) {
        if (voices.size() >= MAX_VOICES) {
            voiceSteals++;
            int oldest = 0; float age = -1;
            for (int i = 0; i < voices.size(); i++) if (voices.get(i).age > age) { age = voices.get(i).age; oldest = i; }
            voices.remove(oldest);
        }
        voices.add(v);
    }"""
new_add_voice = """    private void addVoice(Voice v) {
        int familyVoices = 0;
        for (Voice current : voices) if (current.isPad == v.isPad) familyVoices++;
        int familyLimit = v.isPad ? MAX_PAD_VOICES : MAX_KEY_VOICES;
        if (familyVoices >= familyLimit || voices.size() >= MAX_VOICES) {
            int victim = -1;
            // Release tails first, then the oldest voice of the same family.
            for (int pass = 0; pass < 2 && victim < 0; pass++) {
                float oldestAge = -1f;
                for (int i = 0; i < voices.size(); i++) {
                    Voice current = voices.get(i);
                    if (current.isPad != v.isPad) continue;
                    if (pass == 0 && current.releaseAt < 0f) continue;
                    if (current.age > oldestAge) { oldestAge = current.age; victim = i; }
                }
            }
            // Defensive fallback for an unexpected global-cap condition.
            if (victim < 0) {
                float oldestAge = -1f;
                for (int i = 0; i < voices.size(); i++) {
                    if (voices.get(i).age > oldestAge) { oldestAge = voices.get(i).age; victim = i; }
                }
            }
            if (victim >= 0) {
                voices.remove(victim);
                voiceSteals++;
            }
        }
        voices.add(v);
    }"""
if old_add_voice in source:
    source = source.replace(old_add_voice, new_add_voice, 1)
elif new_add_voice not in source:
    raise SystemExit("addVoice implementation anchor not found")

voice_anchor = "Voice v = Voice.instrument(voiceId, freq, d[0], vel * .24f, bright);"
voice_replacement = "Voice v = Voice.instrument(voiceId, freq, d[0], vel * .24f, bright);"
if voice_anchor not in source:
    raise SystemExit("MIDI voice amplitude anchor not found")
# Keep the original instrument level; the output limiter below handles summed voices.

limiter_field = "    private volatile float meterPeak;\n"
if limiter_field in source and "private float limiterGain = 1f;" not in source:
    source = source.replace(limiter_field, limiter_field + "    private float limiterGain = 1f;\n", 1)
elif "private float limiterGain = 1f;" not in source:
    raise SystemExit("Audio limiter field anchor not found")

old_output = """                float outL = (float) Math.tanh(wetL * master * .92f);
                float outR = (float) Math.tanh(wetR * master * .92f);"""
new_output = """                float preL = wetL * master;
                float preR = wetR * master;
                float inputPeak = Math.max(Math.abs(preL), Math.abs(preR));
                float targetGain = inputPeak > .84f ? (.84f / inputPeak) : 1f;
                // Instant attack avoids a clipped first transient; slow per-sample release avoids pumping.
                if (targetGain < limiterGain) limiterGain = targetGain;
                else limiterGain += (1f - limiterGain) * .00015f;
                float outL = preL * limiterGain;
                float outR = preR * limiterGain;"""
if old_output in source:
    source = source.replace(old_output, new_output, 1)
elif "float inputPeak = Math.max(Math.abs(preL), Math.abs(preR));" not in source:
    raise SystemExit("Output saturation stage anchor not found")
engine.write_text(source)

old_usage = ".setUsage(AudioAttributes.USAGE_GAME)"
new_usage = ".setUsage(AudioAttributes.USAGE_MEDIA)"
if old_usage in source:
    source = source.replace(old_usage, new_usage, 1)
elif new_usage not in source:
    raise SystemExit("AudioAttributes usage anchor not found")

old_performance = """                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY);"""
new_performance = """                    .setTransferMode(AudioTrack.MODE_STREAM);
            if (android.os.Build.VERSION.SDK_INT >= 26) {
                builder.setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY);
            }"""
if old_performance in source:
    source = source.replace(old_performance, new_performance, 1)
elif "if (android.os.Build.VERSION.SDK_INT >= 26)" not in source:
    raise SystemExit("AudioTrack performance mode anchor not found")
engine.write_text(source)

native = Path("native-audio.js")
source = native.read_text()
old_route = """  }else{
    nativeOutputStatus(id<0?'Áudio no alto-falante':'Áudio direcionado para '+e.target.selectedOptions[0].text);
  }
};"""
new_route = """  }else{
    nativeOutputStatus(id<0?'Áudio no alto-falante':'Verificando saída selecionada…');
    setTimeout(()=>{
      try{
        const routed=Android.routedOutput();
        const devices=JSON.parse(Android.outputDevices()||'[]');
        const actual=devices.find(device=>Number(device.id)===Number(routed));
        const confirmed=id<0?!!(actual&&actual.speaker):Number(routed)===id;
        nativeOutputStatus(confirmed
          ?'Saída confirmada: '+(actual?.name||'dispositivo de áudio')
          :'Android ainda não confirmou a rota solicitada; confira o diagnóstico de áudio.');
      }catch(_){nativeOutputStatus('Não foi possível confirmar a rota efetiva do áudio.')}
    },650);
  }
};"""
if old_route in source:
    source = source.replace(old_route, new_route, 1)
elif "Android ainda não confirmou a rota solicitada" not in source:
    raise SystemExit("Native output selector anchor not found")
init_anchor = """};
 
const originalSetMix=setMix;"""
init_replacement = """};
$('start').onclick=init;

const originalSetMix=setMix;"""
if init_anchor in source:
    source = source.replace(init_anchor, init_replacement, 1)
elif "$('start').onclick=init;" not in source:
    raise SystemExit("Native init wrapper anchor not found")
native.write_text(source)

print("Native audio routing hardening applied.")
