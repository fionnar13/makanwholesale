// تست unit اعتبارسنجی فرم‌های ورود — بازطراحی «Makan × Tunely»
// قرارداد: شماره موبایل ۱۱ رقم با پیش‌شماره ۰۹ (مطابق Zod سرور ^09\d{9}$) و رمز حداقل ۶ کاراکتر
// سوییچ تب‌های ورود/ثبت‌نام هم خالص و تحت تست است
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { validatePhone, validatePassword, toggleTab, PHONE_PATTERN } = await import(
  '../../src/components/auth/validation.ts'
)

test('validatePhone — شماره استاندارد ۱۱ رقمی با ۰۹ پذیرفته می‌شود', () => {
  assert.equal(validatePhone('09120000000'), null)
  assert.equal(validatePhone('09912345678'), null)
  assert.equal(validatePhone(' 09120000000 '), null) // حاشیهٔ خالی مجاز است
})

test('validatePhone — خالی/کمتر از ۱۱ رقم رد می‌شود', () => {
  assert.notEqual(validatePhone(''), null)
  assert.notEqual(validatePhone('0912000000'), null) // ۱۰ رقم
  assert.notEqual(validatePhone('09123'), null)
  assert.notEqual(validatePhone('   '), null)
})

test('validatePhone — باید دقیقاً با ۰۹ شروع شود', () => {
  assert.notEqual(validatePhone('08120000000'), null) // ۰۸
  assert.notEqual(validatePhone('9120000000'), null) // بدون صفر
  assert.notEqual(validatePhone('091200000001'), null) // ۱۲ رقم
})

test('validatePhone — کاراکتر غیررقمی رد می‌شود', () => {
  assert.notEqual(validatePhone('0912abc0000'), null)
  assert.notEqual(validatePhone('۰۹۱۲۳۴۵۶۷۸۹'), null) // ارقام فارسی — سرور هم ASCII می‌خواهد
})

test('PHONE_PATTERN — با الگوی سرور هم‌خوان است', () => {
  assert.equal(PHONE_PATTERN.source, '^09\\d{9}$')
  assert.ok(PHONE_PATTERN.test('09120000000'))
  assert.ok(!PHONE_PATTERN.test('0912000000'))
})

test('validatePassword — حداقل ۶ کاراکتر', () => {
  assert.equal(validatePassword('Admin#1404'), null)
  assert.equal(validatePassword('123456'), null)
  assert.notEqual(validatePassword(''), null)
  assert.notEqual(validatePassword('12345'), null)
})

test('toggleTab — سوییچ ورود/ثبت‌نام دوطرفه', () => {
  assert.equal(toggleTab('login'), 'register')
  assert.equal(toggleTab('register'), 'login')
})
