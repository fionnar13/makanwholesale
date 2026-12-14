#!/usr/bin/env bash
# اجرای تست‌های یکپارچه در sandbox — با باینری‌های embedded-postgres (بدون نیاز به پکیج wrapper)
# استفاده: bash scripts/run-tests-local.sh [unit|integration|all]
set -u
PROJ=/home/z/my-project
PG_BIN="$PROJ/node_modules/@embedded-postgres/linux-x64/native/bin"
export LD_LIBRARY_PATH="$PG_BIN/../lib:${LD_LIBRARY_PATH:-}"
DATA=/tmp/pgdata-test
PORT=5433
MODE="${1:-integration}"

cleanup() {
  "$PG_BIN/pg_ctl" -D "$DATA" stop -m fast >/dev/null 2>&1
}
trap cleanup EXIT

rm -rf "$DATA" /tmp/pgsock-test
mkdir -p /tmp/pgsock-test
echo "== initdb =="
"$PG_BIN/initdb" -D "$DATA" -U postgres --auth=trust >/tmp/initdb.log 2>&1 || { tail -20 /tmp/initdb.log; exit 1; }

echo "== start postgres (port $PORT) =="
"$PG_BIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp/pgsock-test -c listen_addresses=127.0.0.1" -l /tmp/pg.log start || { tail -20 /tmp/pg.log; exit 1; }

# ساخت دیتابیس تست
"$PG_BIN/psql" -h 127.0.0.1 -p "$PORT" -U postgres -c "CREATE DATABASE makan_test;" >/dev/null 2>&1 || "$PG_BIN/psql" -h 127.0.0.1 -p "$PORT" -U postgres -d postgres -c "CREATE DATABASE makan_test;"

export DATABASE_URL="postgresql://postgres@127.0.0.1:$PORT/makan_test"
export DIRECT_URL="$DATABASE_URL"

echo "== prisma db push =="
cd "$PROJ"
npx prisma db push --skip-generate >/tmp/dbpush.log 2>&1 || { tail -20 /tmp/dbpush.log; exit 1; }
echo "== db push ok =="

if [ "$MODE" = "unit" ]; then
  npm run test:unit
elif [ "$MODE" = "integration" ]; then
  npm run test:integration
else
  npm run test:unit && npm run test:integration
fi
