#!/usr/bin/env python3
"""Fail the Android build if unverified LCD transmit code is reintroduced."""
from pathlib import Path

ACTIVITY = Path("app/src/main/java/com/padstage/app/MainActivity.java")
FORBIDDEN = {
    "MIDI input-port output path": "MidiInputPort",
    "LCD animation sender": "sendLcdAnimation",
    "CC119 transport marker": "CC119",
    "CC118 acknowledgement handler": "__padStageLcdAck",
    "CC119 channel-16 packet": "0xbf, (byte) 119",
}


def main() -> None:
    if not ACTIVITY.is_file():
        raise SystemExit("MainActivity.java ausente; não foi possível validar o modo stock-safe.")
    source = ACTIVITY.read_text(encoding="utf-8")
    found = [label for label, token in FORBIDDEN.items() if token in source]
    if found:
        raise SystemExit(
            "Caminho de LCD não comprovado encontrado no Android: "
            + ", ".join(found)
            + ". O firmware original V016 não deve receber comandos experimentais."
        )
    print(
        "Contrato stock-safe V016 aprovado: Android apenas recebe MIDI; "
        "nenhum comando de LCD é enviado ao SMK-37."
    )


if __name__ == "__main__":
    main()
