'use client'
// ═══════════════════════════════════════════════════════════════════════
// DatePicker شمسی (جلالی) با پوستهٔ Liquid Glass — کامپوننت واحد تاریخ پروژه
// قرارداد: مقدار ورودی/خروجی همیشه رشتهٔ استاندارد ISO میلادی (YYYY-MM-DD) است
// تا قرارداد APIها دست‌نخورده بماند؛ فقط «نمایش» در UI شمسی با ارقام فارسی است.
// ظاهر: جعبهٔ ورودی .lg-input-box/.lg-input و تقویم بازشده .lg-glass/.lg-panel
// ═══════════════════════════════════════════════════════════════════════
import { useEffect, useMemo, useRef, useState } from 'react'
import RmdpDatePicker, { type DatePickerRef } from 'react-multi-date-picker'
import DateObject from 'react-date-object'
import persian from 'react-date-object/calendars/persian'
import persian_fa from 'react-date-object/locales/persian_fa'
import gregorian from 'react-date-object/calendars/gregorian'
import gregorian_en from 'react-date-object/locales/gregorian_en'
import { CalendarDays } from 'lucide-react'
import { cn } from '@/lib/utils'

const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** ISO میلادی → DateObject شمسی برای نمایش در تقویم */
function isoToPersian(iso?: string | null): DateObject | undefined {
  if (!iso || !ISO_DAY_RE.test(iso)) return undefined
  const base = new DateObject({ date: iso, format: 'YYYY-MM-DD' })
  if (!base.isValid) return undefined
  return base.convert(persian, persian_fa)
}

/** DateObject شمسی → ISO میلادی استاندارد برای ارسال به API */
function persianToIso(d?: DateObject | DateObject[] | null): string {
  if (!d) return ''
  const one = Array.isArray(d) ? d[0] : d
  if (!one || !one.isValid) return ''
  return one.convert(gregorian, gregorian_en).format('YYYY-MM-DD')
}

export interface DatePickerProps {
  /** مقدار ISO میلادی (YYYY-MM-DD)؛ رشتهٔ خالی یا null یعنی بدون تاریخ */
  value?: string | null
  /** با ISO میلادی صدا زده می‌شود؛ رشتهٔ خالی یعنی پاک‌شده */
  onChange: (iso: string) => void
  /** کلاس‌های اضافی روی جعبهٔ ورودی (عرض، چیدمان و…) */
  className?: string
  /** sm = ۳۲ پیکسل (فیلترهای ردیفی)، md = ۳۶، پیش‌فرض = ۴۰ (فرم‌ها) */
  size?: 'sm' | 'md' | 'lg'
  placeholder?: string
  disabled?: boolean
  ariaLabel?: string
  /** حد مجاز — ورودی ISO میلادی */
  min?: string | null
  max?: string | null
  /** نمایش دکمهٔ پاک‌کردن در پانل تقویم — پیش‌فرض روشن */
  clearable?: boolean
}

/**
 * تقویم شمسی Liquid Glass
 * - هنگام ارسال به API تاریخ ISO میلادی است، فقط نمایش شمسی است.
 * - در موبایل تقویم از صفحه بیرون نمی‌زند (portal + fixMainPosition + سقف عرض).
 */
export function DatePicker({
  value,
  onChange,
  className,
  size,
  placeholder = 'انتخاب تاریخ',
  disabled,
  ariaLabel,
  min,
  max,
  clearable = true,
}: DatePickerProps) {
  const wrapRef = useRef<HTMLSpanElement | null>(null)
  const pickerRef = useRef<DatePickerRef | null>(null)
  // portal فقط پس از mount (سازگار با SSR) — تقویم همیشه روی همهٔ لایه‌ها و بدون بریدگی
  const [portalTarget, setPortalTarget] = useState<HTMLElement | undefined>(undefined)
  useEffect(() => setPortalTarget(document.body), [])

  // aria-label روی input داخلی rmdp (وقتی inputClass داده می‌شود، کلاس rmdp-input حذف می‌شود)
  useEffect(() => {
    if (!ariaLabel || !wrapRef.current) return
    const input = wrapRef.current.querySelector('.rmdp-container input')
    if (input) input.setAttribute('aria-label', ariaLabel)
  }, [ariaLabel])

  const dateValue = useMemo(() => isoToPersian(value), [value])
  const minDate = useMemo(() => isoToPersian(min), [min])
  const maxDate = useMemo(() => isoToPersian(max), [max])

  const pickToday = () => {
    const today = new DateObject().convert(persian, persian_fa)
    onChange(persianToIso(today))
    pickerRef.current?.closeCalendar?.()
  }

  const clearValue = () => {
    onChange('')
    pickerRef.current?.closeCalendar?.()
  }

  // کلیک روی هر جای جعبه (یا آیکن تقویم) → فوکوس input و باز شدن تقویم
  const focusInput = () => {
    if (disabled) return
    const input = wrapRef.current?.querySelector('.rmdp-container input') as HTMLInputElement | null
    input?.focus()
  }

  return (
    <span ref={wrapRef} className={cn('lg-datepicker-wrap', className)} dir="rtl" onClick={focusInput}>
      <RmdpDatePicker
        ref={pickerRef}
        value={dateValue}
        onChange={d => onChange(persianToIso(d as DateObject | null | undefined))}
        calendar={persian}
        locale={persian_fa}
        format="YYYY/MM/DD"
        calendarPosition="bottom-right"
        containerClassName={cn(
          'lg-input-box',
          size === 'sm' && 'lg-input-box--sm',
          size === 'md' && 'lg-input-box--md'
        )}
        inputClass="lg-input lg-datepicker-input"
        className="lg-datepicker lg-glass lg-glass--soft lg-panel"
        portal={!!portalTarget}
        portalTarget={portalTarget}
        zIndex={2000}
        fixMainPosition
        placeholder={placeholder}
        disabled={disabled}
        minDate={minDate}
        maxDate={maxDate}
        editable
      >
        {/* نوار پایین تقویم — شیشه‌ای، هم‌خانوادهٔ lg-btn */}
        <div className="lg-datepicker__footer">
          <button type="button" className="lg-datepicker__btn" onClick={pickToday}>
            امروز
          </button>
          {clearable && (
            <button type="button" className="lg-datepicker__btn lg-datepicker__btn--ghost" onClick={clearValue}>
              پاک کردن
            </button>
          )}
        </div>
      </RmdpDatePicker>
      <CalendarDays className="lg-datepicker__icon" aria-hidden="true" />
    </span>
  )
}

export default DatePicker
