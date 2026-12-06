#!/usr/bin/env bash
# test-standalone-crash.sh — بازتولید محلی شرایط Render: بوت استقلالی + پایش ۱۸۰ ثانیه‌ای
# تیک‌های scheduler: بوت+۱۵s، سپس هر ۶۰s (+۷۵s، +۱۳۵s، +۱۹۵s...)
set -u
cd /home/z/my-project
LOG=/tmp/standalone-server.log
PORT=3100
OUT=/home/z/my-project/download/standalone-crash-test.log
DB="postgresql://makan:makan123@127.0.0.1:5432/makan"

: > "$LOG"
t0=$(date +%s)
env NODE_ENV=production PORT=$PORT DATABASE_URL="$DB" DIRECT_URL="$DB" node .next/standalone/server.js > "$LOG" 2>&1 &
PID=$!
echo "server pid=$PID start=$(date -u '+%H:%M:%S')" | tee "$OUT"

# انتظار برای بوت: حداکثر ۴۰ ثانیه تا اولین پاسخ
boot_ok=no
while [ $(( $(date +%s) - t0 )) -lt 40 ]; do
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$PORT/api" 2>/dev/null)
  if [ "$code" = "200" ]; then boot_ok=yes; break; fi
  if ! kill -0 $PID 2>/dev/null; then echo "PROCESS-DIED-DURING-BOOT" | tee -a "$OUT"; break; fi
  sleep 2
done
boot_at=$(( $(date +%s) - t0 ))
echo "boot_ok=$boot_ok first_200_at=+${boot_at}s" | tee -a "$OUT"

# پایش ۱۸۰ ثانیه: هر ۱۰ ثانیه — وضعیت HTTP + زنده‌بودن پروسه + RSS
i=0
while [ $(( $(date +%s) - t0 )) -lt 200 ]; do
  sleep 10
  i=$((i+1))
  el=$(( $(date +%s) - t0 ))
  tickmark=""
  for t in 15 75 135 195; do
    d=$(( el - t )); [ "$d" -ge 0 ] && [ "$d" -lt 10 ] && tickmark=" <-- TICK@+${t}s window"
  done
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "http://127.0.0.1:$PORT/api" 2>/dev/null)
  if kill -0 $PID 2>/dev/null; then
    rss=$(ps -o rss= -p $PID 2>/dev/null | tr -d ' ')
    alive="ALIVE"; rssmb=$(( ${rss:-0} / 1024 ))
  else
    alive="DEAD"; rssmb="-"
  fi
  echo "probe $(printf '%02d' $i) | +${el}s | api=$code | proc=$alive | rss=${rssmb}MB$tickmark" | tee -a "$OUT"
  if [ "$alive" = "DEAD" ]; then
    echo "!!! PROCESS DIED at +${el}s — exit code:" | tee -a "$OUT"
    wait $PID; echo "exit_code=$?" | tee -a "$OUT"
    echo "--- last 50 log lines ---" | tee -a "$OUT"
    tail -50 "$LOG" | tee -a "$OUT"
    exit 1
  fi
done

echo "SURVIVED: پروسه بعد از ۴+ تیک (+۱۵/+۷۵/+۱۳۵) زنده ماند" | tee -a "$OUT"
echo "--- scheduler/log lines mentioning SCHEDULER|tick|error|exceljs ---" | tee -a "$OUT"
rg -i 'scheduler|tick|error|exceljs|unhandled' "$LOG" | head -20 | tee -a "$OUT" || echo "(no matches)"
echo "--- RSS final ---" | tee -a "$OUT"
ps -o rss=,vsz=,etime= -p $PID | tee -a "$OUT"
kill $PID 2>/dev/null
echo "server stopped" | tee -a "$OUT"
