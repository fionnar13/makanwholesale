import time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3000'
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1280, 'height': 800})
    pg.goto(BASE, wait_until='networkidle')
    time.sleep(3)
    pg.screenshot(path='/tmp/dbg1.png')
    print('phone count:', pg.locator('#phone').count())
    if pg.locator('#phone').count() > 0:
        pg.fill('#phone', '09120000000')
        pg.fill('#password', 'Admin#1404')
        pg.get_by_role('button', name='ورود').click()
        time.sleep(6)
        pg.wait_for_load_state('networkidle')
        time.sleep(2)
        pg.screenshot(path='/tmp/dbg2.png')
        print('after login url:', pg.url)
        print('aside count:', pg.locator('aside').count())
        print('data-lg:', pg.evaluate("document.documentElement.dataset.lg"))
    b.close()
