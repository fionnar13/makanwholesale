'use client'
// گزارش شریک برای تیم داخلی + تب «شرکای تجاری» — فاز ۳ بخش D (d4)
// PartnerReportView (پیش‌فرض): گزارش یک شریک از GET /api/partners/[id]/reports
//   (مجوز partners.manage — seed: ADMIN + SALES_MANAGER؛ مشاهده در Audit ثبت می‌شود)
// PartnersTab (named): فهرست/ایجاد/ویرایش/فعال-غیرفعال/حذف روی APIهای موجود بخش B
//   و دکمه «گزارش این شریک» که PartnerReportView را در گفتگو باز می‌کند.
import { useEffect, useState } from 'react'
import { apiFetch, useApiData, DataTable, JDate, Field, formatFaNumber } from './kit'
import type { SessionUserLike } from './types'
import { PartnerReportPanel } from './PartnerReportPanel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { BarChart3, Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'

type PartnerRow = {
  id: string
  businessName: string
  contactPhone: string | null
  isActive: boolean
  notes: string | null
  createdAt: string
  user: { id: string; name: string; phone: string | null; email: string | null; isActive: boolean } | null
  productsCount: number
}

// ─── نمای گزارش یک شریک (تیم داخلی) — داخل گفتگو یا تمام‌صفحه ───
export default function PartnerReportView({ partnerId, businessName }: { partnerId: string; businessName: string }) {
  return (
    <div>
      <div className="mb-4">
        <h2 className="text-lg font-bold">گزارش شریک — {businessName}</h2>
        <p className="text-xs text-muted-foreground mt-1">
          منبع: <span dir="ltr">/api/partners/{partnerId}/reports</span> — مشاهدهٔ دادهٔ شریک در سوابق سیستم (Audit) ثبت می‌شود
        </p>
      </div>
      <PartnerReportPanel base={`/api/partners/${partnerId}/reports`} />
    </div>
  )
}

// ─── تب «شرکای تجاری» — CRUD روی APIهای بخش B ───
export function PartnersTab({ user }: { user: SessionUserLike }) {
  const isAdmin = (user.roles ?? []).includes('ADMIN')

  const [q, setQ] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q.trim()), 300)
    return () => clearTimeout(t)
  }, [q])
  const listUrl = debouncedQ ? `/api/partners?q=${encodeURIComponent(debouncedQ)}` : '/api/partners'
  const { data: partners, loading, reload } = useApiData<PartnerRow[]>(listUrl)

  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<PartnerRow | null>(null)
  const [deleting, setDeleting] = useState<PartnerRow | null>(null)
  const [reporting, setReporting] = useState<PartnerRow | null>(null)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  const toggleActive = async (p: PartnerRow, next: boolean) => {
    setTogglingId(p.id)
    try {
      await apiFetch(`/api/partners/${p.id}`, { method: 'PUT', body: JSON.stringify({ isActive: next }) })
      toast.success(next ? 'شریک فعال شد' : 'شریک غیرفعال شد — دسترسی own او بسته می‌شود')
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در تغییر وضعیت')
      reload()
    } finally { setTogglingId(null) }
  }

  const doDelete = async () => {
    if (!deleting) return
    try {
      await apiFetch(`/api/partners/${deleting.id}`, { method: 'DELETE' })
      toast.success('شریک تجاری حذف شد')
      setDeleting(null)
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در حذف')
      setDeleting(null)
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <div className="relative flex-1 min-w-52 max-w-sm">
          <Search className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="جست‌وجوی نام کسب‌وکار، کاربر یا تلفن…"
            className="pr-8 h-9 text-sm"
            aria-label="جست‌وجوی شرکا"
          />
        </div>
        <div className="flex-1" />
        <Button variant="outline" size="sm" onClick={reload}><RefreshCw className="h-3.5 w-3.5 ml-1" /> به‌روزرسانی</Button>
        <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 ml-1" /> شریک جدید</Button>
      </div>

      <DataTable
        columns={[
          {
            key: 'business', header: 'کسب‌وکار', cell: (p: PartnerRow) => (
              <div>
                <div className="text-sm font-medium">{p.businessName}</div>
                {p.notes && <div className="text-[11px] text-muted-foreground line-clamp-1">{p.notes}</div>}
              </div>
            ),
          },
          {
            key: 'user', header: 'کاربر متصل', cell: (p: PartnerRow) => p.user ? (
              <div>
                <div className="text-sm">{p.user.name}</div>
                <div className="text-[11px] text-muted-foreground" dir="ltr">{p.user.phone ?? p.user.email ?? '—'}</div>
              </div>
            ) : <span className="text-xs text-muted-foreground">—</span>,
          },
          { key: 'contact', header: 'تلفن تماس', cell: (p: PartnerRow) => <span className="text-xs" dir="ltr">{p.contactPhone ?? '—'}</span> },
          { key: 'products', header: 'کالاها', cell: (p: PartnerRow) => <span className="text-sm" dir="ltr">{formatFaNumber(p.productsCount)}</span> },
          { key: 'created', header: 'ایجاد', cell: (p: PartnerRow) => <span className="text-xs"><JDate d={p.createdAt} /></span> },
          {
            key: 'status', header: 'وضعیت', cell: (p: PartnerRow) => (
              <div className="flex items-center gap-2">
                <Switch
                  checked={p.isActive}
                  disabled={togglingId === p.id}
                  onCheckedChange={v => toggleActive(p, v)}
                  aria-label={p.isActive ? 'غیرفعال‌سازی شریک' : 'فعال‌سازی شریک'}
                />
                <Badge className={`border-transparent text-[10px] ${p.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-600'}`}>
                  {p.isActive ? 'فعال' : 'غیرفعال'}
                </Badge>
              </div>
            ),
          },
          {
            key: 'actions', header: '', cell: (p: PartnerRow) => (
              <div className="flex gap-1 justify-end">
                <Button variant="ghost" size="sm" onClick={() => setReporting(p)} aria-label="گزارش این شریک" title="گزارش این شریک">
                  <BarChart3 className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setEditing(p)} aria-label="ویرایش"><Pencil className="h-3.5 w-3.5" /></Button>
                {isAdmin && (
                  <Button variant="ghost" size="sm" className="text-rose-600 hover:text-rose-700" onClick={() => setDeleting(p)} aria-label="حذف" title="حذف — فقط مدیر کل">
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            ),
          },
        ]}
        rows={partners ?? []}
        loading={loading}
        rowKey={(p: PartnerRow) => p.id}
        empty="شریک تجاری‌ای ثبت نشده است"
      />

      <CreatePartnerDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={reload} />
      {editing && (
        <EditPartnerDialog partner={editing} onOpenChange={o => !o && setEditing(null)} onSaved={reload} />
      )}

      {/* گزارش این شریک — PartnerReportView روی مسیر [id]/reports */}
      <Dialog open={!!reporting} onOpenChange={o => !o && setReporting(null)}>
        <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="sr-only">گزارش شریک تجاری</DialogTitle>
            <DialogDescription className="sr-only">گزارش موجودی، فروش، عودت، سود-زیان و انقضای شریک</DialogDescription>
          </DialogHeader>
          {reporting && <PartnerReportView partnerId={reporting.id} businessName={reporting.businessName} />}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={o => !o && setDeleting(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف شریک تجاری</AlertDialogTitle>
            <AlertDialogDescription>
              «{deleting?.businessName}» حذف شود؟ پروفایل و نقش PARTNER کاربر برداشته می‌شود؛ شرکای دارای کالای متصل حذف نمی‌شوند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction className="bg-rose-600 hover:bg-rose-700" onClick={doDelete}>حذف</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ─── گفتگوی ایجاد شریک — POST /api/partners (API موجود بخش B) ───
type UserLite = { id: string; name: string; phone: string | null; isActive: boolean }

function CreatePartnerDialog({ open, onOpenChange, onCreated }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onCreated: () => void
}) {
  const { data: users } = useApiData<UserLite[]>(open ? '/api/users' : null)
  const [userId, setUserId] = useState('')
  const [businessName, setBusinessName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [assignRole, setAssignRole] = useState(true)
  const [busy, setBusy] = useState(false)

  const reset = () => {
    setUserId('')
    setBusinessName('')
    setContactPhone('')
    setNotes('')
    setIsActive(true)
    setAssignRole(true)
  }

  const submit = async () => {
    setBusy(true)
    try {
      await apiFetch('/api/partners', {
        method: 'POST',
        body: JSON.stringify({
          userId,
          businessName: businessName.trim(),
          contactPhone: contactPhone.trim() || null,
          isActive,
          notes: notes.trim() || null,
          assignRole,
        }),
      })
      toast.success('شریک تجاری ایجاد شد')
      onOpenChange(false)
      reset()
      onCreated()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در ایجاد شریک')
    } finally { setBusy(false) }
  }

  return (
    <Dialog open={open} onOpenChange={o => { onOpenChange(o); if (!o) reset() }}>
      <DialogContent className="sm:max-w-lg" dir="rtl">
        <DialogHeader>
          <DialogTitle>شریک تجاری جدید</DialogTitle>
          <DialogDescription>پروفایل شریک به یک کاربر متصل می‌شود؛ با اختصاص نقش PARTNER او فقط کالاهای خودش را می‌بیند.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="کاربر" required hint="این کاربر به پروفایل شریک متصل می‌شود">
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger><SelectValue placeholder="انتخاب کاربر…" /></SelectTrigger>
              <SelectContent className="max-h-60">
                {(users ?? []).map(u => (
                  <SelectItem key={u.id} value={u.id} disabled={!u.isActive}>
                    {u.name} {u.phone ? <span dir="ltr" className="text-muted-foreground">({u.phone})</span> : null}{!u.isActive ? ' — غیرفعال' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="نام کسب‌وکار" required>
            <Input value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder="مثلاً شرکت بازرگانی نمونه" />
          </Field>
          <Field label="تلفن تماس">
            <Input dir="ltr" value={contactPhone} onChange={e => setContactPhone(e.target.value)} placeholder="09..." />
          </Field>
          <Field label="یادداشت">
            <Textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} />
          </Field>
          <div className="flex items-center justify-between rounded-lg border px-3 py-2">
            <span className="text-sm">فعال</span>
            <Switch checked={isActive} onCheckedChange={setIsActive} aria-label="فعال" />
          </div>
          <div className="flex items-center justify-between rounded-lg border px-3 py-2">
            <div>
              <div className="text-sm">اختصاص نقش PARTNER</div>
              <div className="text-[11px] text-muted-foreground">بدون این نقش کاربر به هیچ مسیر own دسترسی ندارد</div>
            </div>
            <Switch checked={assignRole} onCheckedChange={setAssignRole} aria-label="اختصاص نقش PARTNER" />
          </div>
          <div className="flex justify-end gap-2 mt-1">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={busy}>انصراف</Button>
            <Button size="sm" onClick={submit} disabled={busy || !userId || businessName.trim().length < 2}>ایجاد شریک</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── گفتگوی ویرایش شریک — PUT /api/partners/[id] (API موجود بخش B) ───
function EditPartnerDialog({ partner, onOpenChange, onSaved }: {
  partner: PartnerRow
  onOpenChange: (o: boolean) => void
  onSaved: () => void
}) {
  const [businessName, setBusinessName] = useState(partner.businessName)
  const [contactPhone, setContactPhone] = useState(partner.contactPhone ?? '')
  const [notes, setNotes] = useState(partner.notes ?? '')
  const [isActive, setIsActive] = useState(partner.isActive)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    try {
      await apiFetch(`/api/partners/${partner.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          businessName: businessName.trim(),
          contactPhone: contactPhone.trim() || null,
          isActive,
          notes: notes.trim() || null,
        }),
      })
      toast.success('تغییرات ذخیره شد')
      onOpenChange(false)
      onSaved()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در ذخیره')
    } finally { setBusy(false) }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" dir="rtl">
        <DialogHeader>
          <DialogTitle>ویرایش شریک — {partner.businessName}</DialogTitle>
          <DialogDescription>غیرفعال‌سازی، دسترسی own شریک را می‌بندد اما داده‌ها باقی می‌ماند.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="نام کسب‌وکار" required>
            <Input value={businessName} onChange={e => setBusinessName(e.target.value)} />
          </Field>
          <Field label="تلفن تماس">
            <Input dir="ltr" value={contactPhone} onChange={e => setContactPhone(e.target.value)} />
          </Field>
          <Field label="یادداشت">
            <Textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} />
          </Field>
          <div className="flex items-center justify-between rounded-lg border px-3 py-2">
            <span className="text-sm">فعال</span>
            <Switch checked={isActive} onCheckedChange={setIsActive} aria-label="فعال" />
          </div>
          <div className="flex justify-end gap-2 mt-1">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={busy}>انصراف</Button>
            <Button size="sm" onClick={submit} disabled={busy || businessName.trim().length < 2}>ذخیره</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
