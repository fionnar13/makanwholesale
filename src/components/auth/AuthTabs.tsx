'use client'
// تب‌های ورود/ثبت‌نام — پوستهٔ Tabs کیت «Makan × Tunely»
// منطق سوییچ در toggleTab (validation.ts) خالص و تحت تست unit است
import { LogIn, UserPlus } from "lucide-react"
import { Tabs } from "@/components/mk/Tabs"
import type { AuthTab } from "./validation"

export function AuthTabs({ tab, onTabChange }: { tab: AuthTab; onTabChange: (t: AuthTab) => void }) {
  return (
    <Tabs
      ariaLabel="ورود یا ثبت‌نام"
      value={tab}
      onValueChange={v => onTabChange(v === "register" ? "register" : "login")}
      items={[
        { value: "login", label: "ورود", icon: <LogIn className="size-4" aria-hidden /> },
        { value: "register", label: "ثبت‌نام", icon: <UserPlus className="size-4" aria-hidden /> },
      ]}
      className="w-full [&>[role=tab]]:flex-1"
    />
  )
}
