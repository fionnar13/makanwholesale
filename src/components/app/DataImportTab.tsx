'use client'
// تب «ورود داده (Excel)» — پنل مدیریت داده‌ها — فاز ۱ پرامپت کارفرما
// جریان: انتخاب موجودیت → دانلود قالب → کشیدن/انتخاب فایل (Dropzone شیشه‌ای) →
// پیش‌نمایش ۵ ردیف اول + گزارش خطا → تأیید نهایی → گزارش نتیجه (ایجاد/به‌روزرسانی/ناموفق)
import { useRef, useState } from 'react'
import { apiUpload, formatFaNumber, Money } from './kit'
import type { SessionUserLike } from './types'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CheckCircle2, CloudUpload, Download, FileSpreadsheet, FileUp, Loader2, RotateCcw, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { useLgSkin } from '@/hooks/use-lg-skin'

type EntityKey = 'products' | 'customers' | 'inventory'

type PreviewRow = { row: number } & Record<string, string | number | null>
type PreviewError = { row: number; field: string; message: string }

type PreviewResult = {
  entity: EntityKey
  format: string
  fileName: string
  totalRows: number
  validCount: number
  errorCount: number
  sample: PreviewRow[]
  errors: PreviewError[]
}

type ApplyResult = {
  entity: EntityKey
  format: string
  fileName: string
  totalRows: number
  created: number
  updated: number
  failed: number
  skipped: number
  results: Array<{ row: number; action: string; key: string; error?: string }>
}

const ENTITIES: Array<{
  key: EntityKey
  label: string
  desc: string
  perm: string
  columns: string[]
}> = [
  {
    key: 'products', label: 'محصولات', perm: 'products.manage',
    desc: 'ورود گروهی کالا با نام، کد (SKU)، قیمت خرید، قیمت فروش، دسته‌بندی و بارکد — دسته‌بندی جدید خودکار ساخته می‌شود؛ کالای موجود با SKU به‌روزرسانی می‌شود',
    columns: ['نام کالا', 'کد کالا (SKU)', 'قیمت خرید', 'قیمت فروش', 'دسته‌بندی', 'بارکد'],
  },
  {
    key: 'customers', label: 'مشتریان', perm: 'customers.manage',
    desc: 'ورود گروهی مشتری با نام مغازه، نام مالک، شماره موبایل و کد اقتصادی (اختیاری) — کد مشتری و شعبهٔ اصلی خودکار ساخته می‌شود؛ موبایل تکراری خطا داده می‌شود',
    columns: ['نام مغازه', 'نام مالک', 'شماره موبایل', 'کد اقتصادی'],
  },
  {
    key: 'inventory', label: 'موجودی اولیه', perm: 'inventory.receive',
    desc: 'ثبت موجودی اولیه با کد کالا و تعداد — از مسیر رسمی انبار (لات + Ledger) ثبت می‌شود نه تغییر مستقیم؛ بهای لات از قیمت خرید کالا گرفته می‌شود',
    columns: ['کد کالا (SKU)', 'تعداد', 'شماره بچ', 'بهای هر واحد', 'کد انبار'],
  },
]

// برچسب فارسی فیلدهای هر موجودیت برای جدول پیش‌نمایش
const FIELD_LABELS: Record<string, string> = {
  name: 'نام کالا', sku: 'کد کالا', purchasePriceRls: 'قیمت خرید', salePriceRls: 'قیمت فروش',
  category: 'دسته‌بندی', barcode: 'بارکد',
  shopName: 'نام مغازه', ownerName: 'نام مالک', phone: 'موبایل', taxId: 'کد اقتصادی',
  qty: 'تعداد', lotNo: 'بچ', costRls: 'بهای واحد', warehouseCode: 'انبار',
}
const MONEY_FIELDS = new Set(['purchasePriceRls', 'salePriceRls', 'costRls'])

const ACTION_LABELS: Record<string, string> = {
  CREATED: 'ایجاد', UPDATED: 'به‌روزرسانی', FAILED: 'ناموفق', SKIPPED: 'رد',
}

export default function DataImportTab({ user }: { user: SessionUserLike }) {
  const lgOn = useLgSkin()
  const [entity, setEntity] = useState<EntityKey | null>(null)
  const [preview, setPreview] = useState<PreviewResult | null>(null)
  const [apply, setApply] = useState<ApplyResult | null>(null)
  const [busy, setBusy] = useState<'preview' | 'apply' | 'template' | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const allowed = ENTITIES.filter(e => user.permissions.includes(e.perm))
  const current = ENTITIES.find(e => e.key === entity) ?? null

  const reset = () => {
    setEntity(null)
    setPreview(null)
    setApply(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  const downloadTemplate = async (key: EntityKey) => {
    setBusy('template')
    try {
      // دانلود با کوکی نشست — window.open در iframe پیش‌نمایش کوکی Partitioned را نمی‌فرستد
      const res = await fetch(`/api/import?template=1&entity=${key}`, { credentials: 'include' })
      if (!res.ok) throw new Error('دریافت فایل قالب ناموفق بود')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `bwh-template-${key}.xlsx`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
      toast.success('فایل قالب دانلود شد')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در دانلود قالب')
    } finally {
      setBusy(null)
    }
  }

  const handleFile = async (file: File) => {
    if (!entity) { toast.error('ابتدا نوع داده را انتخاب کنید'); return }
    const ok2 = /\.(xlsx|xls|csv)$/i.test(file.name)
    if (!ok2) { toast.error('فقط فایل Excel (xlsx/xls) یا CSV پذیرفته می‌شود'); return }
    setApply(null)
    setBusy('preview')
    const form = new FormData()
    form.append('file', file)
    form.append('entity', entity)
    form.append('mode', 'preview')
    try {
      const res = await apiUpload<PreviewResult>('/api/import', form)
      setPreview(res)
      if (res.errorCount > 0) toast.warning(`${formatFaNumber(res.errorCount)} ردیف خطا دارد — فهرست خطاها را ببینید`)
      else toast.success('فایل معتبر است — پیش‌نمایش آماده است')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تجزیهٔ فایل ناموفق بود')
    } finally {
      setBusy(null)
    }
  }

  const applyNow = async () => {
    const file = fileRef.current?.files?.[0]
    if (!file || !entity || !preview) return
    setBusy('apply')
    const form = new FormData()
    form.append('file', file)
    form.append('entity', entity)
    form.append('mode', 'apply')
    try {
      const res = await apiUpload<ApplyResult>('/api/import', form)
      setApply(res)
      if (res.failed > 0) toast.warning(`${formatFaNumber(res.failed)} ردیف ناموفق بود`)
      else toast.success(`ورود داده انجام شد — ${formatFaNumber(res.created + res.updated)} ردیف ثبت شد`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'ورود داده ناموفق بود')
    } finally {
      setBusy(null)
    }
  }

  const glass = (extra = '') => (lgOn ? `lg-glass lg-glass--soft ${extra}` : `rounded-xl border bg-card ${extra}`)
  const active = allowed.find(e => e.key === entity) ?? null

  return (
    <div className="grid gap-4">
      {/* گام ۱ — انتخاب نوع داده */}
      <div className="grid sm:grid-cols-3 gap-3">
        {allowed.map(e => {
          const selected = entity === e.key
          return (
            <button
              key={e.key}
              onClick={() => { reset(); setEntity(e.key) }}
              className={`text-right p-4 transition-all ${glass(selected ? 'ring-2 ring-emerald-500/60' : 'hover:border-emerald-400/60')}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-500" />
                  {e.label}
                </span>
                {selected && <CheckCircle2 className="h-4 w-4 text-emerald-500" />}
              </div>
              <p className="text-[11px] text-muted-foreground mt-2 leading-5 line-clamp-3">{e.desc}</p>
              <div className="flex flex-wrap gap-1 mt-2.5">
                {e.columns.map(c => <Badge key={c} variant="secondary" className="text-[10px] font-normal">{c}</Badge>)}
              </div>
            </button>
          )
        })}
        {allowed.length === 0 && (
          <p className="text-sm text-muted-foreground sm:col-span-3 py-6 text-center">
            مجوز لازم برای ورود داده را ندارید (products.manage / customers.manage / inventory.receive)
          </p>
        )}
      </div>

      {active && (
        <>
          {/* گام ۲ — قالب + Dropzone */}
          <div className={glass('p-5')}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2"><CloudUpload className="h-4 w-4 text-emerald-500" /> آپلود فایل {active.label}</h3>
                <p className="text-xs text-muted-foreground mt-1">ابتدا فایل نمونه را دانلود کنید، ستون‌ها را دقیقاً همان ترتیب پر کنید و فایل را اینجا رها کنید.</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => downloadTemplate(active.key)} disabled={busy === 'template'}>
                {busy === 'template' ? <Loader2 className="h-4 w-4 ml-1 animate-spin" /> : <Download className="h-4 w-4 ml-1" />}
                فایل نمونه (Template)
              </Button>
            </div>

            <div
              role="button"
              tabIndex={0}
              aria-label="کادر آپلود فایل اکسل"
              onClick={() => fileRef.current?.click()}
              onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') fileRef.current?.click() }}
              onDragOver={ev => { ev.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={ev => {
                ev.preventDefault()
                setDragging(false)
                const f = ev.dataTransfer.files?.[0]
                if (f) handleFile(f)
              }}
              className={`flex flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed py-10 px-4 text-center cursor-pointer transition-colors ${dragging ? 'border-emerald-500 bg-emerald-500/5' : 'border-stone-300 dark:border-stone-600 hover:border-emerald-400'}`}
            >
              {busy === 'preview' ? (
                <Loader2 className="h-8 w-8 text-emerald-500 animate-spin" aria-hidden />
              ) : (
                <FileUp className="h-8 w-8 text-emerald-500" aria-hidden />
              )}
              <p className="text-sm font-medium">فایل را اینجا بکشید و رها کنید، یا برای انتخاب کلیک کنید</p>
              <p className="text-[11px] text-muted-foreground">فرمت‌های مجاز: xlsx / xls / csv — حداکثر ۱۰ مگابایت و ۲۰۰۰ ردیف — پردازش کامل در حافظه سرور</p>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={ev => {
                  const f = ev.target.files?.[0]
                  if (f) handleFile(f)
                }}
              />
            </div>
          </div>

          {/* گام ۳ — پیش‌نمایش ۵ ردیف اول + گزارش خطا */}
          {preview && (
            <div className={glass('p-5')}>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <h3 className="text-sm font-bold">پیش‌نمایش فایل — {preview.fileName} <Badge variant="secondary" className="text-[10px]">{preview.format}</Badge></h3>
                <div className="flex items-center gap-2 text-xs">
                  <Badge className="border-transparent bg-stone-200 text-stone-700">{formatFaNumber(preview.totalRows)} ردیف</Badge>
                  <Badge className="border-transparent bg-emerald-100 text-emerald-800">{formatFaNumber(preview.validCount)} معتبر</Badge>
                  {preview.errorCount > 0 && (
                    <Badge className="border-transparent bg-rose-100 text-rose-800">{formatFaNumber(preview.errorCount)} خطا</Badge>
                  )}
                </div>
              </div>

              {preview.sample.length > 0 && (
                <div className="rounded-xl border overflow-hidden mb-3">
                  <div className="px-3 py-2 text-xs font-bold border-b bg-stone-50">۵ ردیف اول فایل — پیش از تأیید نهایی</div>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-stone-50 hover:bg-stone-50">
                          <TableHead className="w-14">ردیف</TableHead>
                          {Object.keys(preview.sample[0]).filter(k => k !== 'row').map(k => (
                            <TableHead key={k}>{FIELD_LABELS[k] ?? k}</TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {preview.sample.map(r => (
                          <TableRow key={r.row}>
                            <TableCell className="text-xs text-muted-foreground">{formatFaNumber(r.row)}</TableCell>
                            {Object.keys(preview.sample[0]).filter(k => k !== 'row').map(k => (
                              <TableCell key={k} className="text-xs">
                                {MONEY_FIELDS.has(k) && typeof r[k] === 'number'
                                  ? <Money rls={r[k] as number} />
                                  : (r[k] === null || r[k] === undefined || r[k] === '' ? <span className="text-muted-foreground">—</span> : String(r[k]))}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              {preview.errors.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 overflow-hidden mb-3">
                  <div className="px-3 py-2 text-xs font-bold text-rose-800 border-b border-rose-200 flex items-center gap-1.5">
                    <TriangleAlert className="h-3.5 w-3.5" /> گزارش خطا — این ردیف‌ها وارد نمی‌شوند
                  </div>
                  <ul className="p-2 grid gap-1 max-h-44 overflow-y-auto">
                    {preview.errors.map((e, i) => (
                      <li key={`${e.row}-${e.field}-${i}`} className="text-xs text-rose-700 bg-white/70 rounded-lg border border-rose-100 px-2.5 py-1.5">
                        ردیف {formatFaNumber(e.row)}: {e.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-muted-foreground">
                  فقط {formatFaNumber(preview.validCount)} ردیف معتبر پس از تأیید شما ثبت می‌شود؛ هر ردیف جداگانه و اتمیک اعمال می‌شود.
                </p>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={reset}><RotateCcw className="h-4 w-4 ml-1" /> فایل دیگر</Button>
                  <Button size="sm" onClick={applyNow} disabled={busy === 'apply' || preview.validCount === 0}>
                    {busy === 'apply' ? <Loader2 className="h-4 w-4 ml-1 animate-spin" /> : <CheckCircle2 className="h-4 w-4 ml-1" />}
                    تأیید و ورود نهایی ({formatFaNumber(preview.validCount)} ردیف)
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* گام ۴ — گزارش نتیجه */}
          {apply && (
            <div className={glass('p-5')}>
              <h3 className="text-sm font-bold mb-3">نتیجهٔ ورود داده — {apply.fileName}</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
                <ResultChip label="ایجاد" value={apply.created} tone="good" />
                <ResultChip label="به‌روزرسانی" value={apply.updated} tone="sky" />
                <ResultChip label="ناموفق" value={apply.failed} tone={apply.failed > 0 ? 'rose' : 'neutral'} />
                <ResultChip label="ردشده (خطای فایل)" value={apply.skipped} tone="neutral" />
              </div>
              {apply.results.some(r => r.action === 'FAILED') && (
                <ul className="grid gap-1 max-h-40 overflow-y-auto">
                  {apply.results.filter(r => r.action === 'FAILED').map((r, i) => (
                    <li key={`${r.row}-${i}`} className="text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-lg px-2.5 py-1.5">
                      ردیف {formatFaNumber(r.row)}: {r.error ?? 'خطای ناشناخته'}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex justify-end mt-2">
                <Button variant="outline" size="sm" onClick={reset}><RotateCcw className="h-4 w-4 ml-1" /> ورود جدید</Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function ResultChip({ label, value, tone }: { label: string; value: number; tone: 'good' | 'sky' | 'rose' | 'neutral' }) {
  const cls = {
    good: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    sky: 'bg-sky-50 border-sky-200 text-sky-800',
    rose: 'bg-rose-50 border-rose-200 text-rose-800',
    neutral: 'bg-stone-50 border-stone-200 text-stone-700',
  }[tone]
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${cls}`}>
      <div className="text-[11px] opacity-80">{label}</div>
      <div className="text-lg font-black mt-0.5">{formatFaNumber(value)}</div>
    </div>
  )
}

// برچسب اکشن برای جدول نتیجه — در نسخهٔ جدولی کامل استفاده می‌شود
export { ACTION_LABELS }
