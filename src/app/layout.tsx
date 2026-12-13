import type { Metadata, Viewport } from "next";
import "vazirmatn/Vazirmatn-font-face.css";
import "./globals.css";
// همهٔ فایل‌های تم باید «مستقیماً» ایمپورت شوند — @import داخل globals.css در
// Next.js 16 (Turbopack) در بیلد تولیدی لود نمی‌شود و سایت بدون استایل بالا می‌آمد.
// ۱) Liquid Glass (داشبورد) ۲) توکن‌های Makan × Tunely ۳) تم «ورود بنکداری» (bd-*)
import "./liquid-glass.css";
import "./liquid-glass-theme.css";
import "./../styles/themes/makan-tunely.css";
import "./../styles/themes/bonakdari-auth.css";
import { Toaster } from "sonner";
import { RegisterServiceWorker } from "@/components/pwa/register-sw";
import { db } from "@/lib/db";

// هویت وب‌سایت از دیتابیس خوانده می‌شود (تنظیم از پنل مدیریت → تب «وب‌سایت»)
// اگر دیتابیس در دسترس نبود، مقادیر پیش‌فرض استفاده می‌شوند
async function readSiteIdentity(): Promise<{ name: string; slogan: string; faviconUrl: string | null }> {
  try {
    const rows = await db.setting.findMany({
      where: { key: { in: ["site.name", "site.slogan", "site.faviconUrl"] } },
    })
    const map = Object.fromEntries(rows.map(r => [r.key, r.value])) as Record<string, string>
    return {
      name: map["site.name"] || "بنکداری هوشمند",
      slogan: map["site.slogan"] || "سامانه مدیریت B2B بنکداری مواد غذایی",
      faviconUrl: map["site.faviconUrl"] || null,
    }
  } catch {
    return { name: "بنکداری هوشمند", slogan: "سامانه مدیریت B2B بنکداری مواد غذایی", faviconUrl: null }
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const site = await readSiteIdentity()
  return {
    title: site.name,
    description: `${site.slogan} — سفارش‌گیری، انبار، مالی، ارسال و تحلیل`,
    keywords: ["بنکداری", "B2B", "عمده‌فروشی", "مدیریت انبار", "سفارش"],
    icons: {
      icon: site.faviconUrl ?? "/logo.svg",
      apple: "/icons/icon-192.png",
    },
    // PWA — فایل مانیفست اپلیکیشن وب پیشرو
    manifest: "/manifest.json",
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: site.name,
    },
    other: {
      // نسخهٔ قدیمی‌تر iOS Safari این تگ را لازم دارد (Next خودش mobile-web-app-capable را می‌گذارد)
      "apple-mobile-web-app-capable": "yes",
    },
  }
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#4c78f6",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body className="antialiased bg-background text-foreground">
        {children}
        <RegisterServiceWorker />
        <Toaster position="bottom-left" dir="rtl" richColors closeButton />
      </body>
    </html>
  );
}
