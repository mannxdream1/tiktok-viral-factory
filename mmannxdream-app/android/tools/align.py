#!/usr/bin/env python3
"""Rewrite an APK so uncompressed entries start on 4-byte boundaries (resources.arsc must, for targetSdk 30+).
Usage: align.py in.apk out.apk"""
import sys, zipfile
src, dst = sys.argv[1:3]
with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, "w") as zout:
    for info in zin.infolist():
        data = zin.read(info.filename)
        ni = zipfile.ZipInfo(info.filename, date_time=info.date_time)
        ni.external_attr = info.external_attr
        # keep media and resources.arsc stored; compress the rest
        store = info.filename == "resources.arsc" or info.filename.endswith((".png", ".jpg", ".webp"))
        ni.compress_type = zipfile.ZIP_STORED if store else zipfile.ZIP_DEFLATED
        if store:
            header_end = zout.fp.tell() + 30 + len(ni.filename.encode())
            pad = (4 - header_end % 4) % 4
            ni.extra = b"\x00" * pad
        zout.writestr(ni, data)
