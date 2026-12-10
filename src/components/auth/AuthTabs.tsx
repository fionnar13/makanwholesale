'use client'
// تب‌های ورود/ثبت‌نام — پوستهٔ TabsBar طرح bonakdari (نشانگر سفید کشویی دقیق مرجع)
// منطق سوییچ در toggleTab (validation.ts) خالص و تحت تست unit باقی است
import { TabsBar } from './bonakdari'
import type { AuthTab } from './validation'

export function AuthTabs({ tab, onTabChange }: { tab: AuthTab; onTabChange: (t: AuthTab) => void }) {
  return (
    <TabsBar
      tab={tab}
      onChange={t => onTabChange(t === 'register' ? 'register' : 'login')}
    />
  )
}
