#!/usr/bin/env python3
"""Harden Oboe failure recovery and pass engine context to voice modulation DSP."""
from pathlib import Path

engine = Path("app/src/main/java/com/padstage/app/PadAudioEngine.java")
source = engine.read_text(encoding="utf-8")

# An Oboe stream failure must break the producer wait and enter AudioTrack fallback.
old_wait = """                while (running && oboeActive && !NativeAudioOutput.write(nativePcm)) {
                    LockSupport.parkNanos(100000L);
                }"""
new_wait = """                while (running && oboeActive && NativeAudioOutput.isRunning()
                        && !NativeAudioOutput.write(nativePcm)) {
                    LockSupport.parkNanos(100000L);
                }
                if (running && oboeActive && !NativeAudioOutput.isRunning()) {
                    AudioDeviceInfo fallback = preferredDevice;
                    report("A stream Oboe foi encerrada; alternando para AudioTrack.");
                    start(fallback);
                    return;
                }"""
if new_wait not in source:
    if source.count(old_wait) != 1:
        raise SystemExit(f"Oboe producer wait anchor mismatch: {source.count(old_wait)}")
    source = source.replace(old_wait, new_wait, 1)

# Voice.sample already receives the engine; forward it to the oscillator renderer.
old_call = "else sample = instrumentSample(t);"
new_call = "else sample = instrumentSample(t, engine);"
if new_call not in source:
    if source.count(old_call) != 1:
        raise SystemExit(f"Instrument renderer call anchor mismatch: {source.count(old_call)}")
    source = source.replace(old_call, new_call, 1)
old_signature = "private float instrumentSample(float t) {"
new_signature = "private float instrumentSample(float t, PadAudioEngine engine) {"
if new_signature not in source:
    if source.count(old_signature) != 1:
        raise SystemExit(f"Instrument renderer signature anchor mismatch: {source.count(old_signature)}")
    source = source.replace(old_signature, new_signature, 1)

engine.write_text(source, encoding="utf-8")
print("Oboe failure recovery and per-engine modulation context applied.")
