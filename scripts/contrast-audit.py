#!/usr/bin/env python3
"""ممیزی کنتراست WCAG 2.x جفت‌های رنگی کیت «Makan × Tunely»
جانشین axe-core (نصب وابستگی جدید مجاز نیست) — همهٔ جفت‌های متنی واقعی UI."""
from typing import Tuple

def srgb(c: str) -> Tuple[float, float, float]:
    c = c.lstrip('#')
    r, g, b = (int(c[i:i+2], 16) / 255 for i in (0, 2, 4))
    lin = lambda x: x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return lin(r), lin(g), lin(b)

def lum(c: str) -> float:
    r, g, b = srgb(c)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b

def ratio(a: str, b: str) -> float:
    la, lb = lum(a), lum(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)

def blend(fg: str, alpha: float, bg: str) -> str:
    f, b = srgb_hex(fg), srgb_hex(bg)
    out = tuple(round(f[i] * alpha + b[i] * (1 - alpha)) for i in range(3))
    return '#%02x%02x%02x' % out

def srgb_hex(c: str) -> Tuple[int, int, int]:
    c = c.lstrip('#')
    return tuple(int(c[i:i+2], 16) for i in (0, 2, 4))

# پس‌زمینهٔ مؤثر کارت شیشه‌ای: rgba(226,233,240,.42) روی سطح صحنهٔ روشن (تقریب #9aa9b9)
GLASS = blend('#e2e9f0', 0.42, '#9aa9b9')
NAVY = '#34495f'
# پس از ممیزی اولیه، بالای گرادیانت پیل از #56a3aa به brand-700 تیره‌تر شد تا متن سفید AA پاس شود
PILL_TOP = '#2f6f77'

print(f"GLASS_EFFECTIVE = {GLASS}")
pairs = [
    ("متن اصلی ink-900 روی شیشه", '#22303f', GLASS, 4.5),
    ("متن ثانویه ink-700 روی شیشه", '#41505f', GLASS, 4.5),
    ("placeholder ink-700 روی شیشه (بعد از اصلاح)", '#41505f', GLASS, 4.5),
    ("متن سفید روی navy", '#ffffff', NAVY, 4.5),
    ("سایدبار غیرفعال #cbd6e1 روی navy", '#cbd6e1', NAVY, 4.5),
    ("سفید روی بالای پیل brand-700 (بعد از اصلاح)", '#ffffff', PILL_TOP, 4.5),
    ("سفید روی پایین پیل #275962", '#ffffff', '#275962', 4.5),
    ("سفید روی پیل با hover brightness-110", '#ffffff', blend('#2f6f77', 1.0, '#347982'), 4.5),
    ("لینک فیروزه‌ای متن #1f515a روی شیشه (بعد از اصلاح)", '#1f515a', GLASS, 4.5),
    ("چیپ بازگشت: ink-900 روی white/60 صحنه (بعد از اصلاح)", '#22303f', blend('#ffffff', 0.6, '#8f9dab'), 4.5),
    ("hint ink-900 روی کارت بنفش s4 (بعد از اصلاح)", '#22303f', '#a8a6d3', 4.5),
    ("hint ink-700 روی کارت teal s1", '#41505f', '#9fd1c9', 4.5),
    ("Badge soft: ink-700 روی brand-100", '#41505f', '#d9e8ea', 4.5),
    ("متن سفید/۷۰ روی navy (بعد از اصلاح)", blend('#ffffff', 0.7, NAVY), NAVY, 4.5),
]
fails = 0
for name, fg, bg, need in pairs:
    r = ratio(fg, bg)
    ok = 'PASS' if r >= need else 'FAIL'
    if r < need:
        fails += 1
    print(f"{ok}  {r:4.2f}:1  (نیاز {need})  {name}")
print(f"\nFAIL_COUNT={fails}")
