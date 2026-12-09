// تست واحد d5-اصلاحیه — ترجمهٔ خطاهای Bot API به پیام فارسی قابل‌اقدام (بدون شبکه)
// قفل قرارداد:
//  • ۴۰۱/Unauthorized → راهنمای چرخش توکن در BotFather (سناریوی واقعی تست زندهٔ Vercel)
//  • ۴۰۳ / not a member → راهنمای ادمین‌کردن بات
//  • chat not found → راهنمای شناسهٔ -100 کانال (سناریوی Chat ID شخصی 6386449651)
//  • ۴۲۹ → محدودیت نرخ
//  • fallback → همان description تلگرام (بدون از دست دادن اطلاعات)
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { friendlyTelegramError } = await import('../../src/lib/integrations/telegram.ts')

test('۴۰۱ — توکن باطل → راهنمای چرخش توکن با BotFather', () => {
  const msg = friendlyTelegramError(401, 'Unauthorized')
  assert.ok(msg.includes('۴۰۱'), 'کد خطا در پیام هست')
  assert.ok(msg.includes('BotFather'), 'نام BotFather در راهنما هست')
  assert.ok(msg.includes('Revoke'), 'گام Revoke در راهنما هست')
})

test('کپی توکن اشتباه با توصیف unauthorized — حتی بدون error_code', () => {
  const msg = friendlyTelegramError(null, 'Not Found: token not found')
  assert.ok(msg.includes('BotFather'), 'تشخیص بر اساس توصیف هم کار می‌کند')
})

test('۴۰۳ — بات عضو کانال نیست → راهنمای ادمین‌کردن بات', () => {
  const msg = friendlyTelegramError(403, 'Forbidden: bot is not a member of the channel chat')
  assert.ok(msg.includes('ادمین'), 'راهنمای ادمین در پیام هست')
})

test('chat not found — Chat ID شخصی به‌جای کانال → راهنمای شناسهٔ -100', () => {
  const msg = friendlyTelegramError(400, 'Bad Request: chat not found')
  assert.ok(msg.includes('-100'), 'پیشوند -100 در راهنما هست')
  assert.ok(msg.includes('telegram-verify'), 'اسکریپت رسمی معرفی شده است')
})

test('۴۲۹ — محدودیت نرخ → پیام انتظار', () => {
  const msg = friendlyTelegramError(429, 'Too Many Requests: retry after 3')
  assert.ok(msg.includes('۴۲۹') || msg.includes('محدودیت'), 'پیام محدودیت نرخ')
})

test('fallback — خطای ناشناخته همان توصیف تلگرام را پاس می‌دهد', () => {
  assert.equal(friendlyTelegramError(500, 'Internal Server Error'), 'Internal Server Error')
  assert.equal(friendlyTelegramError(null, null), 'ارسال ناموفق بود')
})
