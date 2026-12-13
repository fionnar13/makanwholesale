'use client'
// قوانین پورسانت — CRUD (فاز پورسانت — بخش ۴.۲ پرامپت)
// منبع: /api/commission-rules (مجوز commissions.manage) — نرخ برحسب درصد در UI و rateBp در API
import { useState } from 'react'
import { apiFetch, useApiData, JDate, LoadingRows, EmptyState, formatFaNumber } from './kit'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DatePicker } from '@/components/ui/date-picker'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { Plus, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

type RuleRow = {
  id: string
  partnerId: string | null
  partner?: { businessName?: string } | null
  role: string
  rateBp: number
  minAmountRls: number | null
  maxAmountRls: number | null
  effectiveFrom: string
  effectiveTo: string | null
  isActive: boolean
}
type PartnerRow = { id: string; businessName: string }
const ROLES = ['VISITOR', 'SALES_MANAGER', 'ACCOUNTANT', 'DISPATCHER']

export default function CommissionRulesView() {
  const { data, loading, reload } = useApiData<{ count: number; items: RuleRow[] }>('/api/commission-rules')
  const { data: partners } = useApiData<{ items: PartnerRow[] }>('/api/partners')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<RuleRow | null>(null)
  const [deleting, setDeleting] = useState<RuleRow | null>(null)
  const [busy, setBusy] = useState(false)
  // فرم — نرخ به‌صورت درصد (مثلاً 5 یا 5.5) و در submit به bp تبدیل می‌شود
  const [form, setForm] = useState({ partnerId: 'default', role: 'VISITOR', ratePct: '5', minRls: '', maxRls: '', effectiveFrom: '', effectiveTo: '', isActive: true })

  const openCreate = () => {
    setEditing(null)
    setForm({ partnerId: 'default', role: 'VISITOR', ratePct: '5', minRls: '', maxRls: '', effectiveFrom: '', effectiveTo: '', isActive: true })
    setDialogOpen(true)
  }
  const openEdit = (r: RuleRow) => {
    setEditing(r)
    setForm({
      partnerId: r.partnerId ?? 'default',
      role: r.role,
      ratePct: String(r.rateBp / 100),
      minRls: r.minAmountRls != null ? String(r.minAmountRls) : '',
      maxRls: r.maxAmountRls != null ? String(r.maxAmountRls) : '',
      effectiveFrom: r.effectiveFrom ? r.effectiveFrom.slice(0, 10) : '',
      effectiveTo: r.effectiveTo ? r.effectiveTo.slice(0, 10) : '',
      isActive: r.isActive,
    })
    setDialogOpen(true)
  }

  const submit = async () => {
    const ratePct = Number(form.ratePct)
    if (!Number.isFinite(ratePct) || ratePct <= 0 || ratePct > 100) {
      toast.error('نرخ باید عددی بین ۰ و ۱۰۰ درصد باشد')
      return
    }
    const rateBp = Math.round(ratePct * 100)
    const body = {
      partnerId: form.partnerId === 'default' ? null : form.partnerId,
      role: form.role,
      rateBp,
      minAmountRls: form.minRls ? Number(form.minRls) : null,
      maxAmountRls: form.maxRls ? Number(form.maxRls) : null,
      ...(form.effectiveFrom ? { effectiveFrom: new Date(form.effectiveFrom + 'T00:00:00').toISOString() } : {}),
      ...(form.effectiveTo ? { effectiveTo: new Date(form.effectiveTo + 'T23:59:59').toISOString() } : null),
      isActive: form.isActive,
    }
    setBusy(true)
    try {
      if (editing) {
        await apiFetch(`/api/commission-rules/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) })
        toast.success('قانون به‌روزرسانی شد')
      } else {
        await apiFetch('/api/commission-rules', { method: 'POST', body: JSON.stringify(body) })
        toast.success('قانون پورسانت ایجاد شد')
      }
      setDialogOpen(false)
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در ذخیرهٔ قانون')
    } finally { setBusy(false) }
  }

  const doDelete = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const res = await apiFetch<{ deactivated?: boolean; deleted?: boolean }>(`/api/commission-rules/${deleting.id}`, { method: 'DELETE' })
      toast.success(res.deactivated ? 'قانون دارای سابقه است — غیرفعال شد (Snapshot حفظ شد)' : 'قانون حذف شد')
      setDeleting(null)
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در حذف')
    } finally { setBusy(false) }
  }

  return (
    <div>
      <div className="flex justify-end mb-3">
        <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4 ml-1" /> قانون جدید</Button>
      </div>
      {loading ? (
        <LoadingRows cols={8} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState text="هنوز قانونی تعریف نشده — بدون قانون، پورسانتی محاسبه نمی‌شود" />
      ) : (
        <div className="rounded-lg border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="p-2 text-right">شریک</th>
                <th className="p-2 text-right">نقش</th>
                <th className="p-2 text-right">نرخ</th>
                <th className="p-2 text-right">حداقل پورسانت</th>
                <th className="p-2 text-right">سقف پورسانت</th>
                <th className="p-2 text-right">از تاریخ</th>
                <th className="p-2 text-right">تا تاریخ</th>
                <th className="p-2 text-right">فعال</th>
                <th className="p-2 text-right">اقدام</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map(r => (
                <tr key={r.id} className={`border-t ${r.isActive ? '' : 'opacity-50'}`}>
                  <td className="p-2 text-xs">{r.partner?.businessName ?? 'پیش‌فرض (همهٔ شرکا)'}</td>
                  <td className="p-2 text-xs" dir="ltr">{r.role}</td>
                  <td className="p-2 font-bold" dir="ltr">{formatFaNumber(r.rateBp / 100)}٪</td>
                  <td className="p-2 text-xs" dir="ltr">{r.minAmountRls != null ? formatFaNumber(r.minAmountRls) : '—'}</td>
                  <td className="p-2 text-xs" dir="ltr">{r.maxAmountRls != null ? formatFaNumber(r.maxAmountRls) : '—'}</td>
                  <td className="p-2 text-xs"><JDate d={r.effectiveFrom} /></td>
                  <td className="p-2 text-xs">{r.effectiveTo ? <JDate d={r.effectiveTo} /> : '—'}</td>
                  <td className="p-2 text-xs">{r.isActive ? 'فعال' : 'غیرفعال'}</td>
                  <td className="p-2">
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" className="h-7" onClick={() => openEdit(r)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="sm" className="h-7 text-rose-600" onClick={() => setDeleting(r)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'ویرایش قانون پورسانت' : 'قانون پورسانت جدید'}</DialogTitle>
            <DialogDescription>
              اولویت: قانون اختصاصی شریک مقدم بر پیش‌فرض است؛ نرخ با دقت ۰٫۰۱٪ (Snapshot روی پورسانت‌های آینده)
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">شریک</label>
              <Select value={form.partnerId} onValueChange={v => setForm(f => ({ ...f, partnerId: v }))}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">پیش‌فرض (همهٔ شرکا)</SelectItem>
                  {(partners?.items ?? []).map(p => <SelectItem key={p.id} value={p.id}>{p.businessName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">نقش فروشنده</label>
              <Select value={form.role} onValueChange={v => setForm(f => ({ ...f, role: v }))}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>{ROLES.map(r => <SelectItem key={r} value={r} dir="ltr">{r}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">نرخ (درصد)</label>
              <Input type="number" step="0.01" min="0.01" max="100" value={form.ratePct} onChange={e => setForm(f => ({ ...f, ratePct: e.target.value }))} className="h-8 text-xs" dir="ltr" />
            </div>
            <div className="flex items-center gap-2 mt-5">
              <Switch checked={form.isActive} onCheckedChange={v => setForm(f => ({ ...f, isActive: v }))} />
              <span className="text-xs">فعال</span>
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">حداقل مبلغ پورسانت (ریال — کمتر = رد)</label>
              <Input type="number" value={form.minRls} onChange={e => setForm(f => ({ ...f, minRls: e.target.value }))} className="h-8 text-xs" dir="ltr" />
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">سقف مبلغ پورسانت (ریال)</label>
              <Input type="number" value={form.maxRls} onChange={e => setForm(f => ({ ...f, maxRls: e.target.value }))} className="h-8 text-xs" dir="ltr" />
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">اعمال از تاریخ</label>
              <DatePicker size="sm" className="w-full" value={form.effectiveFrom} onChange={v => setForm(f => ({ ...f, effectiveFrom: v }))} ariaLabel="اعمال از تاریخ" />
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">اعمال تا تاریخ (خالی = بدون انقضا)</label>
              <DatePicker size="sm" className="w-full" value={form.effectiveTo} onChange={v => setForm(f => ({ ...f, effectiveTo: v }))} ariaLabel="اعمال تا تاریخ" />
            </div>
          </div>
          <div className="flex gap-2 justify-end mt-2">
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>انصراف</Button>
            <Button size="sm" onClick={submit} disabled={busy}>{editing ? 'ذخیره' : 'ایجاد قانون'}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={v => !v && setDeleting(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>حذف قانون پورسانت</DialogTitle>
            <DialogDescription>
              اگر قانون سابقهٔ پورسانت داشته باشد، به‌جای حذف غیرفعال می‌شود تا Snapshot پورسانت‌های گذشته حفظ بماند.
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={() => setDeleting(null)}>انصراف</Button>
            <Button variant="destructive" size="sm" onClick={doDelete} disabled={busy}>حذف/غیرفعال‌سازی</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
