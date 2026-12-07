#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# neon-setup.sh — اتصال اپ بنکداری به Neon (نسخهٔ ۲ — مطابق واقعیت اثبات‌شده)
#
# واقعیت محیط اکانت کارفرما (اثبات‌شده در 2026-12-07 با اجرای واقعی):
#   • تنها سازمان نئونِ اکانت، «Vercel: fionnar's projects» است
#     (org-shiny-river-66808050) و این سازمان Vercel-managed است.
#   • ساخت پروژه با API نئون در این سازمان ممنوع است:
#       ERROR: action restricted; reason:"organization is managed by Vercel"
#   • خواندن پروژه‌ها و رشته‌های اتصال از API نئون مجاز است (تأیید شده).
#   • ساخت resource نئون فقط از مسیر رسمی آن نوع سازمان ممکن است:
#       Vercel Dashboard → Storage → Create Database → Neon → Region Frankfurt
#     که خودش پروژهٔ نئون را در همین سازمان می‌سازد.
#   • کلید اکانت فقط-سازمانی است: POST پروژه بدون org_id خطا می‌دهد
#       «org_id is required» و POST /v2/orgs هم «this route does not exist».
#
# نقش این اسکریپت: پس از آن‌که کارفرما Store را در Vercel ساخت، این اسکریپت:
#   ۱) پروژهٔ نئون را در سازمان می‌یابد (REST — بدون prompt تعاملی)
#   ۲) دو رشتهٔ اتصال pooled (برای اپ) و direct (برای Prisma) را می‌گیرد
#   ۳) با ادعاهای سخت‌گیرانه (-pooler فقط در pooled، sslmode=require) می‌نویسد:
#      .env.local (Next.js) و .env (Prisma CLI) — خط sqlite قبلی کامنت می‌شود
#   ۴) اسکیمای Prisma را روی دیتابیس نو اعمال می‌کند (بدون فایل migration)
#   ۵) download/vercel-env-vars.txt را با دو مقدار دیتابیس کامل می‌کند
#
# اجرا:  bash scripts/neon-setup.sh [نام-پروژهٔ-نئون]
#        (پیش‌فرض: makanwholesale-db)
# هیچ رمزی در stdout چاپ نمی‌شود. .env* و download/ هر دو gitignored هستند.
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail
cd "$(dirname "$0")/.."

ORG="org-shiny-river-66808050"     # «Vercel: fionnar's projects» — Vercel-managed
TARGET="${1:-makanwholesale-db}"
KEYFILE=".env.neon-cli"

[[ -n "${NEON_API_KEY:-}" ]] || NEON_API_KEY="$(sed -n 's/^NEON_API_KEY=//p' "$KEYFILE" | head -1 | tr -d '\r')"
[[ -n "$NEON_API_KEY" ]] || { echo "[خطا] کلید نیست — .env.neon-cli را بسازید"; exit 1; }
umask 077
mkdir -p download

mask() { sed -E 's#//([^:@/]+):[^@]+@#//\1:***@#;' <<<"$1"; }
die()  { echo "[خطا] $*" >&2; exit 1; }
API="https://console.neon.tech/api/v2"

echo "── گام ۱/۶: یافتن پروژهٔ $TARGET در سازمان (REST، بدون prompt)"
curl -sS "$API/projects?org_id=$ORG&limit=100" -H "Authorization: Bearer $NEON_API_KEY" > /tmp/neon-org-projs.json
PID="$(jq -r --arg n "$TARGET" '(.projects // []) | map(select(.name == $n))[0].id // empty' /tmp/neon-org-projs.json)"
if [[ -z "$PID" ]]; then
  echo "[توجه] پروژهٔ «$TARGET» هنوز ساخته نشده. پروژه‌های موجود سازمان:"
  jq -r '(.projects // [])[] | "  - \(.name) (\(.id))"' /tmp/neon-org-projs.json
  cat >&2 <<'MSG'
  ساخت دیتابیس از داشبورد Vercel (مسیر رسمی سازمان Vercel-managed):
    Vercel Dashboard → تب Storage → Create Database → Neon
    Name: makanwholesale-db   Region: Frankfurt (fra1)
    (اگر گزینهٔ اتصال به پروژه نشان داد، پروژهٔ makanwholesale را انتخاب کنید)
MSG
  exit 2
fi
echo "[ok] پروژه: $PID"

echo "── گام ۲/۶: شاخهٔ پیش‌فرض"
curl -sS "$API/projects/$PID/branches" -H "Authorization: Bearer $NEON_API_KEY" > /tmp/neon-branches.json
BID="$(jq -r '.branches | map(select(.default == true))[0].id // .branches[0].id' /tmp/neon-branches.json)"
[[ -n "$BID" && "$BID" != "null" ]] || die "شاخه‌ای یافت نشد"
DBNAME="$(jq -r '(.branches | map(select(.default == true))[0] // .branches[0]) | .database_name // "neondb"' /tmp/neon-branches.json)"
ROLE="$(jq -r '(.branches | map(select(.default == true))[0] // .branches[0]) | .owner_name // "neondb_owner"' /tmp/neon-branches.json)"
echo "[ok] شاخه: $BID | دیتابیس: $DBNAME | نقش: $ROLE"

echo "── گام ۳/۶: دو رشتهٔ اتصال (pooled برای اپ / direct برای Prisma)"
get_uri() {  # $1 = pooled(true/false)
  curl -sS "$API/projects/$PID/branches/$BID/connection_uri?database_name=$DBNAME&role_name=$ROLE&pooled=$1" \
       -H "Authorization: Bearer $NEON_API_KEY" \
    | jq -r '.connection_uri // .uri // empty'
}
POOLED="$(get_uri true)"
DIRECT="$(get_uri false)"
[[ -n "$POOLED" ]] || die "رشتهٔ pooled خالی آمد"
[[ -n "$DIRECT" ]] || die "رشتهٔ direct خالی آمد"
[[ "$POOLED" == *"-pooler"* ]] || die "رشتهٔ pooled فاقد -pooler است"
[[ "$DIRECT" != *"-pooler"* ]] || die "رشتهٔ direct به‌اشتباه pooler دارد"
ensure_ssl() {
  local u="$1"
  if [[ "$u" != *sslmode=require* ]]; then
    if [[ "$u" == *"?"* ]]; then u="${u}&sslmode=require"; else u="${u}?sslmode=require"; fi
  fi
  printf '%s' "$u"
}
POOLED="$(ensure_ssl "$POOLED")"
DIRECT="$(ensure_ssl "$DIRECT")"
echo "[ok] DATABASE_URL (pooled): $(mask "$POOLED" | cut -c1-52)…"
echo "[ok] DIRECT_URL   (direct): $(mask "$DIRECT" | cut -c1-52)…"

echo "── گام ۴/۶: نوشتن .env.local و .env (رمز فقط در فایل)"
cat > .env.local <<EOF
# تولیدشده توسط scripts/neon-setup.sh — $(date -u '+%Y-%m-%dT%H:%M:%SZ')
# Neon Free — «Vercel: fionnar's projects» ($ORG) | پروژه: $TARGET ($PID)
DATABASE_URL="$POOLED"
DIRECT_URL="$DIRECT"
EOF
{
  echo "# ── پیش از Neon (برای بازگشت به sqlite محلی، این خطوط را فعال کنید) ──"
  sed 's/^/#  /' .env 2>/dev/null || echo "#  (فایل .env قبلی خالی بود)"
  echo "DATABASE_URL=\"$POOLED\""
  echo "DIRECT_URL=\"$DIRECT\""
} > .env.new && mv .env.new .env
chmod 600 .env.local .env
echo "[ok] .env.local (Next.js) و .env (Prisma CLI) نوشته شد"

echo "── گام ۵/۶: تکمیل فایل متغیرهای Vercel"
VEF="download/vercel-env-vars.txt"
if [[ -f "$VEF" ]] && rg -q '^DATABASE_URL=' "$VEF"; then
  sed -i "s#^DATABASE_URL=.*#DATABASE_URL=$POOLED#; s#^DIRECT_URL=.*#DIRECT_URL=$DIRECT#" "$VEF"
else
  { grep -v '^DATABASE_URL=\|^DIRECT_URL=' "$VEF" 2>/dev/null || true
    echo "DATABASE_URL=$POOLED"
    echo "DIRECT_URL=$DIRECT"
  } > "$VEF.new" && mv "$VEF.new" "$VEF"
fi
chmod 600 "$VEF"
echo "[ok] $VEF کامل شد"

echo "── گام ۶/۶: اعمال اسکیمای Prisma روی دیتابیس نو (بدون فایل migration)"
if [[ "${SKIP_DB_PUSH:-0}" == "1" ]]; then
  echo "… رد شد (SKIP_DB_PUSH=1)"
else
  npx prisma db push --skip-generate 2>&1 | rg -v '^environment|loaded from' | tail -8
fi

echo
echo "═══ پایان — پنل نئون: https://console.neon.tech/app/projects/$PID"
echo "═══ در Vercel: متغیرهای download/vercel-env-vars.txt را درج کنید (Deploy پس از آن)"
