#!/usr/bin/env python3
"""Inspect USB descriptors returned by the stock SMK-37 Pro V016 emulator."""
from __future__ import annotations

import argparse
import ast
import json
import re
from pathlib import Path

DEVICE_MARKER = "PADSTAGE_V016_DEVICE_DESC="
CONFIG_MARKER = "PADSTAGE_V016_CONFIGURATION="

def marker_bytes(log: str, marker: str) -> list[int]:
    pattern = re.escape(marker) + r"(\[[0-9,\s]+\])"
    found = re.findall(pattern, log)
    if not found:
        raise ValueError(f"Descriptor marker absent: {marker}")
    value = ast.literal_eval(found[-1])
    if not isinstance(value, list) or any(not isinstance(x, int) or not 0 <= x <= 255 for x in value):
        raise ValueError(f"Invalid byte array for {marker}")
    return value

def parse_descriptors(data: list[int]) -> dict:
    if len(data) < 9 or data[0] < 9 or data[1] != 2:
        raise ValueError("Invalid USB configuration descriptor header")
    total = data[2] | (data[3] << 8)
    if total != len(data):
        raise ValueError(f"wTotalLength={total}, received={len(data)}")

    interfaces = []
    unknown = []
    current = None
    offset = 0
    while offset < len(data):
        if offset + 2 > len(data):
            raise ValueError("Truncated descriptor header")
        length, dtype = data[offset], data[offset + 1]
        if length < 2 or offset + length > len(data):
            raise ValueError(f"Malformed descriptor at offset {offset}")
        d = data[offset:offset + length]
        if dtype == 4:
            if length < 9:
                raise ValueError(f"Short interface descriptor at {offset}")
            current = {
                "number": d[2], "alternate": d[3], "endpoint_count": d[4],
                "class": d[5], "subclass": d[6], "protocol": d[7],
                "string_index": d[8], "endpoints": [], "class_specific_descriptors": []
            }
            interfaces.append(current)
        elif dtype == 5:
            if length < 7:
                raise ValueError(f"Short endpoint descriptor at {offset}")
            ep = d[2]
            endpoint = {
                "address": f"0x{ep:02X}",
                "number": ep & 0x0F,
                "direction": "IN" if ep & 0x80 else "OUT",
                "transfer_type": {0: "control", 1: "isochronous", 2: "bulk", 3: "interrupt"}[d[3] & 3],
                "max_packet": d[4] | (d[5] << 8),
                "interval": d[6]
            }
            if current is None:
                raise ValueError(f"Endpoint without interface at {offset}")
            current["endpoints"].append(endpoint)
        elif dtype in (0x24, 0x25) and current is not None:
            current["class_specific_descriptors"].append({
                "type": f"0x{dtype:02X}",
                "subtype": d[2] if len(d) > 2 else None,
                "length": length
            })
        elif offset != 0:
            unknown.append({"offset": offset, "type": f"0x{dtype:02X}", "length": length})
        offset += length

    for interface in interfaces:
        actual = len(interface["endpoints"])
        if actual != interface["endpoint_count"]:
            raise ValueError(
                f"Interface {interface['number']} alt {interface['alternate']} "
                f"declares {interface['endpoint_count']} endpoints, parsed {actual}"
            )
    unique_numbers = sorted({item["number"] for item in interfaces})
    if len(unique_numbers) != data[4]:
        raise ValueError(f"bNumInterfaces={data[4]}, unique interface numbers={len(unique_numbers)}")
    return {
        "configuration_value": data[5],
        "attributes": f"0x{data[7]:02X}",
        "max_power_units_2mA": data[8],
        "total_length": total,
        "interface_count": len(unique_numbers),
        "interfaces": interfaces,
        "other_descriptors": unknown
    }

def parse_log(log: str) -> dict:
    device = marker_bytes(log, DEVICE_MARKER)
    config = marker_bytes(log, CONFIG_MARKER)
    if len(device) < 18 or device[0] < 18 or device[1] != 1:
        raise ValueError("Invalid USB device descriptor")
    result = {
        "device": {
            "usb_bcd": f"{device[3]:02X}{device[2]:02X}",
            "class": device[4], "subclass": device[5], "protocol": device[6],
            "endpoint0_max_packet": device[7],
            "vid": f"{device[9]:02X}{device[8]:02X}",
            "pid": f"{device[11]:02X}{device[10]:02X}",
            "manufacturer_string_index": device[14],
            "product_string_index": device[15],
            "num_configurations": device[17]
        },
        "configuration": parse_descriptors(config)
    }
    return result

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("log", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = parse_log(args.log.read_text(errors="replace"))
    rendered = json.dumps(result, indent=2) + "\n"
    print(rendered, end="")
    if args.output:
        args.output.write_text(rendered)
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
