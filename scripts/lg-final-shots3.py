"""اسکرین‌شات دقیق کارت دونات (وسط‌چین) با دادهٔ واقعی"""
import time
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:3000'
OUT = '/home/z/my-project/docs/screenshots'

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width': 1280, 'height': 800})
    pg.goto(BASE, wait_until='networkidle')
    time.sleep(2)
    if pg.locator('#phone').count() > 0:
        pg.fill('#phone', '09120000000')
        pg.fill('#password', 'Admin#1404')
        pg.get_by_role('button', name='ورود').click()
        pg.wait_for_load_state('networkidle')
        time.sleep(3)
    time.sleep(3)
    # کارت دونات را وسط ویوپورت بیاور
    pg.evaluate('''() => {
        const cards = [...document.querySelectorAll('main .rounded-xl')];
        const card = cards.find(c => (c.textContent || '').includes('ترکیب فروش و وصول'));
        if (!card) throw new Error('donut card not found');
        card.scrollIntoView({ block: 'center' });
    }''')
    time.sleep(3)
    box = pg.evaluate('''() => {
        const cards = [...document.querySelectorAll('main .rounded-xl')];
        const card = cards.find(c => (c.textContent || '').includes('ترکیب فروش و وصول'));
        const r = card.getBoundingClientRect();
        return { x: r.x - 6, y: Math.max(0, r.y - 6), width: r.width + 12, height: r.height + 12 };
    }''')
    pg.screenshot(path=f'{OUT}/lgfinal-donut-card-1280.png', clip=box)
    print('shot: donut card centered')
    b.close()

print('DONE')
