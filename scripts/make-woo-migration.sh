#!/usr/bin/env bash
# ساخت Migration افزودنی با embedded-postgres — prisma migrate dev روی دیتابیس تازه
set -u
PROJ=/home/z/my-project
PG_BIN="$PROJ/node_modules/@embedded-postgres/linux-x64/native/bin"
export LD_LIBRARY_PATH="$PG_BIN/../lib:${LD_LIBRARY_PATH:-}"
DATA=/tmp/pgdata-mig
PORT=5434

cleanup() { "$PG_BIN/pg_ctl" -D "$DATA" stop -m fast >/dev/null 2>&1; }
trap cleanup EXIT

rm -rf "$DATA" /tmp/pgsock-mig
mkdir -p /tmp/pgsock-mig
echo "== initdb =="
"$PG_BIN/initdb" -D "$DATA" -U postgres --auth=trust >/tmp/initdb-mig.log 2>&1 || { tail -20 /tmp/initdb-mig.log; exit 1; }
"$PG_BIN/pg_ctl" -D "$DATA" -o "-p $PORT -k /tmp/pgsock-mig -c listen_addresses=127.0.0.1" -l /tmp/pg-mig.log start || { tail -20 /tmp/pg-mig.log; exit 1; }
"$PG_BIN/psql" -h 127.0.0.1 -p "$PORT" -U postgres -c "CREATE DATABASE makan_mig;" >/dev/null 2>&1

export DATABASE_URL="postgresql://postgres@127.0.0.1:$PORT/makan_mig"
export DIRECT_URL="$DATABASE_URL"

cd "$PROJ"
echo "== prisma migrate dev =="
npx prisma migrate dev --name add_woocommerce_config --skip-seed --skip-generate 2>&1 | tail -15
echo "== regenerate client =="
npx prisma generate 2>&1 | tail -3
