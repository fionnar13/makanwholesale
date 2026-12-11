"""دو اسکرین‌شات تکمیلی: دونات با دادهٔ واقعی + چیپ فعال پس از انتخاب دسته"""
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
        page.wait_for_load_state('networkidle')
        time.sleep(3)


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1280, 'height': 800})
    login(pg)

    # ۱) دونات داشبورد با داده — اسکرول به کارت نمودار
    pg.evaluate('''() => {
        const btns = [...document.querySelectorAll('aside button, aside a')];
        const el = btns.find(x => (x.textContent || '').trim().includes('داشبورد') && x.offsetParent !== null);
        if (el) el.click();
    }''')
    time.sleep(4)
    pg.wait_for_load_state('networkidle')
    pg.evaluate('''() => {
        const m = document.querySelector('main');
        if (m) m.scrollTop = m.scrollHeight;
    }''')
    time.sleep(3)
    pg.screenshot(path=f'{OUT}/lgfinal-dashboard-donut-1280.png')
    print('shot: dashboard donut WITH data')

    # ۲) فروشگاه — انتخاب دسته از منو → چیپ is-active
    pg.evaluate('''() => {
        const btns = [...document.querySelectorAll('aside button, aside a')];
        const el = btns.find(x => (x.textContent || '').trim().includes('فروشگاه محصولات') && x.offsetParent !== null);
        if (el) el.click();
    }''')
    time.sleep(4)
    pg.wait_for_load_state('networkidle')
    pg.evaluate('''() => {
        const t = [...document.querySelectorAll('[data-slot="select-trigger"]')]
            .find(x => x.offsetParent !== null && (x.textContent || '').includes('دسته‌بندی'));
        if (!t) throw new Error('trigger not found');
        t.click();
    }''')
    time.sleep(1.5)
    picked = pg.evaluate('''() => {
        const items = [...document.querySelectorAll('[data-slot="select-item"]')];
        const it = items.find(x => (x.textContent || '').trim() !== 'همه دسته‌ها' && !x.hasAttribute('data-disabled'));
        if (!it) return 'none';
        const name = (it.textContent || '').trim();
        it.click();
        return name;
    }''')
    time.sleep(2.5)
    pg.screenshot(path=f'{OUT}/lgfinal-storefront-filtered-1280.png')
    print(f'shot: storefront filtered — picked: {picked}')
    b.close()

print('DONE')
