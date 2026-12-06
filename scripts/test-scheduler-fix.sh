#!/bin/bash
# آزمون اصلاح اسکجولر: بوت تمیز + شروع اسکجولر + تیک اول + بارگذاری واقعی exceljs (XLSX)
# helper محلی — هرگز commit نمی‌شود
set -u
cd /home/z/my-project
PORT=3100
LOG=/tmp/standalone-fix-test.log
JAR=/tmp/jar_fix.txt
rm -f "$JAR" "$LOG"

NODE_ENV=production PORT=$PORT HOSTNAME=127.0.0.1 \
DATABASE_URL="postgresql://makan:makan123@127.0.0.1:5432/makan" \
DIRECT_URL="postgresql://makan:makan123@127.0.0.1:5432/makan" \
ADMIN_PASSWORD='Admin#1404' DEMO_USERS_PASSWORD='Demo#1404' \
INTEGRATION_SECRET_KEY='local-fix-test-key-0123456789abcdef' \
node .next/standalone/server.js > "$LOG" 2>&1 &
SPID=$!
cleanup() { kill "$SPID" 2>/dev/null; wait "$SPID" 2>/dev/null; }
trap cleanup EXIT

sleep 5
echo "=== 1) خطوط بوت (انتظار: SCHEDULER شروع شد، بدون INSTRUMENTATION ناموفق) ==="
grep -E "\[SCHEDULER\]|\[INSTRUMENTATION\]|Ready|Error:" "$LOG" | head -6
grep -q "\[SCHEDULER\] اسکجولر" "$LOG" && echo "SCHEDULER_STARTED=YES" || echo "SCHEDULER_STARTED=NO"
grep -q "INSTRUMENTATION" "$LOG" && echo "INSTRUMENTATION_ERROR=YES" || echo "INSTRUMENTATION_ERROR=NO"

echo "=== 2) انتظار اولین تیک (15s) و بررسی حیات ==="
sleep 18
kill -0 "$SPID" 2>/dev/null && echo "PROCESS_ALIVE_AFTER_TICK=YES" || echo "PROCESS_ALIVE_AFTER_TICK=NO"
grep -E "\[SCHEDULER\]" "$LOG" | tail -3

echo "=== 3) ورود مدیر + خروجی XLSX (بارگذاری واقعی exceljs در runtime) ==="
L=$(curl -s --max-time 10 -c "$JAR" -X POST "http://127.0.0.1:$PORT/api/auth/login" \
  -H 'Content-Type: application/json' \
  -d '{"phone":"09120000000","password":"Admin#1404"}')
echo "LOGIN_OK=$(echo "$L" | grep -c '"ok":true')"
curl -s -o /tmp/export-test.xlsx -w "XLSX_HTTP=%{http_code} TYPE=%{content_type} SIZE=%{size_download}\n" \
  --max-time 60 -b "$JAR" "http://127.0.0.1:$PORT/api/integrations/export?datasets=customers&format=XLSX"
echo "XLSX_MAGIC=$(head -c 2 /tmp/export-test.xlsx | od -An -tx1 | tr -d ' ')"

echo "=== 4) سلامت پس از همه ==="
curl -s --max-time 10 "http://127.0.0.1:$PORT/api" | head -c 120; echo
echo "=== 5) دنبالهٔ لاگ ==="
tail -4 "$LOG"
echo "DONE"
