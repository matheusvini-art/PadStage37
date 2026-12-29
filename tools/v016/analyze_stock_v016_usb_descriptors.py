#!/usr/bin/env python3
"""Inspect exact USB descriptors returned by the stock SMK-37 Pro V016 emulator."""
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
    other = []
    current = None
    current_endpoint = None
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
                "string_index": d[8], "endpoints": [],
                "class_specific_descriptors": [], "midi_jacks": {"in": [], "out": []}
            }
            interfaces.append(current)
            current_endpoint = None

        elif dtype == 5:
            if length < 7:
                raise ValueError(f"Short endpoint descriptor at {offset}")
            ep = d[2]
            current_endpoint = {
                "address": f"0x{ep:02X}", "number": ep & 0x0F,
                "direction": "IN" if ep & 0x80 else "OUT",
                "transfer_type": {0: "control", 1: "isochronous", 2: "bulk", 3: "interrupt"}[d[3] & 3],
                "max_packet": d[4] | (d[5] << 8), "interval": d[6],
                "class_specific_descriptors": [], "embedded_jack_ids": []
            }
            if current is None:
                raise ValueError(f"Endpoint without interface at {offset}")
            current["endpoints"].append(current_endpoint)

        elif dtype in (0x24, 0x25) and current is not None:
            descriptor = {
                "type": f"0x{dtype:02X}",
                "subtype": d[2] if len(d) > 2 else None,
                "length": length,
                "raw": [f"0x{x:02X}" for x in d]
            }
            current["class_specific_descriptors"].append(descriptor)

            if dtype == 0x24 and len(d) >= 3 and current["class"] == 1 and current["subclass"] == 3:
                subtype = d[2]
                if subtype == 0x01 and len(d) >= 7:
                    current["midi_header"] = {
                        "midi_spec": f"{d[4]:02X}{d[3]:02X}",
                        "class_specific_total_length": d[5] | (d[6] << 8)
                    }
                elif subtype == 0x02 and len(d) >= 6:
                    current["midi_jacks"]["in"].append({
                        "jack_type": "embedded" if d[3] == 1 else "external" if d[3] == 2 else f"unknown-{d[3]}",
                        "jack_id": d[4], "string_index": d[5]
                    })
                elif subtype == 0x03 and len(d) >= 7:
                    pin_count = d[5]
                    expected = 7 + 2 * pin_count
                    if len(d) < expected:
                        raise ValueError(f"Short MIDI OUT jack descriptor at {offset}")
                    pins = [
                        {"source_jack_id": d[6 + n], "source_pin": d[6 + pin_count + n]}
                        for n in range(pin_count)
                    ]
                    current["midi_jacks"]["out"].append({
                        "jack_type": "embedded" if d[3] == 1 else "external" if d[3] == 2 else f"unknown-{d[3]}",
                        "jack_id": d[4], "source_pins": pins,
                        "string_index": d[6 + 2 * pin_count]
                    })

            elif dtype == 0x25 and len(d) >= 4 and d[2] == 0x01:
                count = d[3]
                if len(d) < 4 + count:
                    raise ValueError(f"Short MIDI endpoint association descriptor at {offset}")
                if current_endpoint is not None:
                    current_endpoint["embedded_jack_ids"] = d[4:4 + count]
                    current_endpoint["class_specific_descriptors"].append(descriptor)

        else:
            other.append({"offset": offset, "type": f"0x{dtype:02X}",
                          "length": length, "raw": [f"0x{x:02X}" for x in d]})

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

    midi_interfaces = []
    for interface in interfaces:
        if interface["class"] == 1 and interface["subclass"] == 3:
            midi_interfaces.append({
                "number": interface["number"],
                "alternate": interface["alternate"],
                "header": interface.get("midi_header"),
                "in_jacks": interface["midi_jacks"]["in"],
                "out_jacks": interface["midi_jacks"]["out"],
                "endpoints": [
                    {k: ep[k] for k in ("address", "direction", "transfer_type",
                                         "max_packet", "embedded_jack_ids")}
                    for ep in interface["endpoints"]
                ]
            })
    return {
        "configuration_value": data[5],
        "attributes": f"0x{data[7]:02X}",
        "max_power_units_2mA": data[8],
        "total_length": total,
        "interface_count": len(unique_numbers),
        "interfaces": interfaces,
        "midi_streaming_interfaces": midi_interfaces,
        "other_descriptors": other
    }

def parse_log(log: str) -> dict:
    device = marker_bytes(log, DEVICE_MARKER)
    config = marker_bytes(log, CONFIG_MARKER)
    if len(device) < 18 or device[0] < 18 or device[1] != 1:
        raise ValueError("Invalid USB device descriptor")
    return {
        "device": {
            "usb_bcd": f"{device[3]:02X}{device[2]:02X}",
            "class": device[4], "subclass": device[5], "protocol": device[6],
            "endpoint0_max_packet": device[7],
            "vid": f"{device[9]:02X}{device[8]:02X}",
            "pid": f"{device[11]:02X}{device[10]:02X}",
            "manufacturer_string_index": device[14],
            "product_string_index": device[15],
            "num_configurations": device[17],
            "raw": [f"0x{x:02X}" for x in device]
        },
        "configuration": parse_descriptors(config),
        "configuration_raw": [f"0x{x:02X}" for x in config]
    }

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
