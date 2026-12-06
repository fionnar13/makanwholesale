#!/usr/bin/env python3
# اعمال fix/render-start-command روی کپی worktree ایزوله — جایگزینی دقیق رشته‌ها
import sys
from pathlib import Path

WT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('/tmp/wt-render')

def patch(path: Path, replacements: list[tuple[str, str]]) -> None:
    text = path.read_text(encoding='utf-8')
    for old, new in replacements:
        if old not in text:
            raise SystemExit(f'NOT FOUND in {path}: {old[:60]!r}')
        if text.count(old) != 1:
            raise SystemExit(f'NOT UNIQUE in {path}: {old[:60]!r} ({text.count(old)}x)')
        text = text.replace(old, new)
    path.write_text(text, encoding='utf-8')
    print(f'patched: {path}')

# ─── render.yaml ───
patch(WT / 'render.yaml', [(
    """    # ── دستور اجرا ── npm start = cross-env NODE_ENV=production next start
    startCommand: npm start
""",
    """    # ── دستور اجرا ── سرور standalone خروجی build — سازگار با output:"standalone"
    #   (برخلاف next start هشدار ناسازگاری نمی‌دهد و در زمان اجرا به devDependencies وابسته نیست)
    startCommand: NODE_ENV=production node .next/standalone/server.js
""",
)])

# ─── docs/render-deploy.md ───
patch(WT / 'docs' / 'render-deploy.md', [
    (
        """   - Web Service: `makan-store` (Node، پلن free)
   - PostgreSQL: `makan-store-db` (دیتابیس `makan_store`، پلن free)
""",
        """   - Web Service: `makan-wholesale` (Node، پلن free)
   - PostgreSQL: `makan-wholesale-db` (دیتابیس `makan_wholesale`، پلن free)
""",
    ),
    (
        'آدرس سرویس مثل `https://makan-store-xxxx.onrender.com` فعال است.',
        'آدرس سرویس مثل `https://makan-wholesale-xxxx.onrender.com` فعال است.',
    ),
    (
        'Start Command: `npm start` یعنی `cross-env NODE_ENV=production next start`.\n',
        """Start Command: `NODE_ENV=production node .next/standalone/server.js` — سرور standalone خروجی build
(اسکریپت post-build فایل‌های `.next/static` و `public` را داخل standalone کپی می‌کند). این حالت با
`output: standalone` در `next.config` سازگار است؛ برخلاف `next start` هشدار ناسازگاری نمی‌دهد و در
زمان اجرا به devDependencies وابسته نیست. (راستی‌آزمایی لوکال ۲۰۲۶-۱۲-۰۵: بوت، صفحه ورود، API ورود
و APIهای نشست‌دار — همه سبز.)

**توجه — اسکجولر داخلی در حالت standalone:** تیک خودکار بکاپ/همگام‌سازی Sheets با خطای باندل
`exceljs` به‌صورت graceful رد می‌شود (سرویس سالم می‌ماند). برای بکاپ/همگام‌سازی خودکار، cron بیرونی
به `POST /api/integrations/scheduler/tick` با هدر `x-cron-secret` وصل کنید — راهنما در `docs/integrations.md`.
""",
    ),
])

print('ALL PATCHES OK')
