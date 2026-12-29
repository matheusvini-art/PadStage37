#!/usr/bin/env python3
"""Analyze same-clock stereo PCM16 loopback captures for physical MIDI-to-audio latency."""
from __future__ import annotations
import argparse
import csv
import json
import math
import statistics
import struct
import wave
from pathlib import Path

def percentile(values: list[float], p: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[max(0, min(len(ordered) - 1, math.ceil(p * len(ordered)) - 1))]

def read_wav(path: Path) -> tuple[int, int, list[tuple[float, ...]]]:
    with wave.open(str(path), "rb") as wav:
        channels, width, rate = wav.getnchannels(), wav.getsampwidth(), wav.getframerate()
        if channels < 2 or width != 2 or wav.getcomptype() != "NONE":
            raise ValueError("Use uncompressed PCM16 WAV with at least two channels.")
        raw = wav.readframes(wav.getnframes())
    count = len(raw) // (channels * 2)
    values = struct.unpack("<" + "h" * (count * channels), raw[:count * channels * 2])
    frames = [tuple(values[i * channels + c] / 32768.0 for c in range(channels)) for i in range(count)]
    return rate, channels, frames

def detect_edges(signal: list[float], threshold: float, release: float, min_gap: int) -> list[int]:
    edges, armed, last = [], True, -min_gap
    for index, sample in enumerate(signal):
        magnitude = abs(sample)
        if armed and magnitude >= threshold and index - last >= min_gap:
            edges.append(index)
            last, armed = index, False
        elif not armed and magnitude <= release:
            armed = True
    return edges

def find_audio_onset(signal: list[float], start: int, end: int, threshold: float, sustain: int) -> int | None:
    run = 0
    for index in range(max(0, start), min(end, len(signal))):
        if abs(signal[index]) >= threshold:
            run += 1
            if run >= sustain:
                return index - sustain + 1
        else:
            run = 0
    return None

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav", type=Path)
    parser.add_argument("--trigger-channel", type=int, default=0)
    parser.add_argument("--audio-channel", type=int, default=1)
    parser.add_argument("--trigger-threshold", type=float, default=0.12)
    parser.add_argument("--trigger-release", type=float, default=0.04)
    parser.add_argument("--audio-threshold", type=float, default=0.025)
    parser.add_argument("--sustain-samples", type=int, default=4)
    parser.add_argument("--min-gap-ms", type=float, default=90.0)
    parser.add_argument("--max-latency-ms", type=float, default=120.0)
    parser.add_argument("--csv", type=Path)
    args = parser.parse_args()
    rate, channels, frames = read_wav(args.wav)
    if not 0 <= args.trigger_channel < channels or not 0 <= args.audio_channel < channels:
        raise ValueError("Selected channel is not present in the WAV file.")
    trigger = [row[args.trigger_channel] for row in frames]
    audio = [row[args.audio_channel] for row in frames]
    min_gap = max(1, round(args.min_gap_ms * rate / 1000.0))
    max_latency = max(1, round(args.max_latency_ms * rate / 1000.0))
    triggers = detect_edges(trigger, args.trigger_threshold, args.trigger_release, min_gap)
    latencies, matched, missing = [], [], 0
    for index, pulse in enumerate(triggers):
        next_pulse = triggers[index + 1] if index + 1 < len(triggers) else len(audio)
        onset = find_audio_onset(audio, pulse + 1, min(next_pulse, pulse + max_latency),
                                 args.audio_threshold, max(1, args.sustain_samples))
        if onset is None:
            missing += 1
            continue
        latency_ms = (onset - pulse) * 1000.0 / rate
        latencies.append(latency_ms)
        matched.append((pulse, onset, latency_ms))
    if latencies:
        median = statistics.median(latencies)
        mad = statistics.median(abs(value - median) for value in latencies)
        deviation = statistics.pstdev(latencies) if len(latencies) > 1 else 0.0
    else:
        median = mad = deviation = None
    audio_edges = detect_edges(audio, args.audio_threshold, args.audio_threshold * 0.5, min_gap)
    result = {
        "file": str(args.wav), "sampleRateHz": rate, "triggerEvents": len(triggers),
        "matchedEvents": len(matched), "missingAudioResponses": missing,
        "possibleSpuriousAudioEvents": max(0, len(audio_edges) - len(matched)),
        "latencyMs": {
            "p50": round(percentile(latencies, 0.50), 3) if latencies else None,
            "p95": round(percentile(latencies, 0.95), 3) if latencies else None,
            "p99": round(percentile(latencies, 0.99), 3) if latencies else None,
            "median": round(median, 3) if median is not None else None,
            "jitterMad": round(mad, 3) if mad is not None else None,
            "jitterStdDev": round(deviation, 3) if deviation is not None else None,
            "min": round(min(latencies), 3) if latencies else None,
            "max": round(max(latencies), 3) if latencies else None,
        },
        "warning": "Trigger and audio must be captured with the same clock; internal engine timings are not physical key-to-output latency.",
    }
    print(json.dumps(result, indent=2))
    if args.csv:
        with args.csv.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle)
            writer.writerow(["trigger_sample", "audio_onset_sample", "latency_ms"])
            writer.writerows(matched)
    return 0 if matched else 2

if __name__ == "__main__":
    raise SystemExit(main())
