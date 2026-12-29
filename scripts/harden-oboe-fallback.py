#!/usr/bin/env python3
"""Ensure an Oboe stream failure exits the producer wait and enters AudioTrack fallback."""
from pathlib import Path

engine = Path("app/src/main/java/com/padstage/app/PadAudioEngine.java")
source = engine.read_text(encoding="utf-8")
old = """                while (running && oboeActive && !NativeAudioOutput.write(nativePcm)) {
                    LockSupport.parkNanos(100000L);
                }"""
new = """                while (running && oboeActive && NativeAudioOutput.isRunning()
                        && !NativeAudioOutput.write(nativePcm)) {
                    LockSupport.parkNanos(100000L);
                }
                if (running && oboeActive && !NativeAudioOutput.isRunning()) {
                    AudioDeviceInfo fallback = preferredDevice;
                    report("A stream Oboe foi encerrada; alternando para AudioTrack.");
                    start(fallback);
                    return;
                }"""
if new not in source:
    if source.count(old) != 1:
        raise SystemExit(f"Oboe producer wait anchor mismatch: {source.count(old)}")
    source = source.replace(old, new, 1)
    engine.write_text(source, encoding="utf-8")
print("Oboe producer now detects stream failure and switches to AudioTrack.")
