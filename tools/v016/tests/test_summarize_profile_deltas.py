import importlib.util
from pathlib import Path
import tempfile

SCRIPT = Path(__file__).resolve().parents[1] / "summarize_profile_deltas.py"
spec = importlib.util.spec_from_file_location("summarize_profile_deltas", SCRIPT)
module = importlib.util.module_from_spec(spec)
assert spec and spec.loader
spec.loader.exec_module(module)

with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    dis = root / "app.dis"
    profiles = root / "profiles"
    profiles.mkdir()
    dis.write_text(
        "02000120: 00 00 00 00\\tcall : 02000140 >\\n"
        "02000140: 00 00 00 00\\tmov r0, [r1]\\n"
        "02000144: 00 00 00 00\\tcall : 02000200 >\\n"
        "02000200: 00 00 00 00\\t[r0] = r1\\n",
        encoding="utf-8",
    )
    (profiles / "baseline.prof").write_text(
        "0 0x02000144 10\\n0 0x02000200 20\\n1 0x01C00000 99\\n",
        encoding="utf-8",
    )
    (profiles / "cable-0.prof").write_text(
        "0 0x02000144 15\\n0 0x02000200 18\\n1 0x01C00000 99\\n",
        encoding="utf-8",
    )
    for name in ("cable-1", "cable-2"):
        (profiles / f"{name}.prof").write_text(
            "0 0x02000144 10\\n0 0x02000200 20\\n",
            encoding="utf-8",
        )
    result = module.summarize(dis,profiles,top_n=5)
    c0 = result["comparisons"]["cable-0"]
    assert c0["positive_deltas"][0]["pc"] == "0x02000144"
    assert c0["positive_deltas"][0]["delta"] == 5
    assert c0["positive_deltas"][0]["owner"] == "0x02000140"
    assert c0["negative_deltas"][0]["pc"] == "0x02000200"
    assert c0["negative_deltas"][0]["delta"] == -2

print("V016 dynamic profile-to-static-owner mapping tests passed.")
