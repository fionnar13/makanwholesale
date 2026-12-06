#!/usr/bin/env bash
# monitor-render.sh — پایش زنده‌بودی سرویس Render؛ poll با فاصلهٔ دلخواه
# Usage: bash scripts/monitor-render.sh [BASE_URL] [DURATION_SEC] [INTERVAL_SEC]
# برای سناریوی Manual Restart: interval=10s، duration=720s
# همه‌چیز در یک فراخوان اتمیک اجرا می‌شود (sandbox پروسهٔ پس‌زمینه می‌کشد).
set -u
BASE="${1:-https://makan-wholesale.onrender.com}"
DURATION="${2:-300}"
INTERVAL="${3:-30}"
OUT="/home/z/my-project/download/monitor-render-$(date -u '+%Y%m%d-%H%M%S').log"

ok=0; up_other=0; dead=0; tmo=0
first="-"; death="-"; prev="ALIVE"
first_alive_el=""; first_alive_utc=""; uptime=""

log(){ printf '%s\n' "$*" | tee -a "$OUT"; }

log "=== RENDER MONITOR ==="
log "time_start_utc=$(date -u '+%Y-%m-%d %H:%M:%S')"
log "target=$BASE duration=${DURATION}s interval=${INTERVAL}s"
log "fmt: poll | utc | elapsed | /api | /api/auth/me | verdict | body-snippets"

start=$(date +%s); i=0
while :; do
  now=$(date +%s); el=$((now-start))
  [ "$el" -ge "$DURATION" ] && break
  i=$((i+1))
  utc=$(date -u '+%H:%M:%S')
  mt=20; [ "$i" -le 3 ] && mt=40   # pollهای اول اگر سرد بود فرصت بیشتر (بیدارسازی ۳۰-۶۰s)
  t0=$(date +%s%3N)
  c1=$(curl -s -o /tmp/mon_api.json -w '%{http_code}' --max-time "$mt" "$BASE/api" 2>/dev/null)
  m1=$(date +%s%3N); l1=$((m1-t0))
  c2=$(curl -s -o /tmp/mon_health.json -w '%{http_code}' --max-time "$mt" "$BASE/api/auth/me" 2>/dev/null)
  m2=$(date +%s%3N); l2=$((m2-m1))

  if [ "$c1" = "200" ] && { [ "$c2" = "401" ] || [ "$c2" = "200" ]; }; then
    verdict="ALIVE"; ok=$((ok+1))
  elif [ "$c1" = "502" ] || [ "$c2" = "502" ]; then
    verdict="DEAD(502)"; dead=$((dead+1))
  elif [ "$c1" = "000" ] || [ "$c2" = "000" ]; then
    verdict="TIMEOUT"; tmo=$((tmo+1))
  else
    verdict="UP(${c1}/${c2})"; up_other=$((up_other+1))
  fi

  # ثبت اولین لحظهٔ زنده‌بودن (نشانگر بوت)
  if [ -z "$first_alive_el" ] && { [ "$verdict" = "ALIVE" ] || [ "${verdict#UP(}" != "$verdict" ]; }; then
    first_alive_el="$el"; first_alive_utc="$utc"
    log "*** FIRST ALIVE at +${el}s ($utc UTC) — بوت تشخیص داده شد"
  fi

  # ثبت زمان دقیق مرگ: اولین گذار از زنده به غیرزنده
  if { [ "$prev" = "ALIVE" ] || [ "${prev#UP(}" != "$prev" ]; } && { [ "$verdict" = "DEAD(502)" ] || [ "$verdict" = "TIMEOUT" ]; }; then
    if [ "$death" = "-" ]; then
      death="$utc UTC (poll #$i, elapsed +${el}s from monitor start)"
      uptime=$(( el - ${first_alive_el:-0} ))
      log "!!! DEATH DETECTED: $death — observed_uptime=${uptime}s از اولین پاسخ زنده"
      log "!!! نگاشت تیک‌ها (تقریبی از اولین پاسخ زنده): +15s +75s +135s +195s +255s +315s ..."
      curl -s -D - -o /dev/null --max-time 20 "$BASE/api" 2>/dev/null | head -15 | tee -a "$OUT"
    fi
  fi
  [ "$first" = "-" ] && first="$verdict"

  b1=$(head -c 100 /tmp/mon_api.json 2>/dev/null | tr -d '\n')
  b2=$(head -c 100 /tmp/mon_health.json 2>/dev/null | tr -d '\n')
  log "poll $(printf '%02d' $i) | $utc | +${el}s | api=$c1 (${l1}ms) | me=$c2 (${l2}ms) | $verdict | $b1 | $b2"
  prev="$verdict"
  rm -f /tmp/mon_api.json /tmp/mon_health.json
  spent=$(( $(date +%s) - now )); rem=$((INTERVAL - spent))
  [ "$rem" -gt 0 ] && sleep "$rem"
done

log "=== SUMMARY ==="
log "polls=$i ALIVE=$ok UP_other=$up_other DEAD502=$dead TIMEOUT=$tmo"
log "first_verdict=$first"
log "first_alive=+${first_alive_el:-هیچ}s (${first_alive_utc:-هیچ} UTC)"
log "death_time=$death"
log "observed_uptime=${uptime:--$}"
log "time_end_utc=$(date -u '+%Y-%m-%d %H:%M:%S')"
log "log_file=$OUT"
