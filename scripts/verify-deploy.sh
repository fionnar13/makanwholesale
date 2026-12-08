#!/bin/bash
# verify-deploy.sh — راستی‌آزمایی فقط-خواندنی deployment (برخلاف smoke.sh که داده می‌سازد)
# همهٔ چک‌ها GET یا login است؛ هیچ داده‌ای در دیتابیس ساخته/تغییر نمی‌کند
# استفاده: bash scripts/verify-deploy.sh [BASE_URL]
#   پیش‌فرض: https://mlr-wholesale.vercel.app
#   رمزها از env قابل override اند: VERIFY_ADMIN_PASS / VERIFY_DEMO_PASS
#   (پیش‌فرض‌ها همان مقادیر نمایشی سند STATUS.md — هم‌خوان با smoke.sh)
set -uo pipefail
BASE="${1:-${VERIFY_BASE:-https://mlr-wholesale.vercel.app}}"
ADMIN_PASS="${VERIFY_ADMIN_PASS:-Admin#1404}"
DEMO_PASS="${VERIFY_DEMO_PASS:-Demo#1404}"
JAR_ADMIN=/tmp/verify_jar_admin.txt
JAR_PARTNER=/tmp/verify_jar_partner.txt
rm -f $JAR_ADMIN $JAR_PARTNER
PASS=0; FAIL=0

say() { echo "== $1"; }
check() { # $1=desc $2=expected $3=actual
  if [[ "$3" == *"$2"* ]]; then PASS=$((PASS+1)); echo "   PASS: $1"; else FAIL=$((FAIL+1)); echo "   FAIL: $1 — انتظار: $2 / دریافتی: $3"; fi
}

say "0) سلامت API و دیتابیس"
H=$(curl -s -m 30 "$BASE/api")
check '"db":"up"' '"db":"up"' "$H"
check 'service name' 'بنکداری هوشمند' "$H"

say "1) صفحهٔ اصلی — RTL فارسی"
HOME=$(curl -s -m 30 "$BASE/")
check 'dir=rtl' 'dir="rtl"' "$HOME"

say "2) گارد scheduler tick — بدون رمز باید 403 شود"
T=$(curl -s -m 30 -X POST "$BASE/api/integrations/scheduler/tick")
check 'FORBIDDEN guard' 'FORBIDDEN' "$T"

say "3) ورود مدیر"
L=$(curl -s -m 30 -c $JAR_ADMIN -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' -d "{\"phone\":\"09120000000\",\"password\":\"$ADMIN_PASS\"}")
check 'admin login ok' '"ok":true' "$L"

say "4) نشست مدیر — نقش ADMIN"
ME=$(curl -s -m 30 -b $JAR_ADMIN "$BASE/api/auth/me")
check 'role ADMIN' 'ADMIN' "$ME"

say "5) داشبورد — دادهٔ ماه"
D=$(curl -s -m 30 -b $JAR_ADMIN "$BASE/api/dashboard")
check 'dashboard data' 'salesMonthRls' "$D"

say "6) کاتالوگ — seed ۹ محصول"
P=$(curl -s -m 30 -b $JAR_ADMIN "$BASE/api/products")
check 'seed products present' 'TOM-CC-800' "$P"

say "7) بخش C — انتقال انبار: GET فهرست (فقط-خواندنی)"
TR=$(curl -s -m 30 -b $JAR_ADMIN "$BASE/api/stock-transfers")
check 'stock-transfers ok' '"ok":true' "$TR"

say "8) بخش D — شریک تجاری: فهرست شرکا (مدیر)"
PT=$(curl -s -m 30 -b $JAR_ADMIN "$BASE/api/partners")
check 'partners list ok' '"ok":true' "$PT"

say "9) ورود کاربر نمایشی شریک (09120000010)"
LP=$(curl -s -m 30 -c $JAR_PARTNER -X POST "$BASE/api/auth/login" -H 'Content-Type: application/json' -d "{\"phone\":\"09120000010\",\"password\":\"$DEMO_PASS\"}")
check 'partner login ok' '"ok":true' "$LP"

say "10) نشست شریک — نقش PARTNER"
MEP=$(curl -s -m 30 -b $JAR_PARTNER "$BASE/api/auth/me")
check 'role PARTNER' 'PARTNER' "$MEP"

say "11) بخش D — گزارش خودِ شریک (reports.view.own)"
RP=$(curl -s -m 30 -b $JAR_PARTNER "$BASE/api/partners/me/reports")
check 'partner self-reports ok' '"ok":true' "$RP"

say "12) تنظیمات عمومی صفحهٔ ورود (بدون نشست)"
LS=$(curl -s -m 30 "$BASE/api/login-settings")
check 'login-settings public GET' 'gradientColors' "$LS"

rm -f $JAR_ADMIN $JAR_PARTNER
echo
echo "════ verify: $PASS موفق، $FAIL ناموفق — $BASE ════"
if [ "$FAIL" -ne 0 ]; then
  echo "$FAIL چک ناموفق — exit 1"
  exit 1
fi
echo "همهٔ چک‌های فقط-خواندنی سبز است"
exit 0
