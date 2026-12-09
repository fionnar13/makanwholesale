'use client'
// کارت مرکزی صفحه ورود — معادل .app شیشه‌ای مرجع با شعاع ۳۶px
// ساختار: هدر (لوگو + عنوان) → تب‌ها → فرم فعال → فوتر (فراموشی رمز / سوییچ ثبت‌نام)
// پس از ورود موفق، کاربر به مسیر اصلی سامانه (/) هدایت می‌شود — نشست از کوکی HttpOnly
import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { KeyRound } from "lucide-react"
import { LogoImg } from "@/components/app/kit"
import { AuthTabs } from "./AuthTabs"
import { LoginForm, type LoginSuccessUser } from "./LoginForm"
import { RegisterForm } from "./RegisterForm"
import { toggleTab, type AuthTab } from "./validation"

export function AuthPanel({ initialTab = "login" }: { initialTab?: AuthTab }) {
  const [tab, setTab] = useState<AuthTab>(initialTab)
  const router = useRouter()

  const onSuccess = (_u: LoginSuccessUser) => {
    // نشست با کوکی ساخته شده است؛ اپ تک‌صفحه‌ای در / نشست را از /api/auth/me می‌خواند
    router.push("/")
    router.refresh()
  }

  return (
    <div className="glass w-full max-w-md rounded-[36px] p-6 sm:p-8 grid gap-5 text-ink-900">
      <div className="grid justify-items-center gap-2 text-center">
        <LogoImg
          src={null}
          alt="لوگو"
          className="hidden"
          fallback={
            <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-b from-[#56a3aa] to-brand-700 text-xl font-black text-white shadow-lg shadow-teal-900/30">
              ب
            </span>
          }
        />
        <h1 className="text-xl font-bold text-ink-900">
          {tab === "login" ? "ورود به حساب" : "ثبت‌نام در سامانه"}
        </h1>
        <p className="text-xs leading-6 text-ink-500">
          سامانه بنکداری هوشمند — سفارش‌گیری، انبار، مالی و ارسال
        </p>
      </div>

      <AuthTabs tab={tab} onTabChange={setTab} />

      {tab === "login" ? (
        <LoginForm onSuccess={onSuccess} />
      ) : (
        <RegisterForm onBack={() => setTab("login")} />
      )}

      {/* فوتر کارت — فراموشی رمز و سوییچ ثبت‌نام */}
      <div className="grid gap-1.5 border-t border-white/60 pt-4 text-center text-xs text-ink-500">
        <Link
          href="/forgot-password"
          className="inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 font-medium text-ink-700 outline-none transition-all duration-200 motion-reduce:transition-none hover:bg-white/40 hover:text-ink-900 focus-visible:ring-2 focus-visible:ring-brand-500/50"
        >
          <KeyRound className="size-3.5" aria-hidden />
          فراموشی رمز عبور
        </Link>
        <p>
          {tab === "login" ? (
            <>
              حساب ندارید؟{" "}
              <button
                type="button"
                onClick={() => setTab(toggleTab(tab))}
                className="font-semibold text-brand-700 underline-offset-4 outline-none transition-all duration-200 motion-reduce:transition-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-500/50"
              >
                ثبت‌نام
              </button>
            </>
          ) : (
            <>
              حساب دارید؟{" "}
              <button
                type="button"
                onClick={() => setTab(toggleTab(tab))}
                className="font-semibold text-brand-700 underline-offset-4 outline-none transition-all duration-200 motion-reduce:transition-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-500/50"
              >
                ورود
              </button>
            </>
          )}
        </p>
      </div>
    </div>
  )
}
