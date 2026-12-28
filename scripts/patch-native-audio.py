from pathlib import Path

engine = Path("app/src/main/java/com/padstage/app/PadAudioEngine.java")
source = engine.read_text()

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
