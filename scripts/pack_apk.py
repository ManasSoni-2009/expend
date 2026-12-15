#!/usr/bin/env python3
"""
Pack classes.dex into an aapt2-generated APK while ensuring resources.arsc
remains STORED (uncompressed) and 4-byte aligned on its data offset (Android R+ requirement).
"""
import os
import sys
import zipfile


def align_zip(src_apk: str, dex_path: str, out_apk: str) -> None:
    entries: list[tuple[zipfile.ZipInfo, bytes]] = []
    with zipfile.ZipFile(src_apk, "r") as zin:
        for info in zin.infolist():
            entries.append((info, zin.read(info.filename)))

    with open(dex_path, "rb") as f:
        dex_bytes = f.read()

    # Create fresh zip with deterministic 4-byte alignment for stored entries
    with zipfile.ZipFile(out_apk, "w") as zout:
        for info, data in entries:
            is_stored = info.filename == "resources.arsc" or info.compress_type == zipfile.ZIP_STORED
            zi = zipfile.ZipInfo(info.filename, date_time=(2026, 12, 14, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_STORED if is_stored else zipfile.ZIP_DEFLATED
            zi.external_attr = info.external_attr

            if is_stored:
                # Calculate local header size: 30 bytes fixed + len(filename_bytes) + len(extra)
                fname_len = len(zi.filename.encode("utf-8"))
                current_pos = zout.fp.tell() if zout.fp else 0
                data_offset = current_pos + 30 + fname_len
                pad = (4 - (data_offset % 4)) % 4
                if pad:
                    zi.extra = b"\x00" * pad

            zout.writestr(zi, data)

        dex_info = zipfile.ZipInfo("classes.dex", date_time=(2026, 12, 14, 0, 0, 0))
        dex_info.compress_type = zipfile.ZIP_DEFLATED
        zout.writestr(dex_info, dex_bytes)


if __name__ == "__main__":
    if len(sys.argv) != 4:
        print("Usage: pack_apk.py <res.apk> <classes.dex> <out_aligned.apk>", file=sys.stderr)
        sys.exit(1)
    align_zip(sys.argv[1], sys.argv[2], sys.argv[3])
