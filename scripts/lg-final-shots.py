"""اسکرین‌شات‌های ماموریت نهایی Liquid Glass:
دونات با داده، حالت خالی دونات (دخالت در پاسخ API)، فروشگاه با فیلترهای کشویی،
تب‌های غیرفعال شیشه‌ای + هاور، موبایل ۳۷۵px و سانتیِ پوستهٔ کلاسیک.
"""
import json
import time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3000'
OUT = '/home/z/my-project/docs/screenshots'

ZERO_KEYS = [
    'salesTodayRls', 'salesTodayCount', 'salesMonthRls', 'salesMonthCount',
    'purchaseMonthRls', 'cogsMonthRls', 'grossProfitMonthRls',
    'receiptsTodayRls', 'receiptsTodayCount', 'totalDebtRls', 'totalCreditRls',
    'newOrders', 'awaitingDispatch', 'totalAvailableBase', 'activeCustomers30d',
]


def login(page):
    page.goto(BASE, wait_until='networkidle')
    time.sleep(2)
    if page.locator('#phone').count() > 0:
        page.fill('#phone', '09120000000')
        page.fill('#password', 'Admin#1404')
        page.get_by_role('button', name='ورود').click()
        page.wait_for_load_state('networkidle')
        time.sleep(3)


def go_view(page, label, wait=4):
    # موبایل: منوی کناری داخل Sheet است — ابتدا دکمهٔ همبرگری باز شود
    is_mobile = page.evaluate('() => window.innerWidth < 768')
    if is_mobile:
        hb = page.locator('button[aria-label="باز کردن منو"]')
        if hb.count() > 0 and hb.is_visible():
            hb.click()
            time.sleep(1.2)
    clicked = page.evaluate('''(label) => {
        const btns = [...document.querySelectorAll('aside button, aside a, [data-slot="sheet-content"] button, [data-slot="sheet-content"] a')];
        const b = btns.find(x => (x.textContent || '').trim().includes(label) && x.offsetParent !== null);
        if (!b) return false;
        b.click();
        return true;
    }''', label)
    if not clicked:
        raise RuntimeError('nav not found: ' + label)
    time.sleep(wait)
    page.wait_for_load_state('networkidle')
    time.sleep(1.5)


def scroll_main(page, to_bottom=True):
    page.evaluate('''(bottom) => {
        const m = document.querySelector('main');
        if (m) m.scrollTop = bottom ? m.scrollHeight : 0;
    }''', to_bottom)
    time.sleep(2)


with sync_playwright() as p:
    b = p.chromium.launch()

    # ═══ دسکتاپ ۱۲۸۰ ═══
    pg = b.new_page(viewport={'width': 1280, 'height': 800})
    login(pg)

    # ── ۱) دونات داشبورد با دادهٔ واقعی دمو ──
    go_view(pg, 'داشبورد', wait=4)
    scroll_main(pg)
    pg.screenshot(path=f'{OUT}/lgfinal-dashboard-donut-1280.png')
    print('shot 1: dashboard donut (with data)')

    # دادهٔ واقعی → صفر کردن برای حالت خالی دونات
    payload = pg.evaluate('''async () => {
        const r = await fetch('/api/dashboard', { credentials: 'include' });
        const j = await r.json();
        return j;
    }''')
    d = payload.get('data') or payload
    for k in ZERO_KEYS:
        if k in d:
            d[k] = 0
    d['chart'] = [{'day': c.get('day', ''), 'sales': 0, 'collections': 0} for c in (d.get('chart') or [])]
    d['statusCounts'] = {}
    d['lowStock'] = []
    d['nearExpiryLots'] = []
    d['expiredLots'] = []
    empty_body = json.dumps(payload)

    def fulfill_empty(route):
        route.fulfill(status=200, content_type='application/json', body=empty_body)

    pg.route('**/api/dashboard', fulfill_empty)
    pg.evaluate('''() => { const m = document.querySelector('main'); if (m) m.scrollTop = 0; }''')
    pg.reload(wait_until='networkidle')
    time.sleep(3)
    scroll_main(pg)
    pg.screenshot(path=f'{OUT}/lgfinal-dashboard-donut-empty-1280.png')
    print('shot 2: dashboard donut empty-state ring')
    pg.unroute('**/api/dashboard')

    # ── ۲) فروشگاه: فیلترهای کشویی بسته ──
    go_view(pg, 'فروشگاه محصولات', wait=4)
    time.sleep(2)
    pg.screenshot(path=f'{OUT}/lgfinal-storefront-closed-1280.png')
    print('shot 3: storefront dropdown triggers')

    # ── ۳) منوی باز دسته‌بندی — شیشه‌ای lg-glass + lg-option ──
    pg.evaluate('''() => {
        const t = [...document.querySelectorAll('[data-slot="select-trigger"]')]
            .find(x => x.offsetParent !== null && (x.textContent || '').includes('دسته‌بندی'));
        if (!t) throw new Error('category trigger not found');
        t.click();
    }''')
    time.sleep(1.5)
    pg.screenshot(path=f'{OUT}/lgfinal-storefront-menu-open-1280.png')
    print('shot 4: storefront category menu open')
    pg.keyboard.press('Escape')
    time.sleep(1)

    # ── ۴) انتخاب یک دسته — چیپ فعال is-active + بسته شدن برند روی همان دسته ──
    cat_ok = pg.evaluate('''() => {
        const items = [...document.querySelectorAll('[data-slot="select-item"]')];
        const it = items.find(x => (x.textContent || '').trim() !== 'همه دسته‌ها' && !x.getAttribute('aria-disabled'));
        if (!it) return false;
        it.click();
        return true;
    }''')
    time.sleep(2)
    pg.screenshot(path=f'{OUT}/lgfinal-storefront-filtered-1280.png')
    print(f'shot 5: storefront filtered (category active chip) — picked: {cat_ok}')

    # ── ۵) تب‌های غیرفعال در پنل مدیریت داده‌ها + هاور ──
    go_view(pg, 'پنل مدیریت داده‌ها', wait=5)
    time.sleep(2)
    pg.screenshot(path=f'{OUT}/lgfinal-admin-tabs-1280.png')
    print('shot 6: admin data tabs (inactive glass buttons)')
    # هاور روی یکی از تب‌های غیرفعال
    pg.evaluate('''() => {
        const t = [...document.querySelectorAll('[data-slot="tabs-trigger"][data-state="inactive"]')]
            .find(x => x.offsetParent !== null);
        if (t) { t.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); t.focus(); }
    }''')
    time.sleep(1)
    box = pg.evaluate('''() => {
        const l = document.querySelector('[data-slot="tabs-list"]');
        if (!l) return null;
        const r = l.getBoundingClientRect();
        return { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 10), width: Math.min(900, r.width + 16), height: r.height + 20 };
    }''')
    if box:
        pg.screenshot(path=f'{OUT}/lgfinal-admin-tabs-hover-1280.png', clip=box)
    else:
        pg.screenshot(path=f'{OUT}/lgfinal-admin-tabs-hover-1280.png')
    print('shot 7: admin tabs hover state')
    pg.close()

    # ═══ موبایل ۳۷۵ ═══
    m = b.new_page(viewport={'width': 375, 'height': 720})
    login(m)
    go_view(m, 'فروشگاه محصولات', wait=4)
    time.sleep(2)
    m.screenshot(path=f'{OUT}/lgfinal-storefront-mobile-375.png')
    print('shot 8: storefront mobile 375')
    m.evaluate('''() => {
        const t = [...document.querySelectorAll('[data-slot="select-trigger"]')]
            .find(x => x.offsetParent !== null && (x.textContent || '').includes('دسته‌بندی'));
        if (!t) throw new Error('category trigger not found');
        t.click();
    }''')
    time.sleep(1.5)
    m.screenshot(path=f'{OUT}/lgfinal-storefront-mobile-menu-375.png')
    print('shot 9: storefront mobile menu open')
    m.keyboard.press('Escape')
    time.sleep(1)

    go_view(m, 'داشبورد', wait=4)
    scroll_main(m)
    m.screenshot(path=f'{OUT}/lgfinal-dashboard-mobile-375.png')
    print('shot 10: dashboard mobile donut')
    m.close()

    # ═══ سانتیِ پوستهٔ کلاسیک — فروشگاه باید مثل قبل سبز بماند ═══
    c = b.new_page(viewport={'width': 1280, 'height': 800})
    login(c)
    c.evaluate('''() => {
        const btn = document.querySelector('button[aria-label="پوستهٔ شیشه‌ای مایع"]');
        if (!btn) throw new Error('skin toggle not found');
        btn.click();
    }''')
    time.sleep(1.5)
    go_view(c, 'فروشگاه محصولات', wait=4)
    time.sleep(2)
    c.screenshot(path=f'{OUT}/lgfinal-storefront-classic-1280.png')
    print('shot 11: storefront CLASSIC (unchanged green)')
    c.close()
    b.close()

print('DONE')
