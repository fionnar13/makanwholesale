'use client'
// هزینه‌های کسب‌وکار — CRUD + دسته‌بندی + گزارش ماهانه (فاز پورسانت — بخش ۴.۲ پرامپت)
// منبع: /api/expenses + /api/expenses/categories + /api/expenses/report
import { useState } from 'react'
import { apiFetch, useApiData, Money, JDate, StatCard, LoadingRows, EmptyState } from './kit'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Plus, Pencil, Trash2, Tags } from 'lucide-react'
import { toast } from 'sonner'
import type { SessionUserLike } from './types'

type ExpenseRow = {
  id: string; category: string; amountRls: number; description: string | null
  categoryId: string | null; categoryRef?: { name?: string; color?: string | null } | null
  createdAt: string
}
type CategoryRow = { id: string; name: string; color: string | null; isActive: boolean; _count?: { expenses: number } }
type ReportRow = { month: string; monthLabel: string; categoryName: string; categoryColor: string | null; amountRls: number; count: number }
type ReportData = { totals: { count: number; amountRls: number }; byMonthCategory: ReportRow[] }

export default function ExpensesView({ user }: { user: SessionUserLike }) {
  const canManage = user.permissions.includes('finance.expenses.manage')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<ExpenseRow | null>(null)
  const [deleting, setDeleting] = useState<ExpenseRow | null>(null)
  const [catDialogOpen, setCatDialogOpen] = useState(false)
  const [catName, setCatName] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ category: 'EXPENSE', amountRls: '', description: '', categoryId: 'none' })

  const qs = new URLSearchParams()
  if (from) qs.set('from', new Date(from).toISOString())
  if (to) qs.set('to', new Date(to).toISOString())
  const query = qs.toString()
  const { data, loading, reload } = useApiData<{ totals: { count: number; amountRls: number }; items: ExpenseRow[] }>(`/api/expenses?${query}`)
  const { data: categories, reload: reloadCategories } = useApiData<{ items: CategoryRow[] }>('/api/expenses/categories')
  const { data: report, reload: reloadReport } = useApiData<ReportData>(`/api/expenses/report?${query}`)
  const reloadAll = () => { reload(); reloadReport() }

  const openCreate = () => {
    setEditing(null)
    setForm({ category: 'EXPENSE', amountRls: '', description: '', categoryId: 'none' })
    setDialogOpen(true)
  }
  const openEdit = (x: ExpenseRow) => {
    setEditing(x)
    setForm({ category: x.category, amountRls: String(x.amountRls), description: x.description ?? '', categoryId: x.categoryId ?? 'none' })
    setDialogOpen(true)
  }

  const submit = async () => {
    const amountRls = Number(form.amountRls)
    if (!Number.isInteger(amountRls) || amountRls <= 0) {
      toast.error('مبلغ باید عدد صحیح مثبت ریال باشد')
      return
    }
    const body = {
      category: form.category || 'EXPENSE',
      amountRls,
      description: form.description || null,
      categoryId: form.categoryId === 'none' ? null : form.categoryId,
    }
    setBusy(true)
    try {
      if (editing) {
        await apiFetch(`/api/expenses/${editing.id}`, { method: 'PUT', body: JSON.stringify(body) })
        toast.success('هزینه به‌روزرسانی شد')
      } else {
        await apiFetch('/api/expenses', { method: 'POST', body: JSON.stringify(body) })
        toast.success('هزینه ثبت شد')
      }
      setDialogOpen(false)
      reloadAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در ذخیرهٔ هزینه')
    } finally { setBusy(false) }
  }

  const doDelete = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      await apiFetch(`/api/expenses/${deleting.id}`, { method: 'DELETE' })
      toast.success('هزینه حذف شد')
      setDeleting(null)
      reloadAll()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در حذف')
    } finally { setBusy(false) }
  }

  const addCategory = async () => {
    if (catName.trim().length < 2) {
      toast.error('نام دسته حداقل ۲ نویسه است')
      return
    }
    setBusy(true)
    try {
      await apiFetch('/api/expenses/categories', { method: 'POST', body: JSON.stringify({ name: catName.trim() }) })
      toast.success('دستهٔ هزینه ایجاد شد')
      setCatName('')
      setCatDialogOpen(false)
      reloadCategories()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در ایجاد دسته')
    } finally { setBusy(false) }
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 mb-3">
        <StatCard label="تعداد ردیف بازه" value={String(data?.totals.count ?? 0)} />
        <StatCard label="جمع هزینه‌های بازه" value={<Money rls={data?.totals.amountRls ?? 0} />} tone="bad" />
      </div>

      <div className="flex flex-wrap items-end gap-2 mb-3">
        <div>
          <label className="text-[11px] text-muted-foreground block mb-1">از تاریخ</label>
          <DatePicker size="sm" className="w-36" value={from} onChange={setFrom} ariaLabel="از تاریخ" />
        </div>
        <div>
          <label className="text-[11px] text-muted-foreground block mb-1">تا تاریخ</label>
          <DatePicker size="sm" className="w-36" value={to} onChange={setTo} ariaLabel="تا تاریخ" />
        </div>
        {canManage && (
          <>
            <Button size="sm" onClick={openCreate} className="h-8"><Plus className="h-3.5 w-3.5 ml-1" /> هزینهٔ جدید</Button>
            <Button variant="outline" size="sm" onClick={() => setCatDialogOpen(true)} className="h-8"><Tags className="h-3.5 w-3.5 ml-1" /> دستهٔ جدید</Button>
          </>
        )}
      </div>

      <h3 className="text-sm font-bold mb-2">ریز هزینه‌ها</h3>
      {loading ? (
        <LoadingRows cols={6} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState text="هزینه‌ای در این بازه ثبت نشده" />
      ) : (
        <div className="rounded-lg border overflow-x-auto mb-5">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="p-2 text-right">تاریخ</th>
                <th className="p-2 text-right">برچسب قدیمی</th>
                <th className="p-2 text-right">دسته</th>
                <th className="p-2 text-right">مبلغ</th>
                <th className="p-2 text-right">شرح</th>
                {canManage && <th className="p-2 text-right">اقدام</th>}
              </tr>
            </thead>
            <tbody>
              {data.items.map(x => (
                <tr key={x.id} className="border-t">
                  <td className="p-2 text-xs"><JDate d={x.createdAt} /></td>
                  <td className="p-2 text-xs" dir="ltr">{x.category}</td>
                  <td className="p-2 text-xs">{x.categoryRef?.name ?? 'بدون دسته'}</td>
                  <td className="p-2 font-bold"><Money rls={x.amountRls} /></td>
                  <td className="p-2 text-xs">{x.description ?? '—'}</td>
                  {canManage && (
                    <td className="p-2">
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" className="h-7" onClick={() => openEdit(x)}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="sm" className="h-7 text-rose-600" onClick={() => setDeleting(x)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 className="text-sm font-bold mb-2">گزارش ماهانه per دسته</h3>
      {!report || report.byMonthCategory.length === 0 ? (
        <EmptyState text="دادهٔ گزارشی نیست" />
      ) : (
        <div className="rounded-lg border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="p-2 text-right">ماه</th>
                <th className="p-2 text-right">دسته</th>
                <th className="p-2 text-right">تعداد</th>
                <th className="p-2 text-right">جمع مبلغ</th>
              </tr>
            </thead>
            <tbody>
              {report.byMonthCategory.map((r, i) => (
                <tr key={`${r.month}|${r.categoryName}|${i}`} className="border-t">
                  <td className="p-2 text-xs">{r.monthLabel}</td>
                  <td className="p-2 text-xs">{r.categoryName}</td>
                  <td className="p-2 text-xs">{r.count}</td>
                  <td className="p-2 font-bold"><Money rls={r.amountRls} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* دیالوگ ایجاد/ویرایش هزینه */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? 'ویرایش هزینه' : 'ثبت هزینهٔ جدید'}</DialogTitle>
            <DialogDescription>اجاره، حقوق، حمل و… — در گزارش سود خالص (multi-partner) کسر می‌شود</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">مبلغ (ریال)</label>
              <Input type="number" value={form.amountRls} onChange={e => setForm(f => ({ ...f, amountRls: e.target.value }))} className="h-8 text-xs" dir="ltr" />
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">دسته</label>
              <Select value={form.categoryId} onValueChange={v => setForm(f => ({ ...f, categoryId: v }))}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">بدون دسته</SelectItem>
                  {(categories?.items ?? []).map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[11px] text-muted-foreground block mb-1">شرح</label>
              <Input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} className="h-8 text-xs" placeholder="مثلاً اجارهٔ آذر — بنک" />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>انصراف</Button>
            <Button size="sm" onClick={submit} disabled={busy}>{editing ? 'ذخیره' : 'ثبت هزینه'}</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* دیالوگ دستهٔ جدید */}
      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>دستهٔ هزینهٔ جدید</DialogTitle>
            <DialogDescription>مثلاً: اجاره، حقوق و دستمزد، حمل‌ونقل، آب و برق و گاز</DialogDescription>
          </DialogHeader>
          <Input value={catName} onChange={e => setCatName(e.target.value)} placeholder="نام دسته" className="h-8 text-xs" />
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={() => setCatDialogOpen(false)}>انصراف</Button>
            <Button size="sm" onClick={addCategory} disabled={busy}>ایجاد دسته</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* دیالوگ حذف */}
      <Dialog open={!!deleting} onOpenChange={v => !v && setDeleting(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>حذف هزینه</DialogTitle>
            <DialogDescription><Money rls={deleting?.amountRls ?? 0} /> — {deleting?.description ?? 'بدون شرح'}</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" size="sm" onClick={() => setDeleting(null)}>انصراف</Button>
            <Button variant="destructive" size="sm" onClick={doDelete} disabled={busy}>حذف</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
