import json
import math
import struct
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

script = Path("tools/analyze_audio_loopback.py")
rate = 48000
total = rate
triggers = [4800, 14400, 24000, 33600]
delay = 480
with tempfile.TemporaryDirectory() as directory:
    capture = Path(directory) / "capture.wav"
    with wave.open(str(capture), "wb") as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        pcm = bytearray()
        for i in range(total):
            trigger = 0.8 if any(pos <= i < pos + 36 for pos in triggers) else 0.0
            audio = 0.4 * math.sin(2 * math.pi * 440 * (i - pos - delay) / rate) if any(pos + delay <= i < pos + delay + 120 for pos in triggers) else 0.0
            pcm.extend(struct.pack("<hh", int(trigger * 32767), int(audio * 32767)))
        wav.writeframes(pcm)
    result = subprocess.run([sys.executable, str(script), str(capture), "--trigger-threshold", "0.2",
                             "--audio-threshold", "0.08", "--sustain-samples", "4", "--min-gap-ms", "50"],
                            check=True, text=True, capture_output=True)
    report = json.loads(result.stdout)
    assert report["matchedEvents"] == len(triggers), report
    assert abs(report["latencyMs"]["p50"] - 10.0) < 0.1, report
print("Loopback analyzer regression passed.")
