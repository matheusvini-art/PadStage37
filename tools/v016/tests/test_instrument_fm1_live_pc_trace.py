import importlib.util
from pathlib import Path
import tempfile

SCRIPT = Path(__file__).resolve().parents[1] / "instrument_fm1_live_pc_trace.py"
spec = importlib.util.spec_from_file_location("instrument_fm1_live_pc_trace", SCRIPT)
module = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(module)

fixture = (
    "    let mut tp1: std::collections::HashMap<u32, u64> = Default::default();\n"
    "    while m.soc.periph.ms() + 40 < ms {\n"
    "                    let pc0 = m.cpu.pc;\n"
    "                    let c0 = m.soc.periph.cycles;\n"
)
patched = module.instrument(fixture)
assert "PADSTAGE_TRACE_PCS" in patched
assert "PADSTAGE_PC_TRACE core=0" in patched
assert "PADSTAGE_PC_TRACE core=1" in patched
assert patched.count("PADSTAGE_PC_TRACE") == 2

try:
    module.instrument(fixture.replace("let pc0 = m.cpu.pc;", "let pc0 = m.cpu.pc;\nlet pc0 = m.cpu.pc;"))
except ValueError:
    pass
else:
    raise AssertionError("Repeated insertion anchor must be rejected")

try:
    module.instrument(patched)
except ValueError:
    pass
else:
    raise AssertionError("Double instrumentation must be rejected")

with tempfile.TemporaryDirectory() as temp:
    source = Path(temp) / "main.rs"
    source.write_text(fixture, encoding="utf-8")
    assert module.main.__name__ == "main"
    source.write_text(patched, encoding="utf-8")
    assert "PADSTAGE_PC_TRACE" in source.read_text(encoding="utf-8")

print("fm1-live PC instrumentation patcher tests passed.")
