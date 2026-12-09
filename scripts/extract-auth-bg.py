#!/usr/bin/env python3
"""استخراج تصویر پس‌زمینه صفحه ورود از bonakdari-auth.html و بهینه‌سازی آن.

- اولین data URI از نوع image/webp در فایل HTML = --page-bg
- خروجی: public/images/auth-bg.webp با حجم <= 200KB
- اگر Pillow با پشتیبانی WebP موجود باشد، در صورت نیاز دوباره کدگذاری می‌شود.
"""
import base64
import re
import sys
from pathlib import Path

ROOT = Path("/home/z/my-project")
SRC = ROOT / "upload" / "bonakdari-auth.html"
OUT = ROOT / "public" / "images" / "auth-bg.webp"
LIMIT = 200 * 1024

html = SRC.read_text(encoding="utf-8", errors="replace")
matches = re.findall(r"data:image/webp;base64,([A-Za-z0-9+/=]+)", html)
if not matches:
    print("NO_WEBP_FOUND")
    sys.exit(1)

# طولانی‌ترین تطبیق = تصویر پس‌زمینه (base64های کوچک‌تر ممکن است آیکن باشند)
raw = max(matches, key=len)
print(f"candidates={len(matches)} chosen_len_chars={len(raw)}")
data = base64.b64decode(raw)
print(f"decoded_bytes={len(data)}")
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_bytes(data)

size = OUT.stat().st_size
print(f"written={OUT} size={size} ({size/1024:.1f} KB)")

if size > LIMIT:
    print("NEEDS_REENCODE")
    try:
        from PIL import Image
        img = Image.open(OUT)
        print(f"dimensions={img.size} mode={img.mode}")
        img = img.convert("RGB")
        q = 80
        while q >= 30:
            img.save(OUT, "WEBP", quality=q, method=6)
            s = OUT.stat().st_size
            print(f"quality={q} -> {s} ({s/1024:.1f} KB)")
            if s <= LIMIT:
                break
            q -= 10
    except Exception as e:
        print(f"PILLOW_FAIL: {e}")
        sys.exit(2)

final = OUT.stat().st_size
print(f"FINAL size={final} ({final/1024:.1f} KB) under_limit={final <= LIMIT}")
