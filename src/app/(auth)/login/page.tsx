// صفحهٔ ورود — بازطراحی «Makan × Tunely» (Server wrapper)
// کامپوننت تعاملی AuthPanel سمت کلاینت اجرا می‌شود؛ این فایل فقط پوستهٔ سرور است
import type { Metadata } from "next"
import { AuthPanel } from "@/components/auth/AuthPanel"

export const metadata: Metadata = {
  title: "ورود | بنکداری هوشمند",
  description: "ورود به سامانه بنکداری هوشمند با شماره موبایل و رمز عبور",
}

export default function LoginPage() {
  return <AuthPanel initialTab="login" />
}
