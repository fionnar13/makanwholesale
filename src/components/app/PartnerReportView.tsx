'use client'
// گزارش شریک برای تیم داخلی + تب «شرکای تجاری» — فاز ۳ بخش D (d4)
// PartnerReportView (پیش‌فرض): گزارش یک شریک از GET /api/partners/[id]/reports
//   (مجوز partners.manage — seed: ADMIN + SALES_MANAGER؛ مشاهده در Audit ثبت می‌شود)
// PartnersTab (named): فهرست/ایجاد/ویرایش/فعال-غیرفعال/حذف روی APIهای موجود بخش B
//   و دکمه «گزارش این شریک» که PartnerReportView را در گفتگو باز می‌کند.
import { useEffect, useState } from 'react'
import { apiFetch, useApiData, DataTable, JDate, Field, formatFaNumber, Money } from './kit'
import type { SessionUserLike } from './types'
import { PartnerReportPanel } from './PartnerReportPanel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DatePicker } from '@/components/ui/date-picker'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { BarChart3, Pencil, PieChart, Plus, RefreshCw, Search, Trash2, Users } from 'lucide-react'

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
  const [sharesOf, setSharesOf] = useState<PartnerRow | null>(null)
  const [shareReportOf, setShareReportOf] = useState<PartnerRow | null>(null)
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
                <Button variant="ghost" size="sm" onClick={() => setSharesOf(p)} aria-label="سهام‌داران" title="سهام‌داران این شریک">
                  <Users className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setShareReportOf(p)} aria-label="گزارش سهم سهام‌داران" title="گزارش سهم سهام‌داران از فروش/سود">
                  <PieChart className="h-3.5 w-3.5" />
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

      {/* سهام‌داران این شریک — مدیریت سهم‌ها + دکمهٔ گزارش سهم */}
      {sharesOf && (
        <ShareholdersDialog
          partner={sharesOf}
          onOpenChange={o => !o && setSharesOf(null)}
          onOpenReport={p => { setSharesOf(null); setShareReportOf(p) }}
        />
      )}

      {/* گزارش سهم سهام‌داران از فروش/سود — فاز سهام‌داری */}
      {shareReportOf && (
        <ShareReportDialog
          partner={shareReportOf}
          onOpenChange={o => !o && setShareReportOf(null)}
        />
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

// ─── سهام‌داران شریک — فاز سهام‌داری (PartnerShare) ───
// سناریو: یک صاحب کار با دو شریک سهام‌دار — سهم هر سهام‌دار از فروش/سود
// shareBp بر نقطهٔ پایهٔ ۱۰۰۰۰ (۵۰۰۰ = ۵۰٪)؛ UI درصد وارد می‌کند و به bp تبدیل می‌شود
type ShareRowUI = {
  id: string
  userId: string
  userName: string
  userPhone: string | null
  shareBp: number
  percent: number
  note: string | null
}

export function ShareholdersDialog({ partner, onOpenChange, onOpenReport }: {
  partner: PartnerRow
  onOpenChange: (o: boolean) => void
  onOpenReport: (p: PartnerRow) => void
}) {
  const { data, loading, reload } = useApiData<{ shares: ShareRowUI[]; allocatedBp: number; remainingBp: number }>(`/api/partners/${partner.id}/shares`)
  const [addOpen, setAddOpen] = useState(false)
  const [editingShare, setEditingShare] = useState<ShareRowUI | null>(null)
  const [deletingShare, setDeletingShare] = useState<ShareRowUI | null>(null)

  const shares = data?.shares ?? []
  const remainingPct = (data?.remainingBp ?? 0) / 100

  const doDelete = async () => {
    if (!deletingShare) return
    try {
      await apiFetch(`/api/partners/${partner.id}/shares/${deletingShare.id}`, { method: 'DELETE' })
      toast.success('سهم حذف شد — باقیمانده به صاحب کار برمی‌گردد')
      setDeletingShare(null)
      reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در حذف سهم')
      setDeletingShare(null)
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>سهام‌داران — {partner.businessName}</DialogTitle>
          <DialogDescription>
            جمع سهم‌های سهام‌داران حداکثر ۱۰۰٪ است؛ باقیمانده سهم صاحب کار است. مبنای گزارش: فروش و سود تخمینی (فرمول D3) گزارش شریک.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
          <span>سهم باقیمانده (صاحب کار)</span>
          <Badge className={remainingPct === 0 ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'} dir="ltr">
            {formatFaNumber(remainingPct)}٪
          </Badge>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenReport(partner)} disabled={shares.length === 0}>
            <PieChart className="h-3.5 w-3.5 ml-1" /> گزارش سهم از فروش/سود
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)} disabled={remainingPct <= 0}>
            <Plus className="h-4 w-4 ml-1" /> سهام‌دار جدید
          </Button>
        </div>

        <DataTable
          columns={[
            {
              key: 'user', header: 'سهام‌دار', cell: (s: ShareRowUI) => (
                <div>
                  <div className="text-sm font-medium">{s.userName}</div>
                  {s.userPhone && <div className="text-[11px] text-muted-foreground" dir="ltr">{s.userPhone}</div>}
                </div>
              ),
            },
            { key: 'pct', header: 'سهم', cell: (s: ShareRowUI) => <span className="text-sm font-bold" dir="ltr">{formatFaNumber(s.percent)}٪</span> },
            { key: 'note', header: 'یادداشت', cell: (s: ShareRowUI) => <span className="text-xs text-muted-foreground">{s.note ?? '—'}</span> },
            {
              key: 'actions', header: '', cell: (s: ShareRowUI) => (
                <div className="flex gap-1 justify-end">
                  <Button variant="ghost" size="sm" onClick={() => setEditingShare(s)} aria-label="ویرایش سهم"><Pencil className="h-3.5 w-3.5" /></Button>
                  <Button variant="ghost" size="sm" className="text-rose-600 hover:text-rose-700" onClick={() => setDeletingShare(s)} aria-label="حذف سهم"><Trash2 className="h-3.5 w-3.5" /></Button>
                </div>
              ),
            },
          ]}
          rows={shares}
          loading={loading}
          rowKey={(s: ShareRowUI) => s.id}
          empty="هنوز سهام‌داری ثبت نشده — کل سهم فعلاً متعلق به صاحب کار است"
        />

        {addOpen && (
          <ShareFormDialog
            partnerId={partner.id}
            remainingBp={data?.remainingBp ?? 0}
            onOpenChange={o => { if (!o) { setAddOpen(false); reload() } }}
          />
        )}
        {editingShare && (
          <ShareFormDialog
            partnerId={partner.id}
            share={editingShare}
            remainingBp={(data?.remainingBp ?? 0) + editingShare.shareBp}
            onOpenChange={o => { if (!o) { setEditingShare(null); reload() } }}
          />
        )}

        <AlertDialog open={!!deletingShare} onOpenChange={o => !o && setDeletingShare(null)}>
          <AlertDialogContent dir="rtl">
            <AlertDialogHeader>
              <AlertDialogTitle>حذف سهم سهام‌دار</AlertDialogTitle>
              <AlertDialogDescription>
                سهم «{deletingShare?.userName}» حذف شود؟ باقیمانده به سهم صاحب کار برمی‌گردد.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>انصراف</AlertDialogCancel>
              <AlertDialogAction className="bg-rose-600 hover:bg-rose-700" onClick={doDelete}>حذف</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  )
}

// فرم افزودن/ویرایش سهم — درصد در UI، shareBp در API (۵۰٪ = ۵۰۰۰bp)
function ShareFormDialog({ partnerId, share, remainingBp, onOpenChange }: {
  partnerId: string
  share?: ShareRowUI
  remainingBp: number
  onOpenChange: (o: boolean) => void
}) {
  const { data: users } = useApiData<UserLite[]>(share ? null : '/api/users')
  const [userId, setUserId] = useState(share?.userId ?? '')
  const [pct, setPct] = useState(share ? String(share.percent) : '')
  const [note, setNote] = useState(share?.note ?? '')
  const [busy, setBusy] = useState(false)
  const remainingPct = remainingBp / 100

  const submit = async () => {
    const pctNum = Number(pct)
    if (!Number.isFinite(pctNum) || pctNum <= 0 || pctNum > 100) {
      toast.error('سهم باید عددی بین ۰ و ۱۰۰ درصد باشد')
      return
    }
    if (!share && pctNum > remainingPct) {
      toast.error(`سهم بیشتر از باقیماندهٔ قابل تخصیص است (${formatFaNumber(remainingPct)}٪)`)
      return
    }
    setBusy(true)
    try {
      const shareBp = Math.round(pctNum * 100)
      if (share) {
        await apiFetch(`/api/partners/${partnerId}/shares/${share.id}`, { method: 'PUT', body: JSON.stringify({ shareBp, note: note.trim() || null }) })
        toast.success('سهم به‌روزرسانی شد')
      } else {
        await apiFetch(`/api/partners/${partnerId}/shares`, { method: 'POST', body: JSON.stringify({ userId, shareBp, note: note.trim() || null }) })
        toast.success('سهام‌دار ثبت شد')
      }
      onOpenChange(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا در ذخیرهٔ سهم')
    } finally { setBusy(false) }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle>{share ? 'ویرایش سهم' : 'سهام‌دار جدید'}</DialogTitle>
          <DialogDescription>
            {share ? 'تغییر درصد سهم — جمع با سایر سهام‌داران نباید از ۱۰۰٪ بگذرد' : `سهم قابل تخصیص فعلی: ${formatFaNumber(remainingPct)}٪`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {!share && (
            <Field label="کاربر سهام‌دار" required>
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
          )}
          <Field label="سهم (درصد)" required hint={`حداکثر مجاز در این فرم: ${formatFaNumber(remainingPct)}٪`}>
            <Input dir="ltr" inputMode="decimal" value={pct} onChange={e => setPct(e.target.value)} placeholder="مثلاً 50" />
          </Field>
          <Field label="یادداشت">
            <Input value={note} onChange={e => setNote(e.target.value)} placeholder="مثلاً سهام‌دار ۵۰٪ طبق قرارداد" />
          </Field>
          <div className="flex justify-end gap-2 mt-1">
            <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={busy}>انصراف</Button>
            <Button size="sm" onClick={submit} disabled={busy || (!share && !userId) || !pct}>ذخیره</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── گزارش سهم سهام‌داران از فروش/سود — مبنا: گزارش شریک (فروش DELIVERED/COMPLETED + سود D3 تخمینی) ───
type ShareReportShareRowUI = { userId: string; userName: string; percent: number; salesShareRls: number; profitShareRls: number }
type ShareReportPartnerUI = {
  partnerId: string
  businessName: string
  salesTotalRls: number
  grossEstimatedRls: number
  cogsUnavailableQtyBase: number
  shares: ShareReportShareRowUI[]
  allocatedSalesRls: number
  allocatedProfitRls: number
  unallocated: { percent: number; salesRls: number; profitRls: number }
}
type ShareReportUI = { from: string; to: string; partners: ShareReportPartnerUI[]; totals: { salesRls: number; grossEstimatedRls: number } }
type ShareReportRow = { key: string; name: string; percent: number; sales: number; profit: number; isOwner?: boolean }

export function ShareReportDialog({ partner, onOpenChange }: {
  partner: PartnerRow
  onOpenChange: (o: boolean) => void
}) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [qs, setQs] = useState(`partnerId=${partner.id}`)
  const [submitted, setSubmitted] = useState(false)
  const { data, loading } = useApiData<ShareReportUI>(submitted ? `/api/partner-shares/report?${qs}` : null)

  const apply = () => {
    const p = new URLSearchParams()
    p.set('partnerId', partner.id)
    if (from) p.set('from', new Date(from).toISOString())
    if (to) p.set('to', new Date(to).toISOString())
    setQs(p.toString())
    setSubmitted(true)
  }

  const rows: ShareReportRow[] = []
  const pr = data?.partners?.[0]
  if (pr) {
    for (const s of pr.shares) rows.push({ key: s.userId, name: s.userName, percent: s.percent, sales: s.salesShareRls, profit: s.profitShareRls })
    rows.push({ key: '__owner', name: 'صاحب کار (تخصیص‌نشده)', percent: pr.unallocated.percent, sales: pr.unallocated.salesRls, profit: pr.unallocated.profitRls, isOwner: true })
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>گزارش سهم سهام‌داران — {partner.businessName}</DialogTitle>
          <DialogDescription>
            فروش بازه = سفارش‌های تحویل‌شده/تکمیل‌شده؛ سود = سود ناخالص تخمینی فرمول D3 گزارش شریک. مشاهده در Audit ثبت می‌شود.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          <Field label="از تاریخ">
            <DatePicker className="w-full" value={from} onChange={setFrom} ariaLabel="از تاریخ" />
          </Field>
          <Field label="تا تاریخ">
            <DatePicker className="w-full" value={to} onChange={setTo} ariaLabel="تا تاریخ" />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={apply}>
            <RefreshCw className="h-3.5 w-3.5 ml-1" /> محاسبه
          </Button>
        </div>

        {loading ? (
          <p className="text-sm text-muted-foreground py-6 text-center">در حال محاسبه…</p>
        ) : !submitted ? (
          <p className="text-sm text-muted-foreground py-6 text-center">بازه را انتخاب و «محاسبه» را بزنید — پیش‌فرض اگر بازه ندهید اول ماه جاری تا اکنون است</p>
        ) : !pr ? (
          <p className="text-sm text-muted-foreground py-6 text-center">داده‌ای برای این بازه یافت نشد</p>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border p-2">
                <div className="text-[11px] text-muted-foreground">فروش بازه</div>
                <div className="text-sm font-bold"><Money rls={pr.salesTotalRls} /></div>
              </div>
              <div className="rounded-lg border p-2">
                <div className="text-[11px] text-muted-foreground">سود تخمینی (D3)</div>
                <div className="text-sm font-bold"><Money rls={pr.grossEstimatedRls} /></div>
              </div>
              <div className="rounded-lg border p-2">
                <div className="text-[11px] text-muted-foreground">بهای ناموجود (لات بی‌هزینه)</div>
                <div className="text-sm font-bold" dir="ltr">{formatFaNumber(pr.cogsUnavailableQtyBase)}</div>
              </div>
            </div>

            <DataTable
              columns={[
                { key: 'name', header: 'سهام‌دار', cell: (r: ShareReportRow) => <span className={`text-sm ${r.isOwner ? 'text-muted-foreground' : 'font-medium'}`}>{r.name}</span> },
                { key: 'pct', header: 'سهم', cell: (r: ShareReportRow) => <span className="text-sm" dir="ltr">{formatFaNumber(r.percent)}٪</span> },
                { key: 'sales', header: 'سهم از فروش', cell: (r: ShareReportRow) => <span className="text-sm"><Money rls={r.sales} /></span> },
                { key: 'profit', header: 'سهم از سود', cell: (r: ShareReportRow) => <span className="text-sm"><Money rls={r.profit} /></span> },
              ]}
              rows={rows}
              rowKey={(r: ShareReportRow) => r.key}
              empty="هنوز سهام‌داری ثبت نشده است"
            />
            <p className="text-[11px] text-muted-foreground">
              جمع سهم‌ها با گرد کردن هر ردیف محاسبه می‌شود؛ باقیماندهٔ گرد کردن در سطر «صاحب کار» می‌ماند تا هیچ ریالی گم نشود.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
