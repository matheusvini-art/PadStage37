from pathlib import Path

engine = Path("app/src/main/java/com/padstage/app/PadAudioEngine.java")
source = engine.read_text()

# Prevent chord peaks from driving the synthesizer into audible saturation.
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
                float targetGain = inputPeak > .88f ? (.88f / inputPeak) : 1f;
                // Fast attack and smooth release preserve transients without hard clipping.
                if (targetGain < limiterGain) limiterGain += (targetGain - limiterGain) * .35f;
                else limiterGain += (targetGain - limiterGain) * .0015f;
                float outL = Math.max(-.98f, Math.min(.98f, preL * limiterGain));
                float outR = Math.max(-.98f, Math.min(.98f, preR * limiterGain));"""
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
native.write_text(source)

print("Native audio routing hardening applied.")
