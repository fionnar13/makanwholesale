"""تکمیلی: دونات داشبورد (اسکرول) + گزارشات با داده + تست لغزش قرص تب"""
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

def go_view(page, label, wait=3):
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
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1280, 'height': 800})
    login(pg)
    # ── دونات: اسکرول محتوای اصلی به پایین ──
    pg.evaluate('''() => {
        const m = document.querySelector('main');
        if (m) m.scrollTop = m.scrollHeight;
    }''')
    time.sleep(3)
    pg.screenshot(path=f'{OUT}/lg-polish-dashboard-donut-1280.png')
    print('shot: donut')

    # ── گزارشات با داده + جابه‌جایی قرص تب ──
    go_view(pg, 'گزارش‌ها', wait=5)
    pg.screenshot(path=f'{OUT}/lg-polish-reports-1280.png')
    print('shot: reports with data')
    # کلیک روی تب «انبار» — قرص باید به آن بلغزد
    pg.evaluate('''() => {
        const t = [...document.querySelectorAll('[data-slot="tabs-trigger"]')]
            .find(x => x.offsetParent !== null && (x.textContent || '').trim() === 'انبار');
        if (!t) throw new Error('tab not found');
        t.click();
    }''')
    time.sleep(2)
    pg.screenshot(path=f'{OUT}/lg-polish-reports-tab-inventory-1280.png')
    print('shot: reports inventory tab (pill moved)')
    b.close()
print('DONE')
