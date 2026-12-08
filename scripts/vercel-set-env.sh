#!/usr/bin/env bash
# vercel-set-env.sh — مسیر الف: با توکن دارای دسترسی نوشتن، ۵ متغیر محیطی را روی
# پروژهٔ Vercel می‌گذارد (upsert) و deployment production را trigger می‌کند.
# منبع مقادیر: download/vercel-env-vars.txt — هیچ مقداری چاپ نمی‌شود (فقط طول).
# پیش‌نیاز: .env.vercel-cli با VERCEL_TOKEN=v1:team_...:vcp_... (یا فقط vcp_...)
# استفاده: bash scripts/vercel-set-env.sh   (اختیاری: PROJ_NAME=... | NO_DEPLOY=1)
set -euo pipefail
cd "$(dirname "$0")/.."
trap 'unset TOKEN RAW TEAM_ID BODY R' EXIT

ENVFILE=.env.vercel-cli
VALFILE=download/vercel-env-vars.txt
API=https://api.vercel.com
KEYS=(DATABASE_URL DIRECT_URL ADMIN_PASSWORD DEMO_USERS_PASSWORD INTEGRATION_SECRET_KEY)
fail() { echo "FAIL: $*"; exit 1; }

[[ -f "$ENVFILE" ]] || fail "$ENVFILE یافت نشد — توکن Vercel با دسترسی نوشتن لازم است"
[[ -f "$VALFILE" ]] || fail "$VALFILE یافت نشد — اول فایل مقادیر را کامل کنید"
RAW=$(sed -n 's/^VERCEL_TOKEN=//p' "$ENVFILE" | head -1 | tr -d '\r')
TEAM_ID=$(printf '%s' "$RAW" | sed -nE 's/^v1:(team_[^:]+):.*/\1/p')
TOKEN=$(printf '%s' "$RAW" | sed -nE 's/^v1:team_[^:]+:(vcp_.+)$/\1/')
if [[ -z "$TOKEN" ]]; then TOKEN="$RAW"; fi
[[ "$TOKEN" == vcp_* ]] || fail "توکن استخراج نشد — باید با vcp_ شروع شود"

# مقادیر را بخوان و placeholder را نپذیر
declare -A V
for k in "${KEYS[@]}"; do
  V[$k]=$(sed -n "s/^$k=//p" "$VALFILE" | head -1 | tr -d '\r')
  if [[ -z "${V[$k]}" || "${V[$k]}" == *"<"* ]]; then
    fail "مقدار $k در $VALFILE کامل نیست — placeholder را با مقدار واقعی از پنل Vercel جایگزین کنید"
  fi
done

api() { curl -sS --max-time 30 -H "Authorization: Bearer $TOKEN" "${@:2}"; }

# یافتن پروژه
api GET "$API/v9/projects?limit=100${TEAM_ID:+&teamId=$TEAM_ID}" > /tmp/setvc-p.json
if jq -e 'has("error")' /tmp/setvc-p.json >/dev/null 2>&1; then
  echo "API_ERROR_FULL: $(jq -c '.error' /tmp/setvc-p.json)"; exit 3
fi
PROJ=${PROJ_NAME:-$(jq -r '.projects[]?.name // empty' /tmp/setvc-p.json | grep -i makan | head -1 || true)}
if [[ -z "$PROJ" ]]; then
  echo "نام پروژه را با PROJ_NAME=... بدهید؛ فهرست نام‌ها:"
  jq -r '.projects[]?.name' /tmp/setvc-p.json
  exit 2
fi
PROJ_ID=$(jq -r --arg n "$PROJ" '.projects[]|select(.name==$n)|.id' /tmp/setvc-p.json)
echo "PROJECT: $PROJ"

# upsert پنج متغیر
for k in "${KEYS[@]}"; do
  BODY=$(jq -n --arg k "$k" --arg v "${V[$k]}" '{key:$k, value:$v, type:"encrypted", target:["production","preview","development"]}')
  R=$(curl -sS --max-time 30 -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
      -d "$BODY" "$API/v10/projects/$PROJ_ID/env?upsert=true${TEAM_ID:+&teamId=$TEAM_ID}")
  if printf '%s' "$R" | jq -e 'has("error")' >/dev/null 2>&1; then
    echo "API_ERROR_FULL ($k): $(printf '%s' "$R" | jq -c '.error')"
    exit 3
  fi
  echo "[ok] $k upsert شد (len=${#V[$k]}, target=production+preview+development)"
done

if [[ "${NO_DEPLOY:-0}" == "1" ]]; then
  echo "NO_DEPLOY=1 — redeploy انجام نشد؛ از داشبورد Redeploy بزنید"
  rm -f /tmp/setvc-p.json
  echo "DONE"
  exit 0
fi

# redeploy production (از آخرین commit شاخهٔ production گیت)
echo "== REDEPLOY (production) =="
R=$(curl -sS --max-time 40 -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
    -d "{\"name\":\"$PROJ_ID\",\"target\":\"production\"}" "$API/v13/deployments${TEAM_ID:+?teamId=$TEAM_ID}")
if printf '%s' "$R" | jq -e 'has("error")' >/dev/null 2>&1; then
  echo "REDEPLOY_API_ERROR_FULL: $(printf '%s' "$R" | jq -c '.error')"
  echo "راه جایگزین: داشبورد → Deployments → Redeploy"
  exit 4
fi
DEP_URL=$(printf '%s' "$R" | jq -r '.url // empty')
DEP_ID=$(printf '%s' "$R" | jq -r '.id // empty')
echo "[ok] deployment صف شد: id=${DEP_ID:0:16} url=$DEP_URL"
echo "پس از READY، build این زنجیره را اجرا می‌کند: prisma generate && db push && seed && next build"

rm -f /tmp/setvc-p.json
echo "DONE"
