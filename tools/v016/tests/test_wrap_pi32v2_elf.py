#!/usr/bin/env python3
import importlib.util
from pathlib import Path
import struct
import unittest

SCRIPT = Path(__file__).parents[1] / "wrap_pi32v2_elf.py"
SPEC = importlib.util.spec_from_file_location("wrap_pi32v2_elf", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class ElfWrapperTests(unittest.TestCase):
    def test_creates_pi32v2_elf_with_executable_fw_section(self):
        payload = bytes(range(64))
        image = MODULE.wrap(payload)

        fields = struct.unpack_from("<16sHHIIIIIHHHHHH", image, 0)
        ident, elf_type, machine, version, entry, phoff, shoff, flags, ehsize, phentsize, phnum, shentsize, shnum, shstrndx = fields

        self.assertEqual(ident[:4], b"\x7fELF")
        self.assertEqual(elf_type, 1)  # ET_REL
        self.assertEqual(machine, 241)  # pi32v2
        self.assertEqual(version, 1)
        self.assertEqual(entry, 0)
        self.assertEqual(phoff, 0)
        self.assertEqual(shentsize, 40)
        self.assertEqual(shnum, 3)
        self.assertEqual(shstrndx, 2)

        fw = struct.unpack_from("<IIIIIIIIII", image, shoff + 40)
        name, section_type, section_flags, address, offset, size, link, info, alignment, entsize = fw
        self.assertEqual(name, 1)
        self.assertEqual(section_type, 1)  # SHT_PROGBITS
        self.assertEqual(section_flags, 0x6)  # ALLOC | EXECINSTR
        self.assertEqual(address, MODULE.BASE)
        self.assertEqual(size, len(payload))
        self.assertEqual(image[offset:offset + size], payload)
        self.assertEqual(alignment, 4)

        shstrtab = struct.unpack_from("<IIIIIIIIII", image, shoff + 80)
        string_offset, string_type, _, _, string_data, string_size, _, _, _, _ = shstrtab
        self.assertEqual(string_type, 3)
        strings = image[string_data:string_data + string_size]
        self.assertEqual(strings[1:4], b".fw")
        self.assertEqual(strings[5:14], b".shstrtab")

    def test_rejects_empty_app(self):
        with self.assertRaises(ValueError):
            MODULE.wrap(b"")


if __name__ == "__main__":
    unittest.main()
