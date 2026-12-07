import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // روی Vercel خروجی خودش را می‌سازد (VERCEL=1 خودکار ست می‌شود)؛
  // standalone فقط برای Render/Docker/VPS لازم است
  output: process.env.VERCEL ? undefined : "standalone",
  // خطاهای TypeScript دیگر پنهان نمی‌شوند — `npm run typecheck` در CI نیز اجرا می‌شود
  reactStrictMode: false,
  // کتابخانه‌های سمت سرور یکپارچه‌سازی‌ها — از bundle شدن خروجی standalone خارج می‌شوند
  // توجه: exceljs عمداً bundle می‌شود (خارج نیست) — وابستگی‌های ترانزیتیو دوقلو-ESM آن
  // (generator-function / async-function / ...) را ردیاب standalone ناقص کپی می‌کند و لود
  // exceljs در runtime می‌شکند؛ bundle شدن یک‌بار برای همیشه حلش می‌کند.
  // google-auth-library خارج می‌ماند — trace آن کامل است (اسکجولر با آن سبز بوت می‌شود).
  serverExternalPackages: ["google-auth-library"],
};

export default nextConfig;
