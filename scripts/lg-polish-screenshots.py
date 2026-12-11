"""اسکرین‌شات پوستهٔ Liquid Glass پس از پالیش — داشبورد/تنظیمات/گزارشات/سفارش‌ها + رگرسیون کلاسیک"""
import time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3000'
OUT = '/home/z/my-project/docs/screenshots'

def login(page):
    page.goto(BASE, wait_until='networkidle')
    time.sleep(2)
    if page.locator('#phone').count() > 0:
        page.fill('#phone', '09120000000')
        page.fill('#password', 'Admin#1404')
        page.get_by_role('button', name='ورود').click()
        time.sleep(4)
        page.wait_for_load_state('networkidle')
        time.sleep(2)

def shot(page, name, full=False):
    page.screenshot(path=f'{OUT}/{name}', full_page=full)
    print('shot:', name)

def go_view(page, label, wait=3):
    """کلیک روی آیتم نمایان سایدبار (نسخهٔ مخفی شیت موبایل را نادیده می‌گیرد)"""
    page.evaluate('''(label) => {
        const btns = [...document.querySelectorAll('aside button, aside a')];
        const b = btns.find(x => (x.textContent || '').trim().includes(label) && x.offsetParent !== null);
        if (!b) throw new Error('nav not found: ' + label);
        b.click();
    }''', label)
    time.sleep(wait)
    page.wait_for_load_state('networkidle')
    time.sleep(1.5)

with sync_playwright() as p:
    browser = p.chromium.launch()
    # ── دسکتاپ ۱۲۸۰ ──
    pg = browser.new_page(viewport={'width': 1280, 'height': 800})
    login(pg)
    time.sleep(3)
    shot(pg, 'lg-polish-dashboard-1280.png', full=True)
    go_view(pg, 'گزارش‌ها', wait=4)
    shot(pg, 'lg-polish-reports-1280.png')
    go_view(pg, 'سفارش‌ها', wait=3)
    shot(pg, 'lg-polish-orders-1280.png')
    go_view(pg, 'تنظیمات یکپارچه‌سازی', wait=3)
    shot(pg, 'lg-polish-integrations-1280.png')

    # رگرسیون پوستهٔ کلاسیک — دکمهٔ سوییچ قطره در هدر
    pg.locator('button[title*="بازگشت به کلاسیک"]').click()
    time.sleep(2)
    pg.evaluate('''() => {
        const btns = [...document.querySelectorAll('aside button, aside a')];
        const b = btns.find(x => (x.textContent || '').trim().includes('داشبورد') && x.offsetParent !== null);
        b.click();
    }''')
    time.sleep(3)
    shot(pg, 'lg-polish-classic-dashboard-1280.png', full=True)
    pg.locator('button[title*="تغییر به Liquid"]').click()
    time.sleep(1)
    pg.close()

    # ── موبایل ۳۷۵ ──
    m = browser.new_page(viewport={'width': 375, 'height': 720})
    login(m)
    time.sleep(3)
    shot(m, 'lg-polish-dashboard-375.png', full=True)
    # کشوی منو → گزارش‌ها
    m.evaluate('''() => {
        const btns = [...document.querySelectorAll('header button')];
        const b = btns.find(x => x.offsetParent !== null);
        b.click();
    }''')
    time.sleep(1.5)
    m.evaluate('''() => {
        const els = [...document.querySelectorAll('[data-slot="sheet-content"] button, [data-slot="sheet-content"] a')];
        const x = els.find(e => (e.textContent || '').trim().includes('گزارش‌ها'));
        if (x) x.click(); else throw new Error('reports not found in sheet');
    }''')
    time.sleep(3)
    shot(m, 'lg-polish-reports-375.png')
    m.close()
    browser.close()
print('ALL DONE')
