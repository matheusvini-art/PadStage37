import importlib.util
from pathlib import Path

module_path = Path(__file__).resolve().parents[1] / "analyze_stock_v016_usb_descriptors.py"
spec = importlib.util.spec_from_file_location("usb_desc", module_path)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

# Composite descriptor fixture with USB MIDI 1.0 class-specific jacks and endpoint associations.
cfg = [
    9, 2, 77, 0, 2, 1, 0, 0x80, 50,
    9, 4, 0, 0, 0, 1, 1, 0, 0,
    9, 4, 1, 0, 2, 1, 3, 0, 0,
    7, 0x24, 0x01, 0x00, 0x01, 23, 0,
    6, 0x24, 0x02, 0x01, 1, 0,
    9, 0x24, 0x03, 0x01, 2, 1, 1, 1, 0,
    9, 5, 0x01, 2, 64, 0, 0, 0, 0,
    5, 0x25, 0x01, 1, 1,
    9, 5, 0x81, 2, 64, 0, 0, 0, 0,
    5, 0x25, 0x01, 1, 2
]
parsed = mod.parse_descriptors(cfg)
assert parsed["interface_count"] == 2
assert parsed["total_length"] == 77
midi = parsed["midi_streaming_interfaces"][0]
assert midi["number"] == 1
assert midi["header"]["class_specific_total_length"] == 23
assert midi["in_jacks"] == [{"jack_type": "embedded", "jack_id": 1, "string_index": 0}]
assert midi["out_jacks"][0]["jack_id"] == 2
assert midi["out_jacks"][0]["source_pins"] == [{"source_jack_id": 1, "source_pin": 1}]
assert midi["endpoints"][0]["direction"] == "OUT"
assert midi["endpoints"][0]["transfer_type"] == "bulk"
assert midi["endpoints"][0]["embedded_jack_ids"] == [1]
assert midi["endpoints"][1]["direction"] == "IN"
assert midi["endpoints"][1]["embedded_jack_ids"] == [2]
assert parsed["interfaces"][1]["class_specific_descriptors"][0]["raw"] == [
    "0x07", "0x24", "0x01", "0x00", "0x01", "0x17", "0x00"
]

device = [18, 1, 0x10, 1, 0, 0, 0, 64, 0x53, 0x43, 0x4B, 0xB6, 0, 1, 1, 2, 0, 1]
log = mod.DEVICE_MARKER + repr(device) + "\n" + mod.CONFIG_MARKER + repr(cfg) + "\n"
out = mod.parse_log(log)
assert out["device"]["vid"] == "4353"
assert out["device"]["pid"] == "B64B"
assert out["configuration"]["total_length"] == 77
assert out["configuration_raw"][1] == "0x02"

bad = cfg[:]
bad[2] = 76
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

print("Stock V016 USB descriptor and MIDI jack topology parser tests passed.")
