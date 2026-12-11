#!/usr/bin/env python3
"""Build public/design-reference/dashboard-current.html — standalone static
replica of the real dashboard (App shell + DashboardView) with the exact
Tailwind class strings used in src/, compiled CSS injected at /*__TW__*/."""
import re, os, shutil

ROOT = '/home/z/my-project'
OUT_DIR = ROOT + '/public/design-reference'
FONT_DIR = OUT_DIR + '/fonts'
ICONS = ROOT + '/node_modules/lucide-react/dist/esm/icons'
OUT_HTML = OUT_DIR + '/dashboard-current.html'

# ── 1) fonts ──────────────────────────────────────────────────────────
os.makedirs(FONT_DIR, exist_ok=True)
FONT_WEIGHTS = [(400, 'Regular'), (500, 'Medium'), (600, 'SemiBold'), (700, 'Bold'), (900, 'Black')]
for _, name in FONT_WEIGHTS:
    shutil.copy(f'{ROOT}/node_modules/vazirmatn/fonts/webfonts/Vazirmatn-{name}.woff2', FONT_DIR)
FONT_CSS = ''.join(
    f"@font-face{{font-family:'Vazirmatn';font-style:normal;font-weight:{w};font-display:swap;"
    f"src:url('fonts/Vazirmatn-{name}.woff2') format('woff2');}}\n" for w, name in FONT_WEIGHTS)

# ── 2) lucide icons (real path data from node_modules) ────────────────
def icon(name, cls):
    src = open(f'{ICONS}/{name}.js', encoding='utf8').read()
    parts = []
    for tag, attrs in re.findall(r'\["(\w+)",\s*\{([^}]*)\}\]', src):
        a = ' '.join(f'{k}="{v}"' for k, v in re.findall(r'(\w+):\s*"([^"]*)"', attrs))
        parts.append(f'<{tag} {a}></{tag}>' if tag not in ('path', 'rect', 'circle', 'line', 'polyline', 'polygon') else f'<{tag} {a}/>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" '
            f'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" '
            f'class="{cls}" aria-hidden="true">{"".join(parts)}</svg>')

# ── 3) Persian formatting (mirror of src/lib/format.ts) ───────────────
FA = str.maketrans('0123456789', '۰۱۲۳۴۵۶۷۸۹')
def fa(n):
    return f'{n:,}'.replace(',', '٬').translate(FA)
def toman(rls):
    return f'{fa(round(rls / 10))} تومان'
def short(v):
    if v >= 1_000_000_000: return f'{fa(round(v / 1_000_000_000))} میلیارد'
    if v >= 1_000_000: return f'{fa(round(v / 1_000_000))} م'
    if v >= 1000: return f'{fa(round(v / 1000))} ه'
    return fa(v)

# ── 4) real design data from src/ ─────────────────────────────────────
NAV = [
    ('عملیات روزانه', [
        ('layout-dashboard', 'داشبورد', 'emerald', True),
        ('handshake', 'پنل شریک تجاری', 'teal', False),
        ('smartphone', 'اپ ویزیتور', 'orange', False),
        ('bike', 'اپ راننده', 'cyan', False),
        ('route', 'مأموریت‌های پخش', 'violet', False),
        ('clipboard-list', 'سفارش‌ها', 'sky', False),
        ('map', 'بازدیدها و حضور', 'teal', False),
        ('rotate-ccw', 'مرجوعی کالا', 'rose', False),
    ]),
    ('پایه و کاتالوگ', [
        ('store', 'فروشگاه محصولات', 'amber', False),
        ('building-2', 'مشتریان', 'violet', False),
        ('package', 'کاتالوگ محصولات', 'indigo', False),
        ('warehouse', 'انبار و موجودی', 'cyan', False),
        ('truck', 'تأمین‌کنندگان', 'lime', False),
        ('map', 'مناطق فروش', 'teal', False),
    ]),
    ('مالی و تحلیل', [
        ('receipt', 'مالی و حساب‌ها', 'emerald', False),
        ('bar-chart-3', 'گزارش‌ها', 'fuchsia', False),
    ]),
    ('سیستم', [
        ('message-square', 'پیام‌ها', 'sky', False),
        ('database', 'پنل مدیریت داده‌ها', 'amber', False),
        ('plug', 'تنظیمات یکپارچه‌سازی', 'emerald', False),
        ('user-cog', 'کاربران و نقش‌ها', 'violet', False),
        ('file-clock', 'سوابق سیستم', 'stone', False),
    ]),
]
ICON_TONE = {
    'emerald': 'bg-emerald-500/15 text-emerald-400', 'amber': 'bg-amber-500/15 text-amber-400',
    'sky': 'bg-sky-500/15 text-sky-400', 'rose': 'bg-rose-500/15 text-rose-400',
    'violet': 'bg-violet-500/15 text-violet-400', 'teal': 'bg-teal-500/15 text-teal-400',
    'indigo': 'bg-indigo-500/15 text-indigo-400', 'cyan': 'bg-cyan-500/15 text-cyan-400',
    'lime': 'bg-lime-500/15 text-lime-400', 'fuchsia': 'bg-fuchsia-500/15 text-fuchsia-400',
    'orange': 'bg-orange-500/15 text-orange-400', 'stone': 'bg-white/10 text-stone-300',
}
STATUS_BADGE_CLASS = {
    'SUBMITTED': 'bg-amber-100 text-amber-800', 'RESERVED': 'bg-teal-100 text-teal-800',
    'CONFIRMED': 'bg-emerald-100 text-emerald-800', 'CREDIT_APPROVED': 'bg-lime-100 text-lime-800',
    'PAID': 'bg-emerald-600 text-white', 'PICKING': 'bg-orange-100 text-orange-800',
    'READY_FOR_DISPATCH': 'bg-yellow-100 text-yellow-800', 'DISPATCHED': 'bg-violet-100 text-violet-800',
    'DELIVERED': 'bg-emerald-100 text-emerald-900', 'COMPLETED': 'bg-green-100 text-green-900',
    'CANCELLED': 'bg-rose-100 text-rose-800', 'REJECTED': 'bg-red-100 text-red-800',
}
STATUS_LABELS = {
    'SUBMITTED': 'ثبت‌شده', 'RESERVED': 'رزرو شده', 'CONFIRMED': 'تأیید شده',
    'CREDIT_APPROVED': 'اعتبار تأیید شده', 'PAID': 'پرداخت شده', 'PICKING': 'در حال آماده‌سازی',
    'READY_FOR_DISPATCH': 'آماده ارسال', 'DISPATCHED': 'ارسال شده', 'DELIVERED': 'تحویل شده',
    'COMPLETED': 'کامل شده', 'CANCELLED': 'لغو شده', 'REJECTED': 'رد شده',
}
STATUS_COUNTS = {'SUBMITTED': 5, 'RESERVED': 3, 'CONFIRMED': 4, 'CREDIT_APPROVED': 1, 'PAID': 8,
                 'PICKING': 6, 'READY_FOR_DISPATCH': 4, 'DISPATCHED': 9, 'DELIVERED': 17,
                 'COMPLETED': 38, 'CANCELLED': 2, 'REJECTED': 1}
# KPI cards — (label, tone, value_html, hint)
KPIS = [
    ('فروش امروز (فاکتور شده)', 'good', toman(486_200_000), f'{fa(12)} فاکتور'),
    ('فروش ماه جاری', 'good', toman(9_480_500_000), f'{fa(213)} فاکتور'),
    ('خرید ماه جاری', 'default', toman(7_120_000_000), 'از تأمین‌کنندگان'),
    ('سود ناخالص تخمینی ماه', 'good', toman(1_386_400_000), 'بر مبنای بهای تمام‌شده لات‌های خروجی'),
    ('دریافت امروز', 'good', toman(322_000_000), f'{fa(7)} دریافت'),
    ('بدهی مشتریان (مطالبات)', 'warn', toman(2_315_000_000), f'بستانکاری: {toman(845_000_000)}'),
    ('سفارش‌های جدید', 'warn', fa(5), 'در انتظار اقدام — شامل ثبت‌شده و رزرو'),
    ('موجودی قابل فروش', 'default', f'{fa(12_480)} پایه', f'{fa(43)} مشتری فعال در ۳۰ روز'),
]
TONE_CLASS = {'default': 'border-t-stone-300', 'good': 'border-t-emerald-500',
              'warn': 'border-t-amber-500', 'bad': 'border-t-rose-500'}
LOW_STOCK = [  # (name, available, unit, reorder)
    ('روغن سرخ‌کردنی خانواده ۱۰ لیتری', 24, 'کارتن', 60),
    ('شکر سفید بسته‌بندی ۵ کیلویی', 118, 'کیس', 150),
    ('رب گوجه‌فرنگی ۸۰۰ گرمی', 41, 'کارتن', 80),
    ('برنج ایرانی طارم ۱۰ کیلویی', 9, 'کیس', 40),
    ('پودر شوینده ۴ کیلویی', 66, 'کارتن', 70),
    ('مرغ گوشت‌منجمد ۲۰ کیلویی', 15, 'شانه', 25),
]
EXPIRED = [('ماست موسیر ۹۰۰ گرمی — بچ MB-240918', 'منقضی! ۳۲ پایه'),
           ('پنیر لیقوان ۴۰۰ گرمی — بچ LQ-240877', 'منقضی! ۱۸ پایه')]
NEAR_EXP = [('شیر پرچرب ۱ لیتری — بچ MK-251112', 'انقضا: ۱۴۰۵/۰۹/۲۵ — ۴۸ پایه'),
            ('نوشیدنی مالت — بچ MT-251201', 'انقضا: ۱۴۰۵/۱۰/۰۱ — ۱۲۰ پایه'),
            ('خامه پاستوریزه — بچ KH-251115', 'انقضا: ۱۴۰۵/۰۹/۲۸ — ۲۶ پایه')]
VISITORS = [('رضا محمدی', 34, 1_284_000_000), ('حسین کریمی', 27, 962_500_000),
            ('علی رضایی', 21, 731_200_000), ('مهدی توکلی', 16, 508_700_000)]

# ── 5) chart svg (static replica of the recharts AreaChart) ───────────
W, H, PAD_L, PAD_R, PAD_T, PAD_B = 1000, 260, 20, 84, 12, 34
SALES = [612, 448, 730, 392, 560, 815, 468, 540, 622, 733, 519, 608, 884, 952]   # میلیون ریال
COLL = [310, 255, 420, 180, 305, 460, 240, 300, 355, 420, 270, 330, 455, 510]
MAXV = 1_000_000_000
N = len(SALES)
def x(i): return W - PAD_R - i * (W - PAD_L - PAD_R) / (N - 1)   # XAxis reversed: روز ۱ سمت راست
def y(v): return PAD_T + (1 - (v * 1e6) / MAXV) * (H - PAD_T - PAD_B)
def path(vals):
    pts = [(x(i), y(vals[i])) for i in range(N)]
    d = f'M {pts[0][0]:.1f} {pts[0][1]:.1f}'
    for i in range(1, N):
        mx = (pts[i - 1][0] + pts[i][0]) / 2
        d += f' C {mx:.1f} {pts[i-1][1]:.1f}, {mx:.1f} {pts[i][1]:.1f}, {pts[i][0]:.1f} {pts[i][1]:.1f}'
    return d
def area(vals):
    return path(vals) + f' L {x(N-1):.1f} {H-PAD_B} L {x(0):.1f} {H-PAD_B} Z'
grid = ''.join(f'<line x1="{PAD_L}" y1="{y(k*200):.1f}" x2="{W-PAD_R}" y2="{y(k*200):.1f}" stroke="#e7e5e4" stroke-dasharray="3 3"/>' for k in range(6))  # y() بر حسب میلیون ریال
# برچسب‌ها به‌صورت HTML مطلق روی نمودار — خواناتر و مطمئن‌تر از <text> در مقیاس ناهمگن
ylabels = ''.join(f'<span style="position:absolute;right:0;top:{y(k*200)/H*100:.2f}%;transform:translateY(-50%);font-size:10px;color:#666;white-space:nowrap">{short(k*200_000_000)}</span>' for k in range(6))
xticks = ''.join(f'<span style="position:absolute;left:{x(i)/W*100:.2f}%;bottom:0;transform:translateX(-50%);font-size:11px;color:#666">{fa(i+1)}</span>' for i in range(N))
chart_svg = f'''<div dir="ltr" style="position:relative;height:260px">
<svg viewBox="0 0 {W} {H}" width="100%" height="260" preserveAspectRatio="none" role="img" aria-label="نمودار روند فروش و وصول" style="display:block">
<defs>
<linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#059669" stop-opacity="0.35"/><stop offset="100%" stop-color="#059669" stop-opacity="0.05"/></linearGradient>
<linearGradient id="gCol" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#d97706" stop-opacity="0.3"/><stop offset="100%" stop-color="#d97706" stop-opacity="0.05"/></linearGradient>
</defs>
{grid}
<path d="{area(SALES)}" fill="url(#gSales)"/><path d="{path(SALES)}" fill="none" stroke="#059669" stroke-width="2" vector-effect="non-scaling-stroke"/>
<path d="{area(COLL)}" fill="url(#gCol)"/><path d="{path(COLL)}" fill="none" stroke="#d97706" stroke-width="2" vector-effect="non-scaling-stroke"/>
</svg>
<div dir="ltr" style="position:absolute;inset:0;pointer-events:none;padding-right:6px">
{ylabels}
{xticks}
</div>
</div>
<div dir="rtl" class="flex items-center justify-center gap-6 mt-1 text-xs text-muted-foreground">
<span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-[#059669] inline-block"></span> فروش</span>
<span class="flex items-center gap-1.5"><span class="h-2.5 w-2.5 rounded-sm bg-[#d97706] inline-block"></span> وصول</span>
</div>'''

# ── 6) HTML fragments ─────────────────────────────────────────────────
sidebar_groups = []
for gname, items in NAV:
    btns = []
    for iname, label, tone, active in items:
        base = 'group flex items-center gap-2.5 rounded-lg px-2 h-10 text-sm transition-colors'
        state = ('bg-primary text-primary-foreground font-medium' if active
                 else 'text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground')
        frame = ('grid place-items-center h-7 w-7 rounded-lg shrink-0 transition-colors bg-white/20 text-white' if active
                 else 'grid place-items-center h-7 w-7 rounded-lg shrink-0 transition-colors ' + ICON_TONE[tone])
        cur = ' aria-current="page"' if active else ''
        btns.append(f'''<button{cur} title="{label}" class="{base} {state}"><span aria-hidden="true" class="{frame}">{icon(iname, 'h-4 w-4')}</span><span class="truncate">{label}</span></button>''')
    sidebar_groups.append(f'''<div><div class="px-2 pb-1.5 text-[10px] font-bold text-sidebar-foreground/50 tracking-wide">{gname}</div><div class="grid gap-0.5">{''.join(btns)}</div></div>''')

kpi_cards = ''.join(f'''<div class="rounded-xl border border-t-4 {TONE_CLASS[t]} bg-card p-4 shadow-sm">
<div class="text-xs text-muted-foreground">{lb}</div>
<div class="text-lg font-bold mt-1.5">{v}</div>
<div class="text-xs text-muted-foreground mt-1">{h}</div>
</div>''' for lb, t, v, h in KPIS)

status_chips = ''.join(f'''<div class="flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 bg-stone-50">
<span class="inline-flex items-center justify-center rounded-md border border-transparent px-2 py-0.5 text-xs font-medium {STATUS_BADGE_CLASS[k]}">{STATUS_LABELS[k]}</span>
<span class="text-sm font-bold">{fa(STATUS_COUNTS[k])}</span>
</div>''' for k in STATUS_LABELS)

low_rows = ''.join(f'''<tr data-slot="table-row" class="hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors">
<td data-slot="table-cell" class="p-2 align-middle whitespace-nowrap text-sm">{n}</td>
<td data-slot="table-cell" class="p-2 align-middle whitespace-nowrap"><span class="text-rose-600 font-bold">{fa(a)}</span> {u}</td>
<td data-slot="table-cell" class="p-2 align-middle whitespace-nowrap text-sm">{fa(r)}</td>
</tr>''' for n, a, u, r in LOW_STOCK)
exp_rows = ''.join(f'''<div class="flex items-center justify-between rounded-lg bg-rose-50 border border-rose-100 px-2.5 py-2 mb-1.5"><span>{t}</span><span class="text-rose-700 font-bold">{s}</span></div>''' for t, s in EXPIRED)
near_rows = ''.join(f'''<div class="flex items-center justify-between rounded-lg bg-amber-50 border border-amber-100 px-2.5 py-2 mb-1.5"><span>{t}</span><span class="text-amber-700">{s}</span>''' + '</div>' for t, s in NEAR_EXP)
vis_rows = ''.join(f'''<tr data-slot="table-row" class="hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors">
<td data-slot="table-cell" class="p-2 align-middle whitespace-nowrap text-sm">{n}</td>
<td data-slot="table-cell" class="p-2 align-middle whitespace-nowrap"><span>{fa(o)}</span></td>
<td data-slot="table-cell" class="p-2 align-middle whitespace-nowrap"><span class="font-bold" title="{fa(m)} ریال">{toman(m)}</span></td>
</tr>''' for n, o, m in VISITORS)

HTML = f'''<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>داشبورد — نسخهٔ مرجع طراحی (Classic فعلی)</title>
<!--
  مرجع ایستا برای بازطراحی کارفرما — بازتولید وفادار پوستهٔ App.tsx + DashboardView.tsx روی شاخهٔ main
  همهٔ کلاس‌ها عیناً همان کلاس‌های Tailwind پروژه‌اند؛ CSS پایین با کامپایلر رسمی Tailwind 4 تولید شده است.
  داده‌ها نمونهٔ نمایشی‌اند (ارقام فروش/موجودی واقعی نیستند).
-->
<style>
{FONT_CSS}
body{{font-family:'Vazirmatn','Vazirmatn FD',ui-sans-serif,system-ui,sans-serif;letter-spacing:0;}}
</style>
<style>
/*__TW__*/
</style>
</head>
<body class="bg-background text-foreground">
<div class="h-dvh overflow-hidden flex flex-col bg-stone-100">
  <!-- ═══ Header (Topbar) — App.tsx:355 ═══ -->
  <header class="sticky top-0 z-40 h-14 bg-sidebar text-sidebar-foreground shadow-sm flex items-center gap-3 px-3 md:px-5">
    <button class="lg:hidden inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all h-9 size-9 hover:bg-sidebar-accent" aria-label="باز کردن منو">{icon('menu', 'h-5 w-5')}</button>
    <button class="flex items-center gap-2 text-base font-bold" title="سامانه بنکداری هوشمند">
      <span class="grid place-items-center h-8 w-8 rounded-lg bg-primary text-primary-foreground text-sm font-black">ب</span>
      <span>بنکداری هوشمند</span>
    </button>
    <div class="flex-1"></div>
    <button class="hidden md:flex items-center gap-2 rounded-lg bg-sidebar-accent px-3 h-9 text-sm text-sidebar-foreground/80 hover:text-sidebar-foreground">
      {icon('search', 'h-4 w-4')}<span>جستجو…</span>
    </button>
    <button class="relative inline-flex items-center justify-center rounded-md text-sm font-medium transition-all size-9 hover:bg-sidebar-accent" aria-label="اعلان‌ها">
      {icon('bell', 'h-5 w-5')}
      <span class="absolute -top-0.5 -left-0.5 grid place-items-center h-5 min-w-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold">{fa(3)}</span>
    </button>
    <button class="flex items-center gap-2 rounded-lg px-2 h-9 hover:bg-sidebar-accent" aria-label="حساب کاربری">
      <span class="grid place-items-center rounded-full bg-emerald-600 text-white font-bold shrink-0 overflow-hidden h-7 w-7 text-xs" aria-hidden="true">م</span>
      <span class="text-sm hidden sm:inline">مدیر سیستم</span>
      {icon('chevron-down', 'h-4 w-4 text-sidebar-foreground/70')}
    </button>
  </header>

  <div class="flex flex-1 min-h-0">
    <!-- ═══ Sidebar دسکتاپ — App.tsx:481 ═══ -->
    <aside class="hidden lg:flex flex-col w-60 shrink-0 bg-sidebar text-sidebar-foreground overflow-hidden">
      <nav class="flex-1 min-h-0 overflow-y-auto scrollbar-none py-4 px-3 flex flex-col gap-5" aria-label="منوی اصلی">
        {''.join(sidebar_groups)}
        <div class="mt-auto px-2 pt-4 text-[10px] text-sidebar-foreground/40">مدیر سیستم — مدیر ارشد</div>
      </nav>
    </aside>

    <!-- ═══ Main + Container — App.tsx:487 ═══ -->
    <main class="flex-1 min-w-0 overflow-y-auto scrollbar-none">
      <div class="p-4 md:p-6 max-w-[1400px] mx-auto">
        <!-- ═══ DashboardView — شاخص‌های اصلی ═══ -->
        <div class="grid gap-6">
          <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
            {kpi_cards}
          </div>

          <!-- وضعیت سفارش‌ها -->
          <div class="rounded-xl border bg-card p-4">
            <div class="text-sm font-bold mb-3">وضعیت سفارش‌ها</div>
            <div class="flex flex-wrap gap-2">
              {status_chips}
            </div>
            <button class="text-xs text-emerald-700 hover:underline mt-3">رفتن به سفارش‌ها ←</button>
          </div>

          <!-- نمودار -->
          <div class="rounded-xl border bg-card p-4" dir="ltr">
            <div class="text-sm font-bold mb-3" dir="rtl">روند فروش و وصول مطالبات — ۱۴ روز اخیر</div>
            {chart_svg}
          </div>

          <div class="grid lg:grid-cols-2 gap-4">
            <!-- کم‌موجودی -->
            <div class="rounded-xl border bg-card overflow-hidden">
              <div class="flex items-center gap-2 px-4 py-3 border-b">
                {icon('triangle-alert', 'h-4 w-4 text-amber-500')}
                <span class="text-sm font-bold">کالاهای رو به اتمام</span>
                <span class="text-xs text-muted-foreground">({fa(6)} مورد)</span>
              </div>
              <div class="relative w-full overflow-x-auto"><table data-slot="table" class="w-full caption-bottom text-sm">
                <thead data-slot="table-header" class="[&amp;_tr]:border-b"><tr data-slot="table-row" class="hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors bg-stone-50 hover:bg-stone-50">
                  <th data-slot="table-head" class="text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap">کالا</th>
                  <th data-slot="table-head" class="text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap">قابل فروش</th>
                  <th data-slot="table-head" class="text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap">نقطه سفارش</th>
                </tr></thead>
                <tbody data-slot="table-body" class="[&amp;_tr:last-child]:border-0">{low_rows}</tbody>
              </table></div>
            </div>

            <!-- انقضا -->
            <div class="rounded-xl border bg-card overflow-hidden">
              <div class="flex items-center gap-2 px-4 py-3 border-b">
                {icon('triangle-alert', 'h-4 w-4 text-orange-500')}
                <span class="text-sm font-bold">نزدیک انقضا / منقضی</span>
                <span class="text-xs text-muted-foreground">({fa(5)} بچ)</span>
              </div>
              <div class="max-h-56 overflow-y-auto p-2 text-xs">
                {exp_rows}
                {near_rows}
              </div>
            </div>
          </div>

          <!-- عملکرد ویزیتورها -->
          <div class="rounded-xl border bg-card overflow-hidden">
            <div class="px-4 py-3 border-b text-sm font-bold">عملکرد ویزیتورها — ماه جاری (سفارش‌های ثبت‌شده)</div>
            <div class="relative w-full overflow-x-auto"><table data-slot="table" class="w-full caption-bottom text-sm">
              <thead data-slot="table-header" class="[&amp;_tr]:border-b"><tr data-slot="table-row" class="hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors bg-stone-50 hover:bg-stone-50">
                <th data-slot="table-head" class="text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap">ویزیتور</th>
                <th data-slot="table-head" class="text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap">تعداد سفارش</th>
                <th data-slot="table-head" class="text-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap">مبلغ</th>
              </tr></thead>
              <tbody data-slot="table-body" class="[&amp;_tr:last-child]:border-0">{vis_rows}</tbody>
            </table></div>
          </div>
        </div>

        <!-- ═══ Footer — App.tsx:490 ═══ -->
        <footer class="mt-auto pt-8 pb-4 text-center text-xs text-stone-400">
          بنکداری هوشمند — سامانه مدیریت B2B بنکداری مواد غذایی | نسخهٔ مرجع ایستا برای بازطراحی — داده‌ها نمونه‌اند
        </footer>
      </div>
    </main>
  </div>
</div>
</body>
</html>
'''

os.makedirs(OUT_DIR, exist_ok=True)
open(OUT_HTML, 'w', encoding='utf8').write(HTML)
print('written', OUT_HTML, len(HTML), 'bytes')
