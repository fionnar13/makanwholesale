#!/bin/bash
# راستی‌آزمایی استقرار واقعی (Render یا هر URL) — helper محلی، هرگز commit نمی‌شود
# مصرف: bash scripts/verify-deploy.sh https://<app>.onrender.com
#   env اختیاری: ADMIN_PASSWORD (رمز واقعی مدیر که هنگام Apply تنظیم شده)
set -u
BASE_URL="${1:-}"
if [ -z "$BASE_URL" ]; then
  echo "مصرف: bash scripts/verify-deploy.sh https://<app>.onrender.com"
  exit 2
fi
BASE_URL="${BASE_URL%/}"
cd /home/z/my-project
JAR=/tmp/jar_deploy.txt
rm -f "$JAR"

echo "═══ راستی‌آزمایی استقرار: $BASE_URL ═══"
echo "زمان شروع: $(date '+%Y-%m-%d %H:%M:%S %z')"

# ۱) سلامت — max-time بالا چون پلن رایگان ممکن است خواب باشد (۳۰-۶۰ ثانیه بیدارشدن)
H=$(curl -s --max-time 90 "$BASE_URL/api")
echo "1) HEALTH → ${H:0:200}"
if [[ "$H" == *'"db":"up"'* ]]; then
  echo "   ✓ سلامت سبز"
else
  echo "   ✗ سلامت ناموفق"
  exit 1
fi

# ۲) ورود مدیر — رمز از env (مقدار واقعی Apply) یا پیش‌فرض دمو
ADMIN_PASS="${ADMIN_PASSWORD:-Admin#1404}"
L=$(curl -s --max-time 60 -c "$JAR" -X POST "$BASE_URL/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d "{\"phone\":\"09120000000\",\"password\":\"$ADMIN_PASS\"}")
echo "2) LOGIN → $(echo "$L" | head -c 200)"
if [[ "$L" == *'"ok":true'* ]]; then
  echo "   ✓ ورود مدیر سبز"
else
  echo "   ✗ ورود مدیر ناموفق — اگر رمز Apply با پیش‌فرض فرق دارد، ADMIN_PASSWORD واقعی را env کنید"
  exit 1
fi

# ۳) API نشست‌دار (داشبورد)
D=$(curl -s --max-time 60 -b "$JAR" "$BASE_URL/api/dashboard")
DC=$(echo "$D" | grep -c salesMonthRls)
echo "3) DASHBOARD salesMonthRls → $DC"
[ "$DC" -ge 1 ] && echo "   ✓ نشست و داشبورد سبز" || { echo "   ✗ داشبورد ناموفق"; exit 1; }

# ۴) smoke کامل ۶۶تایی — نسخهٔ ریپو با SMOKE_BASE (main=66067bd)
echo "4) SMOKE 66 → SMOKE_BASE=$BASE_URL"
SMOKE_BASE="$BASE_URL" bash scripts/smoke.sh > /tmp/smoke-deploy.log 2>&1
SMOKE_RC=$?
echo "--- خلاصهٔ smoke ---"
grep -E "نتیجه:|FAIL:" /tmp/smoke-deploy.log | tail -15
echo "═══ exit smoke = $SMOKE_RC ═══"
echo "زمان پایان: $(date '+%Y-%m-%d %H:%M:%S %z')"
exit "$SMOKE_RC"
