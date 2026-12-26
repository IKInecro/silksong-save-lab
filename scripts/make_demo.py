#!/usr/bin/env python3
"""Create the sanitized demo save bundled with the app.

Reads a decrypted save (JSON) passed as the first argument, scrubs profile/date
fields, changes a few stats, re-serializes it and encrypts it with openssl
(AES-256-ECB + PKCS7, the same cipher Silksong uses).

Usage: python3 scripts/make_demo.py /path/to/decrypted.json [out.dat]
"""
from __future__ import annotations

import base64
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HEADER = bytes([0, 1, 0, 0, 0, 255, 255, 255, 255, 1, 0, 0, 0, 0, 0, 0, 0, 6, 1, 0, 0, 0])
KEY = b"UKu52ePUBwetZ9wNX88o54dnfKRu0T1l"


def encrypt(json_bytes: bytes) -> bytes:
    with tempfile.TemporaryDirectory() as td:
        src = Path(td) / "plain.json"
        dst = Path(td) / "cipher.bin"
        src.write_bytes(json_bytes)
        subprocess.run(
            ["openssl", "enc", "-aes-256-ecb", "-K", KEY.hex(), "-in", str(src), "-out", str(dst)],
            check=True,
        )
        cipher = dst.read_bytes()
    b64 = base64.b64encode(cipher)
    length = len(b64)
    varint = bytearray()
    while True:
        byte = length & 0x7F
        length >>= 7
        if length:
            varint.append(byte | 0x80)
        else:
            varint.append(byte)
            break
    return HEADER + bytes(varint) + b64 + b"\x0b"


def main() -> None:
    src = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / "public" / "demo" / "demo-save.dat"
    data = json.loads(src.read_text(encoding="utf-8"))
    p = data["playerData"]

    # Scrub identifiers and make the snapshot clearly a demo.
    p["profileID"] = 0
    p["date"] = "2026/01/01"
    p["playTime"] = 46800.0
    p["geo"] = 2450
    p["ShellShards"] = 320
    p["silk"] = 7
    p["health"] = 9
    if "completionPercentage" in p:
        p["completionPercentage"] = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0
    p["LastSetFieldName"] = "RestBench"
    p["respawnScene"] = "Peak_12"
    p["respawnMarkerName"] = "RestBench (1)"
    p["mapZone"] = 24
    p["atBench"] = True
    p["respawnType"] = 1
    p["extraRestZone"] = 0

    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    blob = encrypt(text.encode("utf-8"))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(blob)
    print(f"wrote {out} ({len(blob)} bytes, json {len(text.encode('utf-8'))} bytes)")


if __name__ == "__main__":
    main()
