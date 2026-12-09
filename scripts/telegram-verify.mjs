#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// راستی‌آزمایی اتصال تلگرام — d5-اصلاحیه (توکن ۴۰۱ + Chat ID اشتباه کانال)
//
// اجرا (بعد از گرفتن توکن جدید از @BotFather):
//   node scripts/telegram-verify.mjs --token "123:ABC" --chat -1001234567890
//   node scripts/telegram-verify.mjs --token "123:ABC" --chat @channel_username
//   node scripts/telegram-verify.mjs --token "123:ABC" --chat -1001234567890 --send "تست"
//   node scripts/telegram-verify.mjs --chat -1001234567890            (توکن از env TELEGRAM_BOT_TOKEN)
//
// گام‌ها:
//   ۱) getMe   — اعتبار توکن (خطای ۴۰۱ = توکن باطل یا اشتباه)
//   ۲) getChat — دسترسی بات به مقصد + گرفتن شناسهٔ عددی کانال (برای @username یا -100…)
//   ۳) sendMessage اختیاری با --send — آزمایش نهایی ارسال
//
// خروجی هر گام PASS/FAIL با پیام فارسی قابل‌اقدام؛ کد خروج ۰ یعنی همهٔ گام‌ها سبز.
// این اسکریپت فقط-خواندنی است مگر با --send؛ هیچ مقداری را در دیتابیس نمی‌نویسد.
// ─────────────────────────────────────────────────────────────────────────────
const args = process.argv.slice(2)
const read = (name) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : null
}
const TOKEN = read('--token') || process.env.TELEGRAM_BOT_TOKEN || ''
const CHAT = read('--chat') || ''
const SEND = read('--send')
const BASE = 'https://api.telegram.org'

if (!TOKEN || !CHAT || args.includes('--help') || args.includes('-h')) {
  console.log('استفاده: node scripts/telegram-verify.mjs --token "123:ABC" --chat -1001234567890 [--send "متن"]')
  console.log('  --chat می‌تواند @username کانال عمومی هم باشد — شناسهٔ عددی -100… در خروجی getChat چاپ می‌شود')
  console.log('  توکن می‌تواند از متغیر محیطی TELEGRAM_BOT_TOKEN بیاید (پرچم --token حذف شود)')
  process.exit(!TOKEN || !CHAT ? 1 : 0)
}

const call = async (method, body) => {
  const res = await fetch(`${BASE}/bot${encodeURIComponent(TOKEN)}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  return res.json().catch(() => ({ ok: false, description: 'پاسخ نامعتبر از سرور تلگرام' }))
}

const friendly = (code, desc = '') => {
  if (code === 401 || /unauthorized/i.test(desc)) return 'توکن نامعتبر یا باطل شده است — در @BotFather با /mybots بات را انتخاب کنید، API Token را Revoke و توکن جدید را بگیرید'
  if (code === 403 || /not a member|not enough rights|kicked|blocked/i.test(desc)) return 'بات به این مقصد دسترسی ندارد — بات را ادمین کانال کنید (با دسترسی ارسال پیام)'
  if (/chat not found/i.test(desc)) return 'Chat ID یافت نشد — اگر @username دادید بات باید ادمین کانال باشد؛ شناسهٔ عددی کانال به شکل -100… است'
  if (code === 429 || /too many requests/i.test(desc)) return 'محدودیت نرخ تلگرام — چند ثانیه بعد دوباره تلاش کنید'
  return desc || 'خطای نامشخص'
}

let exitCode = 0
const fail = (msg) => { exitCode = 1; console.log(`[خطا] ${msg}`) }

// گام ۱ — اعتبار توکن
console.log('گام ۱ — getMe (اعتبار توکن)')
const me = await call('getMe', {})
if (!me.ok) {
  fail(friendly(me.error_code, me.description))
  console.log('متوقف شد — بدون توکن معتبر گام‌های بعدی بی‌معنا هستند')
  process.exit(exitCode)
}
console.log(`[ok] توکن معتبر است — بات: @${me.result.username} (id=${me.result.id})`)

// گام ۲ — دسترسی به مقصد + شناسهٔ عددی
console.log('گام ۲ — getChat (دسترسی بات به مقصد)')
const chat = await call('getChat', { chat_id: CHAT })
if (!chat.ok) {
  fail(friendly(chat.error_code, chat.description))
  process.exit(exitCode)
}
const c = chat.result
console.log(`[ok] مقصد در دسترس است — عنوان: ${c.title ?? c.username ?? c.first_name ?? '—'} | نوع: ${c.type} | شناسهٔ عددی: ${c.id}`)
if (String(c.id) !== String(CHAT)) {
  console.log(`[توجه] این شناسهٔ عددی را در پنل ذخیره کنید: ${c.id} (ورودی شما: ${CHAT})`)
}
if (c.type === 'channel' && !String(c.id).startsWith('-100')) {
  console.log('[توجه] شناسهٔ کانال‌ها معمولاً با -100 شروع می‌شود — همین مقدار چاپ‌شده را مبنا بگذارید')
}

// گام ۳ — ارسال آزمایشی اختیاری
if (SEND) {
  console.log('گام ۳ — sendMessage (ارسال آزمایشی)')
  const sent = await call('sendMessage', { chat_id: c.id, text: SEND })
  if (!sent.ok) {
    fail(friendly(sent.error_code, sent.description))
  } else {
    console.log(`[ok] پیام ارسال شد (message_id=${sent.result.message_id}) — مقصد را در تلگرام بررسی کنید`)
  }
} else {
  console.log('گام ۳ — رد شد (بدون --send)')
}

console.log(exitCode === 0 ? 'نتیجه: همهٔ گام‌ها سبز — همین توکن و همین Chat ID را در پنل ذخیره کنید' : 'نتیجه: حداقل یک گام ناموفق — اصلاحیهٔ بالا را انجام و دوباره اجرا کنید')
process.exit(exitCode)
