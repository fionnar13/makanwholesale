#!/usr/bin/env python3
"""Extract both base64 webp images from bonakdari-auth.html into public/images/.
Output:
  auth-grocery.webp  <- --banner-img (store banner, split column + mobile head)
  auth-page-bg.webp  <- --page-bg   (page background)
"""
import base64
import re
import sys

SRC = "/home/z/my-project/upload/bonakdari-auth.html"
OUT_DIR = "/home/z/my-project/public/images"

with open(SRC, "r", encoding="utf-8") as f:
    html = f.read()

targets = {
    "banner-img": ("auth-grocery.webp", None),
    "page-bg": ("auth-page-bg.webp", None),
}

for var, (fname, _) in targets.items():
    m = re.search(r'--' + var + r':\s*url\("data:image/webp;base64,([^"]+)"\)', html)
    if not m:
        print(f"MISSING: --{var}")
        sys.exit(1)
    raw = base64.b64decode(m.group(1))
    out = f"{OUT_DIR}/{fname}"
    with open(out, "wb") as f:
        f.write(raw)
    kb = len(raw) / 1024
    flag = "OK" if len(raw) <= 200 * 1024 else "TOO BIG (>200KB)"
    print(f"--{var} -> {fname}: {len(raw)} bytes ({kb:.1f}KB) [{flag}]")
