#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════
# neon-setup.sh — اتصال اپ بنکداری به Neon (اتمیک، بدون چاپ رمز در خروجی)
#
# کارها:
#   ۱) صحت‌سنجی کلید API و عضویت در سازمان کارفرما
#   ۲) ساخت پروژهٔ makanwholesale در سازمان org-solitary-dew-32335712
#      در ناحیهٔ aws-eu-central-1 (فرانکفورت — طبق سند مصوب docs/vercel-neon.md)
#      اگر پروژهٔ هم‌نام از قبل باشد، همان استفاده می‌شود (idempotent)
#   ۳) استخراج دو رشتهٔ اتصال: pooled (DATABASE_URL) و direct (DIRECT_URL)
#      با sslmode=require + ادعاهای سخت‌گیرانه (pooler در pooled، نبودش در direct)
#   ۴) نوشتن .env.local (برای Next.js) و .env (برای Prisma CLI)
#      — خط قبلی sqlite به‌عنوان کامنت پشتیبان حفظ می‌شود
#   ۵) (اختیاری) اعمال اسکیمای Prisma روی دیتابیس نو با prisma db push
#      — بدون ساخت فایل migration جدید (قاعدهٔ دائمی)
#   ۶) خروجی آمادهٔ Vercel در download/neon-connection-strings.txt
#
# کلید API را از این صفحه بسازید (با همان اکانتی که سازمان را ساخته‌اید):
#   https://console.neon.tech/app/settings/api-keys
#
# اجرا:
#   NEON_API_KEY='napi_....' bash scripts/neon-setup.sh
#   یا کلید را داخل فایل .env.neon-cli (خط: NEON_API_KEY=napi_...) بگذارید و:
#   bash scripts/neon-setup.sh
#
# نکتهٔ امنیتی: .env* و download/ هر دو gitignored هستند (تأیید شده با
# git check-ignore) — هیچ رمزی وارد commit یا bundle نمی‌شود.
# ═══════════════════════════════════════════════════════════════════════════
set -euo pipefail
cd "$(dirname "$0")/.."

ORG="org-solitary-dew-32335712"
REGION="aws-eu-central-1"
PNAME="makanwholesale"
KEYFILE=".env.neon-cli"
CFGDIR=".neon-config"

# ── ۰) کلید ────────────────────────────────────────────────────────────────
if [[ -z "${NEON_API_KEY:-}" && -f "$KEYFILE" ]]; then
  NEON_API_KEY="$(sed -n 's/^NEON_API_KEY=//p' "$KEYFILE" | head -1 | tr -d '\r')"
fi
if [[ -z "${NEON_API_KEY:-}" ]]; then
  echo "[خطا] کلید API نیست."
  echo "   آن را از https://console.neon.tech/app/settings/api-keys بسازید و:"
  echo "   NEON_API_KEY='napi_....' bash scripts/neon-setup.sh"
  exit 1
fi
export NEON_API_KEY
umask 077
mkdir -p "$CFGDIR" download

mask() { sed -E 's#//([^:@/]+):[^@]+@#//\1:***@#;' <<<"$1"; }
die()  { echo "[خطا] $*" >&2; exit 1; }

N=(neon --config-dir "$CFGDIR" --no-color)

echo "── گام ۱/۶: صحت‌سنجی کلید و عضویت سازمان"
"$N" orgs list -o json > /tmp/neon-orgs.json 2>/tmp/neon-orgs.err \
  || { cat /tmp/neon-orgs.err; die "orgs list شکست خورد (کلید نامعتبر یا شبکه)"; }
jq -e --arg org "$ORG" '[.. | objects | select((.id? // "") == $org)] | length > 0' \
  /tmp/neon-orgs.json >/dev/null \
  || die "سازمان $ORG در خروجی orgs list دیده نشد — کلید به اکانت دیگری تعلق دارد؟"
echo "[ok] کلید معتبر و سازمان در دسترس است"

echo "── گام ۲/۶: ساخت پروژهٔ $PNAME (ناحیهٔ $REGION)"
if "$N" projects create -o json --org-id "$ORG" --region-id "$REGION" --name "$PNAME" \
     > /tmp/neon-create.json 2>/tmp/neon-create.err; then
  echo "[ok] پروژهٔ نو ساخته شد"
else
  echo "… ساخت ناموفق/موجود — جست‌وجوی پروژهٔ هم‌نام:"
  sed -E 's/:([^@]*)@/:***@/g' /tmp/neon-create.err | head -5
  "$N" projects list -o json > /tmp/neon-list.json 2>/dev/null || true
fi
PID="$(jq -r '.project.id // .id // empty' /tmp/neon-create.json 2>/dev/null || true)"
if [[ -z "$PID" ]]; then
  PID="$(jq -r --arg n "$PNAME" '[.. | objects | select((.name? // "") == $n)][0].id // empty' /tmp/neon-list.json 2>/dev/null || true)"
fi
[[ -n "$PID" ]] || die "پروژه ساخته/یافت نشد — خروجی: $(sed -E 's/:([^@]*)@/:***@/g' /tmp/neon-create.err | head -3)"
echo "[ok] پروژه: $PID"

echo "── گام ۳/۶: استخراج رشته‌های اتصال (pooled برای اپ، direct برای Prisma)"
pull_cs() { "$N" connection-string --project-id "$PID" "$@" 2>/dev/null \
            | grep -oE 'postgres(ql)?://[^[:space:]]+' | tail -1; }
POOLED="$(pull_cs --pooled --ssl require)"
DIRECT="$(pull_cs          --ssl require)"
[[ -n "$POOLED" ]] || die "رشتهٔ pooled خالی آمد"
[[ -n "$DIRECT" ]] || die "رشتهٔ direct خالی آمد"
[[ "$POOLED" == *"-pooler"* ]] || die "رشتهٔ pooled فاقد -pooler است: $(mask "$POOLED" | cut -c1-40)..."
[[ "$DIRECT" != *"-pooler"* ]] || die "رشتهٔ direct به‌اشتباه pooler دارد: $(mask "$DIRECT" | cut -c1-40)..."
ensure_ssl() {  # sslmode=require را (در صورت نبود) با ? یا & درست اضافه می‌کند
  local u="$1"
  if [[ "$u" != *sslmode=require* ]]; then
    if [[ "$u" == *"?"* ]]; then u="${u}&sslmode=require"; else u="${u}?sslmode=require"; fi
  fi
  printf '%s' "$u"
}
POOLED="$(ensure_ssl "$POOLED")"
DIRECT="$(ensure_ssl "$DIRECT")"
echo "[ok] DATABASE_URL (pooled):  $(mask "$POOLED" | cut -c1-52)…"
echo "[ok] DIRECT_URL   (direct):  $(mask "$DIRECT" | cut -c1-52)…"

echo "── گام ۴/۶: نوشتن .env.local و .env (رمزها فقط در فایل، نه در خروجی)"
cat > .env.local <<EOF
# تولیدشده توسط scripts/neon-setup.sh — $(date -u '+%Y-%m-%dT%H:%M:%SZ')
# Neon Free — سازمان: $ORG | پروژه: $PNAME ($PID) | ناحیه: $REGION
DATABASE_URL="$POOLED"
DIRECT_URL="$DIRECT"
EOF
{
  echo "# ── پیش از Neon (برای بازگشت به sqlite محلی، این دو خط را فعال کنید) ──"
  sed 's/^/#  /' .env 2>/dev/null || echo "#  (فایل .env قبلی خالی بود)"
  echo "DATABASE_URL=\"$POOLED\""
  echo "DIRECT_URL=\"$DIRECT\""
} > .env.new && mv .env.new .env
chmod 600 .env.local .env
# نگه‌داری کلید برای اجراهای بعدی (gitignored — قاعدهٔ .env*)
grep -q '^NEON_API_KEY=' "$KEYFILE" 2>/dev/null \
  || { echo "NEON_API_KEY=$NEON_API_KEY" > "$KEYFILE"; chmod 600 "$KEYFILE"; }
echo "[ok] .env.local (Next.js) و .env (Prisma CLI) نوشته شد — خط sqlite قبلی به‌عنوان کامنت ماند"

echo "── گام ۵/۶: اعمال اسکیمای Prisma روی دیتابیس نو (بدون فایل migration)"
if [[ "${SKIP_DB_PUSH:-0}" == "1" ]]; then
  echo "… رد شد (SKIP_DB_PUSH=1)"
else
  npx prisma db push --skip-generate 2>&1 | rg -v '^environment|loaded from' | tail -12
fi

echo "── گام ۶/۶: خروجی Vercel"
{
  echo "# رشته‌های اتصال Neon — برای Environment Variables در Vercel"
  echo "# پروژه: $PNAME ($PID) | سازمان: $ORG | ناحیه: $REGION"
  echo "# [توجه] پس از درج در Vercel، این فایل را حذف کنید."
  echo "#    در Vercel هر دو متغیر را برای همهٔ محیط‌ها (Production/Preview/Development) بگذارید."
  echo "DATABASE_URL=$POOLED"
  echo "DIRECT_URL=$DIRECT"
} > download/neon-connection-strings.txt
chmod 600 download/neon-connection-strings.txt
echo "[ok] download/neon-connection-strings.txt"
echo
echo "═══ پایان — پنل پروژه: https://console.neon.tech/app/projects/$PID"
echo "═══ گام بعدی: درج DATABASE_URL و DIRECT_URL در Vercel (docs/vercel-neon.md §۳) سپس Deploy"
echo "═══ پس از پایان راه‌اندازی، کلید API را از همان صفحهٔ تنظیمات Neon لغو کنید."
