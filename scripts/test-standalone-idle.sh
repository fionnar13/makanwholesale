#!/usr/bin/env bash
# test-standalone-idle.sh — بازتولید شرایط Render: بوت idle بدون هیچ ترافیک HTTP
# رصد فقط با kill -0 + RSS (هیچ درخواست HTTP به سرور نمی‌رود — دقیقاً مثل Render)
set -u
cd /home/z/my-project
LOG=/tmp/standalone-idle.log
PORT=3200
OUT=/home/z/my-project/download/standalone-idle-test.log
DB="postgresql://makan:makan123@127.0.0.1:5432/makan"
WATCH="${1:-540}"   # ثانیه

: > "$LOG"
t0=$(date +%s)
env NODE_ENV=production PORT=$PORT DATABASE_URL="$DB" DIRECT_URL="$DB" node .next/standalone/server.js > "$LOG" 2>&1 &
PID=$!
disown
echo "idle-test pid=$PID start=$(date -u '+%H:%M:%S') watch=${WATCH}s traffic=NONE" | tee "$OUT"

i=0
while [ $(( $(date +%s) - t0 )) -lt "$WATCH" ]; do
  sleep 15
  i=$((i+1))
  el=$(( $(date +%s) - t0 ))
  utc=$(date -u '+%H:%M:%S')
  if kill -0 $PID 2>/dev/null; then
    rss=$(ps -o rss= -p $PID 2>/dev/null | tr -d ' ')
    echo "watch $(printf '%02d' $i) | $utc | +${el}s | ALIVE | rss=$(( ${rss:-0} / 1024 ))MB" | tee -a "$OUT"
  else
    echo "!!! PROCESS DIED at +${el}s ($utc)" | tee -a "$OUT"
    wait $PID; ec=$?
    echo "exit_code=$ec  (0=خروج تمیز/تخلیهٔ event-loop، 137=SIGKILL/OOM، 1=استثنا، 143=SIGTERM)" | tee -a "$OUT"
    echo "--- last 40 log lines ---" | tee -a "$OUT"
    tail -40 "$LOG" | tee -a "$OUT"
    exit 1
  fi
done

echo "SURVIVED: ${WATCH}s بدون ترافیک — پروسه زنده" | tee -a "$OUT"
ps -o rss=,vsz=,etime= -p $PID | tee -a "$OUT"
echo "--- سرور برای تست بعدی روشن می‌ماند؟ خیر — خاموش می‌کنم ---" | tee -a "$OUT"
kill $PID 2>/dev/null
echo "stopped" | tee -a "$OUT"
