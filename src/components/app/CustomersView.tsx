'use client'
// مشتریان عمده — لیست، ایجاد، پرونده کامل (شعب/اعتبار/گردش/باشگاه/تاریخچه خرید)
import { useState } from 'react'
import { apiFetch, useApiData, DataTable, Money, JDate, PageHeader, StatusBadge, Field, formatFaNumber } from './kit'
import type { CustomerListItem, CustomerDetail, CustomerHistory, SessionUserLike, BranchItem } from './types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Progress } from '@/components/ui/progress'
import { Plus, RefreshCw, Store, Award, ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { BUSINESS_TYPE_LABELS, GROUP_LABELS, ENTRY_TYPE_LABELS, CLUB_TIER_LABELS, CLUB_TIER_BADGE_CLASS } from '@/lib/format'
import { nextTierInfo } from '@/lib/loyalty'
import { useLgSkin } from '@/hooks/use-lg-skin'

// نشان سطح باشگاه — لیست و پرونده
export function TierBadge({ tier, className }: { tier: string; className?: string }) {
  return (
    <Badge variant="outline" className={`${CLUB_TIER_BADGE_CLASS[tier] ?? ''} ${className ?? ''}`}>
      {CLUB_TIER_LABELS[tier] ?? tier}
    </Badge>
  )
}

type Territory = { id: string; name: string; code: string }

export default function CustomersView({ user }: { user: SessionUserLike }) {
  const [q, setQ] = useState('')
  const [tier, setTier] = useState('ALL')
  const [createOpen, setCreateOpen] = useState(false)
  const [detailId, setDetailId] = useState<string | null>(null)
  const tierQs = tier !== 'ALL' ? `&tier=${tier}` : ''
  const { data, loading, error, reload } = useApiData<CustomerListItem[]>(`/api/customers?1=1${q ? `&q=${encodeURIComponent(q)}` : ''}${tierQs}`)
  const { data: territories } = useApiData<Territory[]>('/api/territories')

  const rows = data ?? []

  return (
    <div>
      <PageHeader
        title="مشتریان عمده"
        desc="خواربارفروشی‌ها، سوپرمارکت‌ها و فروشگاه‌های مواد غذایی — با شعب، سقف اعتبار، گردش حساب و باشگاه مشتریان"
        actions={
          <>
            <Button variant="outline" size="sm" onClick={reload}><RefreshCw className="h-4 w-4 ml-1" /> به‌روزرسانی</Button>
            {user.permissions.includes('customers.manage') && (
              <Button size="sm" onClick={() => setCreateOpen(true)}><Plus className="h-4 w-4 ml-1" /> مشتری جدید</Button>
            )}
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="max-w-64 flex-1 min-w-48">
          <Input placeholder="جستجوی نام، کد یا تلفن…" value={q} onChange={e => setQ(e.target.value)} />
        </div>
        {/* فیلتر سطح باشگاه — فاز تکمیل مشتریان */}
        <Select value={tier} onValueChange={setTier}>
          <SelectTrigger className="w-44" aria-label="فیلتر سطح باشگاه"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همهٔ سطوح باشگاه</SelectItem>
            <SelectItem value="GOLD">طلایی</SelectItem>
            <SelectItem value="SILVER">نقره‌ای</SelectItem>
            <SelectItem value="BRONZE">برنزی</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error ? (
        <p className="text-sm text-rose-600 py-6 text-center">{error}</p>
      ) : (
        <DataTable
          columns={[
            { key: 'code', header: 'کد', cell: (c: CustomerListItem) => <span className="font-mono text-xs" dir="ltr">{c.code}</span> },
            {
              key: 'shop', header: 'فروشگاه', cell: (c: CustomerListItem) => (
                <div className="flex items-center gap-2">
                  <Store className="h-4 w-4 text-stone-400" />
                  <div>
                    <div className="text-sm font-medium">{c.shopName} {c.isDemo && <Badge variant="outline" className="text-[9px]">DEMO</Badge>}</div>
                    <div className="text-[11px] text-muted-foreground">{BUSINESS_TYPE_LABELS[c.businessType]} — {GROUP_LABELS[c.groupKey]}</div>
                  </div>
                </div>
              ),
            },
            { key: 'phone', header: 'تلفن', cell: (c: CustomerListItem) => <span className="text-xs" dir="ltr">{c.phone}</span> },
            { key: 'territory', header: 'منطقه', cell: (c: CustomerListItem) => <span className="text-xs">{c.territory ?? '—'}</span> },
            {
              key: 'club', header: 'باشگاه', cell: (c: CustomerListItem) => (
                <div className="flex items-center gap-1.5">
                  <TierBadge tier={c.clubTier} />
                  <span className="text-[11px] text-muted-foreground">{formatFaNumber(c.loyaltyPoints)} امتیاز</span>
                </div>
              ),
            },
            { key: 'balance', header: 'مانده بدهی', cell: (c: CustomerListItem) => <Money rls={c.balanceRls} className={`text-sm font-bold ${c.balanceRls > 0 ? 'text-amber-700' : 'text-emerald-700'}`} /> },
            { key: 'credit', header: 'اعتبار مانده', cell: (c: CustomerListItem) => <span className="text-xs"><Money rls={c.remainingCreditRls} /> <span className="text-muted-foreground">از {formatFaNumber(c.creditLimitRls / 10)} ت</span></span> },
            { key: 'branches', header: 'شعب', cell: (c: CustomerListItem) => <span className="text-xs">{formatFaNumber(c.branchesCount)}</span> },
            { key: 'status', header: 'وضعیت', cell: (c: CustomerListItem) => <StatusBadge status={c.status} /> },
            { key: 'actions', header: '', cell: (c: CustomerListItem) => <Button variant="ghost" size="sm" onClick={() => setDetailId(c.id)}>پرونده</Button> },
          ]}
          rows={rows}
          loading={loading}
          rowKey={(c: CustomerListItem) => c.id}
          empty="مشتری‌ای یافت نشد"
        />
      )}

      <CreateCustomerDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={reload} territories={territories ?? []} />
      <CustomerDetailDialog id={detailId} onClose={() => setDetailId(null)} onChanged={reload} canManage={user.permissions.includes('customers.manage')} />
    </div>
  )
}

function CreateCustomerDialog({ open, onOpenChange, onCreated, territories }: {
  open: boolean
  onOpenChange: (v: boolean) => void
  onCreated: () => void
  territories: Territory[]
}) {
  const [form, setForm] = useState({ shopName: '', ownerName: '', phone: '', address: '', groupKey: 'REGULAR', businessType: 'GROCERY', territoryId: '', creditLimitToman: '0', creditDays: '0', branchName: '', branchAddress: '' })
  const [busy, setBusy] = useState(false)

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  const submit = async () => {
    if (!form.shopName || !form.phone || !form.branchName) {
      toast.error('نام فروشگاه، تلفن و نام شعبه الزامی است')
      return
    }
    setBusy(true)
    try {
      await apiFetch('/api/customers', {
        method: 'POST',
        body: JSON.stringify({
          shopName: form.shopName,
          businessType: form.businessType,
          groupKey: form.groupKey,
          ownerName: form.ownerName || null,
          phone: form.phone,
          address: form.address || null,
          territoryId: form.territoryId || null,
          creditLimitRls: Math.round(Number(form.creditLimitToman || 0) * 10),
          creditDays: Number(form.creditDays || 0),
          branches: [{ name: form.branchName, address: form.branchAddress || null, phone: form.phone }],
        }),
      })
      toast.success('مشتری ثبت شد')
      onCreated()
      onOpenChange(false)
      setForm({ shopName: '', ownerName: '', phone: '', address: '', groupKey: 'REGULAR', businessType: 'GROCERY', territoryId: '', creditLimitToman: '0', creditDays: '0', branchName: '', branchAddress: '' })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'ثبت ناموفق بود')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>مشتری جدید</DialogTitle><DialogDescription>اطلاعات کسب‌وکار و شعبه اصلی را ثبت کنید.</DialogDescription></DialogHeader>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="نام فروشگاه" required><Input value={form.shopName} onChange={e => set('shopName', e.target.value)} /></Field>
          <Field label="نام مالک"><Input value={form.ownerName} onChange={e => set('ownerName', e.target.value)} /></Field>
          <Field label="تلفن" required><Input dir="ltr" value={form.phone} onChange={e => set('phone', e.target.value)} /></Field>
          <Field label="نوع کسب‌وکار">
            <Select value={form.businessType} onValueChange={v => set('businessType', v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="GROCERY">خواربارفروشی</SelectItem>
                <SelectItem value="SUPERMARKET">سوپرمارکت</SelectItem>
                <SelectItem value="OTHER">سایر</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="گروه مشتری (مبنای قیمت‌گذاری)">
            <Select value={form.groupKey} onValueChange={v => set('groupKey', v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="REGULAR">معمولی</SelectItem>
                <SelectItem value="GOLD">طلایی</SelectItem>
                <SelectItem value="WHOLESALE">عمده</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="منطقه فروش">
            <Select value={form.territoryId} onValueChange={v => set('territoryId', v)}>
              <SelectTrigger><SelectValue placeholder="بدون منطقه" /></SelectTrigger>
              <SelectContent>
                {territories.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="آدرس"><Input value={form.address} onChange={e => set('address', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="سقف اعتبار (تومان)" hint="۰ = بدون اعتبار"><Input dir="ltr" type="number" min={0} value={form.creditLimitToman} onChange={e => set('creditLimitToman', e.target.value)} /></Field>
            <Field label="مهلت تسویه (روز)"><Input dir="ltr" type="number" min={0} value={form.creditDays} onChange={e => set('creditDays', e.target.value)} /></Field>
          </div>
          <Field label="نام شعبه اول" required><Input value={form.branchName} onChange={e => set('branchName', e.target.value)} /></Field>
          <Field label="آدرس شعبه"><Input value={form.branchAddress} onChange={e => set('branchAddress', e.target.value)} /></Field>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>انصراف</Button>
          <Button onClick={submit} disabled={busy}>{busy ? 'در حال ثبت…' : 'ثبت مشتری'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function CustomerDetailDialog({ id, onClose, onChanged, canManage }: { id: string | null; onClose: () => void; onChanged: () => void; canManage: boolean }) {
  const { data, loading, error, reload } = useApiData<CustomerDetail>(id ? `/api/customers/${id}` : null)
  const [branchOpen, setBranchOpen] = useState(false)
  const [branch, setBranch] = useState({ name: '', address: '', phone: '' })
  const [busy, setBusy] = useState(false)

  const addBranch = async () => {
    if (!id || !branch.name) { toast.error('نام شعبه الزامی است'); return }
    setBusy(true)
    try {
      await apiFetch(`/api/customers/${id}/branches`, { method: 'POST', body: JSON.stringify({ name: branch.name, address: branch.address || null, phone: branch.phone || null }) })
      toast.success('شعبه اضافه شد')
      setBranchOpen(false); setBranch({ name: '', address: '', phone: '' })
      reload(); onChanged()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا')
    } finally { setBusy(false) }
  }

  const toggleStatus = async () => {
    if (!data) return
    const next = data.status === 'ACTIVE' ? 'BLOCKED' : 'ACTIVE'
    try {
      await apiFetch(`/api/customers/${data.id}`, { method: 'PATCH', body: JSON.stringify({ status: next }) })
      toast.success(next === 'ACTIVE' ? 'مشتری فعال شد' : 'مشتری مسدود شد')
      reload(); onChanged()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'خطا') }
  }

  return (
    <Dialog open={!!id} onOpenChange={v => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[92vh] overflow-y-auto">
        {loading && <p className="text-sm text-center py-8 text-muted-foreground">در حال بارگذاری…</p>}
        {error && <p className="text-sm text-rose-600 text-center py-8">{error}</p>}
        {data && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">{data.shopName} <StatusBadge status={data.status} /> {data.isDemo && <Badge variant="outline">DEMO</Badge>}</DialogTitle>
              <DialogDescription>کد <span dir="ltr">{data.code}</span> | ثبت در <JDate d={data.createdAt} /> | {data.territory?.name ?? 'بدون منطقه'}</DialogDescription>
            </DialogHeader>

            {/* کارت شیشه‌ای باشگاه مشتریان — امتیاز و سطح فعلی + پیشرفت تا سطح بعد */}
            <LoyaltyCard points={data.loyaltyPoints} tier={data.clubTier} segmentLabel={data.rfm?.segmentLabel} />

            <Tabs defaultValue="summary">
              <TabsList>
                <TabsTrigger value="summary">خلاصه</TabsTrigger>
                <TabsTrigger value="history">تاریخچه خرید</TabsTrigger>
              </TabsList>

              <TabsContent value="summary" className="mt-3 grid gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
                  <div className="rounded-lg border bg-amber-50 p-3"><div className="text-xs text-muted-foreground">مانده بدهی</div><Money rls={data.balanceRls} className="font-black text-amber-700" /></div>
                  <div className="rounded-lg border bg-stone-50 p-3"><div className="text-xs text-muted-foreground">سقف اعتبار</div><Money rls={data.creditLimitRls} className="font-bold" /></div>
                  <div className="rounded-lg border bg-emerald-50 p-3"><div className="text-xs text-muted-foreground">اعتبار باقی‌مانده</div><Money rls={data.remainingCreditRls} className="font-bold text-emerald-700" /></div>
                  <div className="rounded-lg border bg-stone-50 p-3"><div className="text-xs text-muted-foreground">خرید کل (تحویل‌شده)</div><Money rls={data.totalPurchasesRls} className="font-bold" /></div>
                </div>

                {canManage && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setBranchOpen(true)}><Plus className="h-4 w-4 ml-1" /> افزودن شعبه</Button>
                    <Button size="sm" variant={data.status === 'ACTIVE' ? 'destructive' : 'default'} onClick={toggleStatus}>
                      {data.status === 'ACTIVE' ? 'مسدودسازی' : 'فعال‌سازی'}
                    </Button>
                  </div>
                )}

                <div>
                  <div className="text-xs font-bold text-muted-foreground mb-2">شعب ({formatFaNumber(data.branches.length)})</div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {data.branches.map((b: BranchItem) => (
                      <div key={b.id} className="rounded-lg border px-3 py-2 text-xs">
                        <div className="font-medium">{b.name}</div>
                        <div className="text-muted-foreground mt-0.5">{b.address ?? '—'} | <span dir="ltr">{b.phone ?? '—'}</span></div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-muted-foreground mb-2">سفارش‌های اخیر</div>
                  {data.recentOrders.length === 0 ? <p className="text-xs text-muted-foreground">سفارشی ثبت نشده</p> : (
                    <Table>
                      <TableHeader><TableRow><TableHead>شماره</TableHead><TableHead>وضعیت</TableHead><TableHead>مبلغ</TableHead><TableHead>تاریخ</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {data.recentOrders.map(o => (
                          <TableRow key={o.id}>
                            <TableCell className="font-mono text-xs" dir="ltr">{o.orderNo}</TableCell>
                            <TableCell><StatusBadge status={o.status} /></TableCell>
                            <TableCell><Money rls={o.totalRls} className="text-xs" /></TableCell>
                            <TableCell className="text-xs"><JDate d={o.createdAt} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>

                <div>
                  <div className="text-xs font-bold text-muted-foreground mb-2">گردش حساب اخیر (از Ledger مالی)</div>
                  {data.recentLedger.length === 0 ? <p className="text-xs text-muted-foreground">گردشی ثبت نشده</p> : (
                    <div className="max-h-48 overflow-y-auto">
                      <Table>
                        <TableHeader><TableRow><TableHead>سند</TableHead><TableHead>مبلغ</TableHead><TableHead>توضیح</TableHead><TableHead>تاریخ</TableHead></TableRow></TableHeader>
                        <TableBody>
                          {data.recentLedger.map(l => (
                            <TableRow key={l.id}>
                              <TableCell className="text-xs">{ENTRY_TYPE_LABELS[l.entryType] ?? l.entryType}</TableCell>
                              <TableCell><Money rls={l.amountRls} sign className={`text-xs font-bold ${l.amountRls > 0 ? 'text-amber-700' : 'text-emerald-700'}`} /></TableCell>
                              <TableCell className="text-xs text-muted-foreground">{l.description ?? '—'}</TableCell>
                              <TableCell className="text-xs"><JDate d={l.createdAt} time /></TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="history" className="mt-3">
                <PurchaseHistoryTab customerId={data.id} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </DialogContent>

      <Dialog open={branchOpen} onOpenChange={setBranchOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>افزودن شعبه</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <Field label="نام شعبه" required><Input value={branch.name} onChange={e => setBranch(b => ({ ...b, name: e.target.value }))} /></Field>
            <Field label="آدرس"><Input value={branch.address} onChange={e => setBranch(b => ({ ...b, address: e.target.value }))} /></Field>
            <Field label="تلفن"><Input dir="ltr" value={branch.phone} onChange={e => setBranch(b => ({ ...b, phone: e.target.value }))} /></Field>
            <Button onClick={addBranch} disabled={busy}>{busy ? 'در حال ثبت…' : 'ثبت شعبه'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}

// ─── باشگاه مشتریان — کارت شیشه‌ای امتیاز و سطح (فاز تکمیل مشتریان) ───
function LoyaltyCard({ points, tier, segmentLabel }: { points: number; tier: string; segmentLabel?: string }) {
  const lgOn = useLgSkin()
  const info = nextTierInfo(points)
  return (
    <div className={lgOn ? 'lg-glass lg-panel' : 'rounded-xl border bg-gradient-to-l from-amber-50 to-card p-4'} aria-label="باشگاه مشتریان">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid place-items-center h-9 w-9 rounded-full bg-yellow-100 text-yellow-700 shrink-0" aria-hidden>
            <Award className="h-5 w-5" />
          </span>
          <div>
            <div className="text-[11px] text-muted-foreground">باشگاه مشتریان — سطح فعلی</div>
            <div className="flex items-center gap-2 mt-0.5">
              <TierBadge tier={tier} />
              {segmentLabel && <span className="text-[11px] text-muted-foreground">رفتار خرید: {segmentLabel}</span>}
            </div>
          </div>
        </div>
        <div className="text-left">
          <div className="text-[11px] text-muted-foreground">امتیاز انباشته</div>
          <div className="text-2xl font-black" style={{ color: 'var(--lg-c2, #b45309)' }}>{formatFaNumber(points)}</div>
        </div>
      </div>
      <div className="mt-3">
        {info.nextTier ? (
          <>
            <Progress value={info.progressPct} aria-label="پیشرفت تا سطح بعد" />
            <div className="text-[11px] text-muted-foreground mt-1.5">
              {formatFaNumber(info.pointsRemaining)} امتیاز دیگر تا سطح <b>{CLUB_TIER_LABELS[info.nextTier] ?? info.nextTier}</b> — هر ۱۰۰٬۰۰۰ تومان خرید = ۱ امتیاز
            </div>
          </>
        ) : (
          <div className="text-[11px] text-muted-foreground">بالاترین سطح باشگاه — تبریک</div>
        )}
      </div>
    </div>
  )
}

// ─── تاریخچه خرید — تب پرونده مشتری؛ ردیف‌ها با اقلام بازشونده ───
function PurchaseHistoryTab({ customerId }: { customerId: string }) {
  const { data, loading, error } = useApiData<CustomerHistory>(customerId ? `/api/customers/${customerId}/history` : null)
  const [openId, setOpenId] = useState<string | null>(null)

  if (error) return <p className="text-sm text-rose-600 py-4 text-center">{error}</p>
  if (loading) return <p className="text-sm text-center py-6 text-muted-foreground">در حال بارگذاری تاریخچه…</p>
  if (!data) return null

  const s = data.summary

  return (
    <div className="grid gap-3">
      {/* خلاصهٔ دوره */}
      <div className="grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-lg border bg-stone-50 p-2.5"><div className="text-[11px] text-muted-foreground">سفارش‌ها</div><b>{formatFaNumber(s.ordersCount)}</b> <span className="text-[11px] text-muted-foreground">({formatFaNumber(s.deliveredCount)} تحویل‌شده)</span></div>
        <div className="rounded-lg border bg-emerald-50 p-2.5"><div className="text-[11px] text-muted-foreground">جمع خرید تحویل‌شده</div><Money rls={s.totalRls} className="font-black text-emerald-700" /></div>
        <div className="rounded-lg border bg-stone-50 p-2.5"><div className="text-[11px] text-muted-foreground">آخرین خرید</div><span className="text-xs font-bold">{s.lastPurchaseAt ? <JDate d={s.lastPurchaseAt} /> : '—'}</span></div>
      </div>

      {data.orders.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-6">هیچ سفارشی ثبت نشده است</p>
      ) : (
        <div className="max-h-96 overflow-y-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8"></TableHead>
                <TableHead>شماره</TableHead>
                <TableHead>وضعیت</TableHead>
                <TableHead>فاکتور</TableHead>
                <TableHead>مبلغ</TableHead>
                <TableHead>اقلام</TableHead>
                <TableHead>تاریخ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...data.orders].reverse().map(o => (
                <HistoryRow key={o.id} order={o} open={openId === o.id} onToggle={() => setOpenId(prev => (prev === o.id ? null : o.id))} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}

function HistoryRow({ order: o, open, onToggle }: { order: CustomerHistory['orders'][number]; open: boolean; onToggle: () => void }) {
  return (
    <>
      <TableRow className="cursor-pointer" onClick={onToggle}>
        <TableCell>
          <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </TableCell>
        <TableCell className="font-mono text-xs" dir="ltr">{o.orderNo}</TableCell>
        <TableCell><StatusBadge status={o.status} /></TableCell>
        <TableCell className="text-xs">
          {o.invoice ? (
            <span dir="ltr" className="font-mono">{o.invoice.invoiceNo}</span>
          ) : (
            <span className="text-muted-foreground">—</span>
          )}
        </TableCell>
        <TableCell><Money rls={o.totalRls} className="text-xs font-bold" /></TableCell>
        <TableCell className="text-xs">{formatFaNumber(o.itemsCount)} قلم</TableCell>
        <TableCell className="text-xs"><JDate d={o.createdAt} /></TableCell>
      </TableRow>
      {open && (
        <TableRow>
          <TableCell colSpan={7} className="bg-stone-50/60 p-0">
            <div className="p-3">
              {o.items.length === 0 ? (
                <p className="text-xs text-muted-foreground">قلمی برای این سفارش ثبت نشده است</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>کالا</TableHead>
                      <TableHead>واحد فروش</TableHead>
                      <TableHead>تعداد (پایه)</TableHead>
                      <TableHead>قیمت واحد</TableHead>
                      <TableHead>جمع ردیف</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {o.items.map(i => (
                      <TableRow key={i.id}>
                        <TableCell className="text-xs">
                          {i.productName}
                          <span className="text-[10px] text-muted-foreground mr-1.5" dir="ltr">{i.sku}</span>
                        </TableCell>
                        <TableCell className="text-xs">{i.unitName}</TableCell>
                        <TableCell className="text-xs">{formatFaNumber(i.qtyBase)} {i.baseUnitName}</TableCell>
                        <TableCell><Money rls={i.unitPriceRls} className="text-xs" /></TableCell>
                        <TableCell><Money rls={i.lineTotalRls} className="text-xs font-bold" /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <div className="flex flex-wrap gap-3 mt-2 text-[11px] text-muted-foreground">
                {o.invoice && <span>فاکتور <span dir="ltr" className="font-mono">{o.invoice.invoiceNo}</span> — {o.invoice.status === 'PAID' ? 'پرداخت‌شده' : o.invoice.status === 'ISSUED' ? 'صادرشده' : 'پیش‌نویس'} در <JDate d={o.invoice.issuedAt} /></span>}
                {o.deliveredAt && <span>تحویل در <JDate d={o.deliveredAt} /></span>}
                <span>نحوهٔ پرداخت: {o.payMethod === 'CASH' ? 'نقدی' : o.payMethod === 'TRANSFER' ? 'کارتی/انتقالی' : 'اعتباری'}</span>
                {o.discountTotalRls > 0 && <span>تخفیف: <Money rls={o.discountTotalRls} className="font-bold" /></span>}
              </div>
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  )
}
