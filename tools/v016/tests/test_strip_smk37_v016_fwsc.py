#!/usr/bin/env python3
import hashlib
import importlib.util
from pathlib import Path
import unittest

SCRIPT = Path(__file__).parents[1] / "strip_smk37_v016_fwsc.py"
SPEC = importlib.util.spec_from_file_location("strip_smk37_v016_fwsc", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class DeinterleaveTests(unittest.TestCase):
    def test_rejects_wrong_size(self):
        with self.assertRaises(ValueError):
            MODULE.deinterleave(b"not a stock V016 package")

    def test_marker_schedule(self):
        self.assertEqual(len(MODULE.IDENTITY), 14)
        self.assertEqual([MODULE.expected_marker(i) for i in range(14)],
                         [(ch + i + 1) & 0xFF for i, ch in enumerate(MODULE.IDENTITY)])
        self.assertTrue(all(MODULE.expected_marker(i) == 0x7D for i in range(14, 36)))


if __name__ == "__main__":
    unittest.main()
