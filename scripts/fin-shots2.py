"""E2E کامل تب ورود داده — Dropzone + پیش‌نمایش ۵ ردیف + گزارش خطا + تأیید نهایی"""
import time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3000'
OUT = '/home/z/my-project/download/import-finance'

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.goto(BASE, wait_until='networkidle')
    time.sleep(2)
    if pg.locator('#phone').count() > 0:
        pg.fill('#phone', '09120000000')
        pg.fill('#password', 'Admin#1404')
        pg.get_by_role('button', name='ورود').click()
        pg.wait_for_load_state('networkidle')
        time.sleep(3)

    pg.goto(BASE + '/#/admin-data', wait_until='networkidle')
    time.sleep(3)
    pg.get_by_text('ورود داده (Excel)').click()
    time.sleep(2)
    # انتخاب دقیق کارت «محصولات» (برچسب یکتا؛ آیتم سایدبار «فروشگاه محصولات» است)
    pg.get_by_text('محصولات', exact=True).first.click()
    time.sleep(1.5)
    pg.screenshot(path=f'{OUT}/import-tab-dropzone.png')
    print('dropzone saved')

    # آپلود فایل اکسل نمایشی — ۲ ردیف معتبر + ۱ ردیف بدون نام
    pg.set_input_files('input[type=file]', '/tmp/import-demo.xlsx')
    time.sleep(4)
    pg.screenshot(path=f'{OUT}/import-tab-preview.png')
    print('preview saved')

    # تأیید و ورود نهایی — فقط ۲ ردیف معتبر
    btn = pg.get_by_role('button', name='تأیید و ورود نهایی')
    btn.click()
    time.sleep(4)
    pg.screenshot(path=f'{OUT}/import-tab-result.png')
    print('result saved')

    b.close()
    print('done')
