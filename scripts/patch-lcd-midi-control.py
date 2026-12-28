#!/usr/bin/env python3
"""Add the reserved SMK-37 LCD-control MIDI output to the reconstructed APK source."""
from __future__ import annotations

from pathlib import Path
import re

ACTIVITY = Path("app/src/main/java/com/padstage/app/MainActivity.java")


def once(source: str, old: str, new: str, label: str) -> str:
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"{label}: expected one source anchor, found {count}.")
    return source.replace(old, new, 1)


def main() -> None:
    source = ACTIVITY.read_text(encoding="utf-8")

    if "openLcdInputPorts" not in source:
        field = re.search(
            r"(?m)^(    private final Map<Integer, List<MidiOutputPort>> openPorts = new HashMap<>\(\);)$",
            source,
        )
        if not field:
            raise SystemExit("MainActivity: openPorts field not found.")
        source = source[:field.end()] + (
            "\n    /* Input ports send host commands to a specifically identified SMK-37. */\n"
            "    private final Map<Integer, List<MidiInputPort>> openLcdInputPorts = new HashMap<>();"
        ) + source[field.end():]

    if "private static boolean isSmk37Device(" not in source:
        helper = r'''
    private static boolean isSmk37Device(MidiDeviceInfo info, String displayName) {
        String manufacturer = info.getProperties().getString(MidiDeviceInfo.PROPERTY_MANUFACTURER);
        String product = info.getProperties().getString(MidiDeviceInfo.PROPERTY_PRODUCT);
        String identity = (displayName + " " + (manufacturer == null ? "" : manufacturer)
                + " " + (product == null ? "" : product)).toUpperCase(java.util.Locale.ROOT);
        return identity.contains("SMK-37") || identity.contains("SMK37")
                || identity.contains("M-VAVE SMK") || identity.contains("MVAVE SMK");
    }

'''
        source = once(source, "    private void connectMidi(MidiDeviceInfo info) {",
                      helper + "    private void connectMidi(MidiDeviceInfo info) {",
                      "SMK-37 device identity helper")

    if "openLcdInputPorts.put(deviceId" not in source:
        open_ports = "            openPorts.put(deviceId, ports);"
        lcd_open = r'''            openPorts.put(deviceId, ports);
            if (isSmk37Device(info, deviceName) && info.getInputPortCount() > 0) {
                List<MidiInputPort> lcdPorts = new ArrayList<>();
                for (int inputIndex = 0; inputIndex < info.getInputPortCount(); inputIndex++) {
                    MidiInputPort lcdPort = null;
                    try {
                        lcdPort = device.openInputPort(inputIndex);
                        if (lcdPort != null) lcdPorts.add(lcdPort);
                    } catch (RuntimeException error) {
                        midiLastError = deviceName + ": falha ao abrir porta de comando LCD — " + error.getMessage();
                        close(lcdPort);
                    }
                }
                if (!lcdPorts.isEmpty()) openLcdInputPorts.put(deviceId, lcdPorts);
            }'''
        source = once(source, open_ports, lcd_open, "SMK-37 host-to-device MIDI input ports")

    if "private int sendLcdAnimationNow(int mode)" not in source:
        send_method = r'''
    private int sendLcdAnimationNow(int mode) {
        int value = mode < 0 ? 127 : Math.max(0, Math.min(4, mode));
        /* CC119, channel 16. The OPEN firmware consumes it before synth/MIDI thru. */
        byte[] command = new byte[] {(byte) 0xbf, (byte) 119, (byte) value};
        int sent = 0;
        for (List<MidiInputPort> ports : openLcdInputPorts.values()) {
            for (MidiInputPort port : ports) {
                try {
                    port.send(command, 0, command.length, System.nanoTime() / 1000L);
                    sent++;
                } catch (IOException | IllegalStateException error) {
                    midiLastError = "Falha ao enviar comando de animação LCD: " + error.getMessage();
                }
            }
        }
        return sent;
    }

'''
        source = once(source, "    private void disconnectMidi(int id) {",
                      send_method + "    private void disconnectMidi(int id) {",
                      "SMK-37 LCD command sender")

    # Close host-to-device ports only for the device being unplugged.
    start = source.index("    private void disconnectMidi(int id) {")
    end = source.index("    private void announceMidiDevices()", start)
    disconnect = source[start:end]
    if "openLcdInputPorts.remove(id)" not in disconnect:
        anchor = "        wantedDevices.remove(id);"
        close_code = r'''        wantedDevices.remove(id);
        List<MidiInputPort> lcdPorts = openLcdInputPorts.remove(id);
        if (lcdPorts != null) for (MidiInputPort port : lcdPorts) close(port);'''
        disconnect = once(disconnect, anchor, close_code, "SMK-37 LCD port disconnect cleanup")
        source = source[:start] + disconnect + source[end:]

    # Include manufacturer/product so the UI can identify the correct hardware.
    if 'row.put("manufacturer"' not in source:
        source = once(
            source,
            '                    row.put("inputPorts", info.getInputPortCount());',
            '                    row.put("inputPorts", info.getInputPortCount());\n'
            '                    row.put("manufacturer", info.getProperties().getString(MidiDeviceInfo.PROPERTY_MANUFACTURER));\n'
            '                    row.put("product", info.getProperties().getString(MidiDeviceInfo.PROPERTY_PRODUCT));',
            "MIDI device manufacturer/product metadata",
        )

    if "@JavascriptInterface public void sendLcdAnimation(int mode)" not in source:
        bridge_anchor = "        @JavascriptInterface public void scan() { ui.post(MainActivity.this::scanMidi); }"
        bridge_method = (
            "        @JavascriptInterface public void sendLcdAnimation(int mode) {\n"
            "            ui.post(() -> {\n"
            "                int sent = MainActivity.this.sendLcdAnimationNow(mode);\n"
            "                js(\"window.__padStageLcdResult&&window.__padStageLcdResult(\" + sent + \",\" + (mode < 0 ? 127 : Math.max(0, Math.min(4, mode))) + \")\");\n"
            "            });\n"
            "        }\n"
        )
        source = once(source, bridge_anchor, bridge_method + bridge_anchor,
                      "Android JavaScript LCD command bridge")

    ACTIVITY.write_text(source, encoding="utf-8")
    print("Android bridge patched: selectable LCD animation command via CC119/channel 16.")


if __name__ == "__main__":
    main()
