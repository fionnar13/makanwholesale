#!/usr/bin/env python3
"""نصب طراحی Liquid Glass کارفرما در پروژه.

۱) کپی و پاک‌سازی src/app/liquid-glass.css از upload/liquid-glass.css
   (بررسی تعادل آکولادها — نسخهٔ آپلودی یک «}» اضافه در انتها دارد)
۲) استخراج تصاویر قطره‌های مایع (base64 WebP) از upload/liquid-glass-redesign.html
   و درج آن‌ها در src/app/liquid-glass-theme.css به‌جای placeholderها
۳) کپی نسخهٔ مرجع HTML در public/design-reference/liquid-glass-redesign.html
"""
import re, pathlib, sys

ROOT = pathlib.Path('/home/z/my-project')
UP_CSS = ROOT / 'upload/liquid-glass.css'
UP_HTML = ROOT / 'upload/liquid-glass-redesign.html'
OUT_CSS = ROOT / 'src/app/liquid-glass.css'
OUT_THEME = ROOT / 'src/app/liquid-glass-theme.css'
OUT_REF = ROOT / 'public/design-reference/liquid-glass-redesign.html'

# ─── ۱) پاک‌سازی CSS کارفرما ───
raw = UP_CSS.read_text(encoding='utf-8')

# حذف کامنت‌ها فقط برای شمارش آکولاد
no_comments = re.sub(r'/\*.*?\*/', '', raw, flags=re.S)
opens, closes = no_comments.count('{'), no_comments.count('}')
print(f'brace balance: open={opens} close={closes}')

if closes > opens:
    # حذف «}»های اضافی از انتهای فایل (بعد از آخرین بلوک معتبر)
    fixed = raw.rstrip()
    extra = closes - opens
    while extra > 0 and fixed.endswith('}'):
        fixed = fixed[:-1].rstrip()
        extra -= 1
    raw = fixed + '\n'
    print(f'removed {closes - opens} stray closing brace(s) at EOF')
elif opens != closes:
    print('FATAL: unbalanced braces beyond trailing extras — manual fix needed')
    sys.exit(1)

header = (
    "/* ═══════════════════════════════════════════════════════════════════════\n"
    "   Liquid Glass Design System — بنکداری هوشمند\n"
    "   منبع: طرح تحویلی کارفرما (upload/liquid-glass.css) — بدون تغییر در توکن‌ها و کلاس‌ها\n"
    "   همهٔ کلاس‌ها با پیشوند lg- هستند و با Tailwind/shadcn تداخل ندارند.\n"
    "   پوستهٔ اجرایی روی اپ واقعی: liquid-glass-theme.css (سقف html[data-lg=\"on\"])\n"
    "   ═══════════════════════════════════════════════════════════════════════ */\n\n"
)
OUT_CSS.write_text(header + raw, encoding='utf-8')
print(f'wrote {OUT_CSS} ({OUT_CSS.stat().st_size} bytes)')

# ─── ۲) استخراج قطره‌ها و درج در پوسته ───
# توجه: نام id داخل کامنت ابتدای سند هم آمده — آخرین occurrence برچسب واقعی است
html = UP_HTML.read_text(encoding='utf-8')
scene_matches = re.findall(r'<style id="liquid-glass-scene">(.*?)</style>', html, flags=re.S)
if not scene_matches:
    print('FATAL: liquid-glass-scene style not found in demo HTML')
    sys.exit(1)
scene_css = scene_matches[-1]
print(f'scene style: {len(scene_matches)} match(es), using last ({len(scene_css)} chars)')
blobs = {}
for name in ('tl', 'tr', 'lm', 'bl', 'br'):
    m = re.search(r'\.lg-blob--' + name + r'\{[^}]*?url\(?["\']?(data:image/webp;base64,[^"\')]+)', scene_css)
    if not m:
        print(f'FATAL: blob {name} not found')
        sys.exit(1)
    blobs[name] = m.group(1)
    print(f'blob {name}: {len(blobs[name])} chars')

theme = OUT_THEME.read_text(encoding='utf-8')
missing = [k for k in ('__LG_BLOB_TL__', '__LG_BLOB_TR__', '__LG_BLOB_BL__', '__LG_BLOB_BR__') if k not in theme]
if missing:
    print(f'FATAL: placeholders missing in theme css: {missing}')
    sys.exit(1)
theme = (theme
         .replace('__LG_BLOB_TL__', blobs['tl'])
         .replace('__LG_BLOB_TR__', blobs['tr'])
         .replace('__LG_BLOB_BL__', blobs['bl'])
         .replace('__LG_BLOB_BR__', blobs['br']))
OUT_THEME.write_text(theme, encoding='utf-8')
print(f'wrote {OUT_THEME} ({OUT_THEME.stat().st_size} bytes)')

# ─── ۳) نسخهٔ مرجع ایستا ───
OUT_REF.write_text(html, encoding='utf-8')
print(f'wrote {OUT_REF} ({OUT_REF.stat().st_size} bytes)')

# ─── ۴) اعتبارسنجی نهایی آکولادها در هر دو فایل ───
for p in (OUT_CSS, OUT_THEME):
    t = re.sub(r'/\*.*?\*/', '', p.read_text(encoding='utf-8'), flags=re.S)
    o, c = t.count('{'), t.count('}')
    status = 'OK' if o == c else 'MISMATCH'
    print(f'{p.name}: open={o} close={c} -> {status}')
    if o != c:
        sys.exit(1)
print('done')
