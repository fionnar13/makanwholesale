"""اسکرین‌شات ماژول ورود داده (Excel) + سه گزارش مالی — پوستهٔ Liquid Glass"""
import time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3000'
OUT = '/home/z/my-project/download/import-finance'

import os
os.makedirs(OUT, exist_ok=True)

def shot(page, name):
    page.screenshot(path=f'{OUT}/{name}.png', full_page=False)
    print('saved', name)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.goto(BASE, wait_until='networkidle')
    time.sleep(2)
    # ورود مدیر
    if pg.locator('#phone').count() > 0:
        pg.fill('#phone', '09120000000')
        pg.fill('#password', 'Admin#1404')
        pg.get_by_role('button', name='ورود').click()
        pg.wait_for_load_state('networkidle')
        time.sleep(3)
    print('logged in')

    # ── ۱) گزارش سود و زیان ──
    pg.goto(BASE + '/#/finance-pnl', wait_until='networkidle')
    time.sleep(4)
    shot(pg, 'pnl-liquid-top')

    # ── ۲) سنین بدهی ──
    pg.goto(BASE + '/#/finance-aging', wait_until='networkidle')
    time.sleep(4)
    shot(pg, 'aging-liquid-top')

    # ── ۳) تسویه شرکا ──
    pg.goto(BASE + '/#/finance-partners', wait_until='networkidle')
    time.sleep(4)
    shot(pg, 'partners-liquid-top')
    pg.evaluate('window.scrollTo(0, 700)')
    time.sleep(1.5)
    shot(pg, 'partners-liquid-shares')

    # ── ۴) تب ورود داده (Excel) در پنل مدیریت داده‌ها ──
    pg.goto(BASE + '/#/admin-data', wait_until='networkidle')
    time.sleep(3)
    pg.get_by_text('ورود داده (Excel)').click()
    time.sleep(2)
    shot(pg, 'import-tab-cards')
    # انتخاب «محصولات» → نمای قالب + Dropzone
    pg.get_by_text('محصولات', exact=False).first.click()
    time.sleep(1.5)
    shot(pg, 'import-tab-dropzone')

    b.close()
    print('done')
