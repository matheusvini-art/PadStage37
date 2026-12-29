import importlib.util
from pathlib import Path

module_path = Path(__file__).resolve().parents[1] / "analyze_stock_v016_usb_descriptors.py"
spec = importlib.util.spec_from_file_location("usb_desc", module_path)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

# Composite configuration fixture: audio-control and MIDI-streaming interfaces.
cfg = [
    9, 2, 41, 0, 2, 1, 0, 0x80, 50,
    9, 4, 0, 0, 0, 1, 1, 0, 0,
    9, 4, 1, 0, 2, 1, 3, 0, 0,
    9, 5, 0x01, 2, 64, 0, 0, 0, 0,
    9, 5, 0x81, 2, 64, 0, 0, 0, 0
]
parsed = mod.parse_descriptors(cfg)
assert parsed["interface_count"] == 2
assert parsed["interfaces"][1]["class"] == 1
assert parsed["interfaces"][1]["subclass"] == 3
assert parsed["interfaces"][1]["endpoints"][0]["direction"] == "OUT"
assert parsed["interfaces"][1]["endpoints"][0]["transfer_type"] == "bulk"
assert parsed["interfaces"][1]["endpoints"][1]["direction"] == "IN"
assert parsed["interfaces"][1]["endpoints"][1]["transfer_type"] == "bulk"

device = [18,1,0x10,1,0,0,0,64,0x34,0x12,0x78,0x56,0,1,1,2,0,1]
log = (
    mod.DEVICE_MARKER + repr(device) + "\n" +
    mod.CONFIG_MARKER + repr(cfg) + "\n"
)
out = mod.parse_log(log)
assert out["device"]["vid"] == "1234"
assert out["device"]["pid"] == "5678"
assert out["configuration"]["total_length"] == 41

bad = cfg[:]
bad[2] = 40
try:
    mod.parse_descriptors(bad)
except ValueError as exc:
    assert "wTotalLength" in str(exc)
else:
    raise AssertionError("wrong wTotalLength accepted")

try:
    mod.marker_bytes("no descriptor here", mod.CONFIG_MARKER)
except ValueError as exc:
    assert "marker absent" in str(exc)
else:
    raise AssertionError("missing marker accepted")

print("Stock V016 USB descriptor parser tests passed.")
