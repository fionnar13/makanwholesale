#!/usr/bin/env bash
# vercel-env-audit.sh — ممیزی فقط-خواندنی پروژهٔ Vercel:
#   ۱) فهرست Environment Variables پروژه (نام/نوع/target)
#   ۲) تست واقعی خوانش مقدار POSTGRES_PRISMA_URL و POSTGRES_URL_NON_POOLING
#      (پاسخ سؤال: آیا با توکن فقط-خواندنی مقدار برمی‌گردد یا sensitive است)
#   ۳) فهرست deploymentهای production + مقایسهٔ SHA با commit vercel.json (d847a9a)
# هیچ مقدار محرمانه‌ای چاپ نمی‌شود؛ فقط طول/پرچم‌ها. توکن فقط از فایل gitignored خوانده می‌شود.
# پیش‌نیاز: .env.vercel-cli با خط VERCEL_TOKEN=v1:team_...:vcp_... (یا فقط vcp_...)
# استفاده: bash scripts/vercel-env-audit.sh   (اختیاری: PROJ_NAME=... برای تحمیل نام پروژه)
set -euo pipefail
cd "$(dirname "$0")/.."
trap 'unset TOKEN RAW TEAM_ID' EXIT

ENVFILE=.env.vercel-cli
API=https://api.vercel.com
fail() { echo "FAIL: $*"; exit 1; }

[[ -f "$ENVFILE" ]] || fail "$ENVFILE یافت نشد — توکن Vercel را در آن بگذارید (VERCEL_TOKEN=v1:team_...:vcp_... یا فقط vcp_...)"
RAW=$(sed -n 's/^VERCEL_TOKEN=//p' "$ENVFILE" | head -1 | tr -d '\r')
TEAM_ID=$(printf '%s' "$RAW" | sed -nE 's/^v1:(team_[^:]+):.*/\1/p')
TOKEN=$(printf '%s' "$RAW" | sed -nE 's/^v1:team_[^:]+:(vcp_.+)$/\1/')
if [[ -z "$TOKEN" ]]; then TOKEN="$RAW"; fi
[[ "$TOKEN" == vcp_* ]] || fail "توکن استخراج نشد — باید با vcp_ شروع شود (بخش انتهایی توکن v0)"

api() { curl -sS --max-time 25 -H "Authorization: Bearer $TOKEN" "$1"; }
check_err() {
  if jq -e 'has("error")' "$1" >/dev/null 2>&1; then
    echo "API_ERROR_FULL: $(jq -c '.error' "$1")"
    exit 3
  fi
}

# ۱) یافتن پروژه
api "$API/v9/projects?limit=100${TEAM_ID:+&teamId=$TEAM_ID}" > /tmp/vc-projects.json
check_err /tmp/vc-projects.json
if [[ -n "${PROJ_NAME:-}" ]]; then
  PROJ="$PROJ_NAME"
else
  PROJ=$(jq -r '.projects[]?.name // empty' /tmp/vc-projects.json | grep -i makan | head -1 || true)
fi
if [[ -z "$PROJ" ]]; then
  echo "FAIL: پروژه‌ای با نام makan پیدا نشد؛ فهرست کامل نام‌ها:"
  jq -r '.projects[]?.name' /tmp/vc-projects.json
  exit 2
fi
PROJ_ID=$(jq -r --arg n "$PROJ" '.projects[]|select(.name==$n)|.id' /tmp/vc-projects.json)
echo "PROJECT_NAME: $PROJ"
echo "PROJECT_ID:   $PROJ_ID"

# ۲) فهرست متغیرها (فقط متادیتا)
api "$API/v9/projects/$PROJ_ID/env${TEAM_ID:+?teamId=$TEAM_ID}" > /tmp/vc-envs.json
check_err /tmp/vc-envs.json
echo "== ENV LIST (key | type | targets) =="
jq -r '.envs[]? | [.key, (.type // (if .sensitive == true then "sensitive" else "encrypted" end)), ((.target // [])|join(","))] | @tsv' /tmp/vc-envs.json | sort

env_id() { jq -r --arg k "$1" '.envs[]?|select(.key==$k)|.id' /tmp/vc-envs.json | head -1; }

echo "== PRESENCE CHECK =="
for k in DATABASE_URL DIRECT_URL ADMIN_PASSWORD DEMO_USERS_PASSWORD INTEGRATION_SECRET_KEY POSTGRES_PRISMA_URL POSTGRES_URL_NON_POOLING; do
  if [[ -n "$(env_id "$k")" ]]; then echo "PRESENT: $k"; else echo "ABSENT:  $k"; fi
done

# ۳) تست خوانش مقدار (خروجی ماسک‌شده)
fetch_value() {
  local key="$1" id body v last_err=""
  id=$(env_id "$key")
  if [[ -z "$id" ]]; then echo "__MISSING__"; return 0; fi
  for base in v9 v10; do
    for q in "decrypt=true" ""; do
      body=$(api "$API/$base/projects/$PROJ_ID/env/$id?${TEAM_ID:+teamId=$TEAM_ID&}${q}" || true)
      if printf '%s' "$body" | jq -e 'has("error")|not' >/dev/null 2>&1; then
        v=$(printf '%s' "$body" | jq -r '.value // empty')
        if [[ -n "$v" ]]; then printf '%s' "$v"; return 0; fi
      else
        last_err=$(printf '%s' "$body" | jq -c '.error' 2>/dev/null || true)
      fi
    done
  done
  if [[ -n "$last_err" ]]; then echo "LAST_ERROR: $last_err" >&2; fi
  echo "__UNREADABLE__"
}

maskdesc() {
  local v="$1" pooler=no ssl=no
  if [[ "$v" == *"-pooler."* ]]; then pooler=yes; fi
  if [[ "$v" == *"sslmode=require"* ]]; then ssl=yes; fi
  printf 'len=%s pooled_host=%s sslmode_require=%s' "${#v}" "$pooler" "$ssl"
}

V_DB=$(fetch_value POSTGRES_PRISMA_URL)
V_DR=$(fetch_value POSTGRES_URL_NON_POOLING)
echo "== READBACK TEST (masked) =="
echo "POSTGRES_PRISMA_URL     : $(maskdesc "$V_DB")"
echo "POSTGRES_URL_NON_POOLING: $(maskdesc "$V_DR")"
if [[ "$V_DB" == __MISSING__ || "$V_DR" == __MISSING__ ]]; then echo "READBACK: یکی از کلیدها در پروژه نیست"; fi
if [[ "$V_DB" == __UNREADABLE__ || "$V_DR" == __UNREADABLE__ ]]; then
  echo "READBACK: مقدار برگردانده نشد — متغیر sensitive است یا توکن اجازهٔ decrypt ندارد (متن خطا در LAST_ERROR بالا)"
fi

# ۴) مقایسه با فایل مقادیر محلی (در صورت وجود)
VALFILE=download/vercel-env-vars.txt
if [[ -f "$VALFILE" ]]; then
  L_DB=$(sed -n 's/^DATABASE_URL=//p' "$VALFILE" | head -1 | tr -d '\r')
  L_DR=$(sed -n 's/^DIRECT_URL=//p' "$VALFILE" | head -1 | tr -d '\r')
  echo "== CONSISTENCY (Vercel readback vs download/vercel-env-vars.txt) =="
  if [[ "$V_DB" == __* ]]; then
    echo "DATABASE_URL: n/a (readback نشد)"
  elif [[ -z "$L_DB" || "$L_DB" == *"<"* ]]; then
    echo "DATABASE_URL: n/a (فایل محلی placeholder دارد)"
  else
    if [[ "$V_DB" == "$L_DB" ]]; then echo "DATABASE_URL identical: yes"; else echo "DATABASE_URL identical: no (len ${#V_DB} vs ${#L_DB})"; fi
  fi
  if [[ "$V_DR" == __* ]]; then
    echo "DIRECT_URL: n/a (readback نشد)"
  elif [[ -z "$L_DR" || "$L_DR" == *"<"* ]]; then
    echo "DIRECT_URL: n/a (فایل محلی placeholder دارد)"
  else
    if [[ "$V_DR" == "$L_DR" ]]; then echo "DIRECT_URL identical: yes"; else echo "DIRECT_URL identical: no (len ${#V_DR} vs ${#L_DR})"; fi
  fi
fi

# ۵) deploymentهای production + مقایسهٔ SHA
api "$API/v6/deployments?projectId=$PROJ_ID&target=production&limit=5${TEAM_ID:+&teamId=$TEAM_ID}" > /tmp/vc-deploys.json
check_err /tmp/vc-deploys.json
echo "== PRODUCTION DEPLOYMENTS (uid | state | ref | sha8 | created_UTC) =="
jq -r '.deployments[]? | [.uid, (.readyState // .state // "-"), (.meta.githubCommitRef // "-"), ((.meta.githubCommitSha // "-")[0:8]), ((.createdAt/1000)|todate)] | @tsv' /tmp/vc-deploys.json

LOCAL_SHA=$(git rev-parse 'd847a9a^{commit}' 2>/dev/null || true)
echo "LOCAL_SHA(vercel.json commit d847a9a): ${LOCAL_SHA:0:8}"
DEPLOYED_MATCH=no
if [[ -n "$LOCAL_SHA" ]]; then
  if jq -e --arg s "$LOCAL_SHA" '[.deployments[]?|select(.meta.githubCommitSha==$s)]|length>0' /tmp/vc-deploys.json >/dev/null 2>&1; then
    DEPLOYED_MATCH=yes
  fi
fi
echo "DEPLOYED_CONTAINS_vercel_json_COMMIT: $DEPLOYED_MATCH"

rm -f /tmp/vc-projects.json /tmp/vc-envs.json /tmp/vc-deploys.json
echo "DONE"
