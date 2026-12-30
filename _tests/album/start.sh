#!/bin/bash
# Servidor temporal. No acepta una URL ni credenciales de un proyecto externo.
set -euo pipefail
cd "$(dirname "$0")"
BIN=$PWD/node_modules/@embedded-postgres/linux-x64/native/bin
DIR=$(mktemp -d)
trap 'rm -rf "$DIR"' EXIT
export PGPORT=$(node -e 'const s=require("node:net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
export PGHOST=127.0.0.1 PGUSER=$(id -un) PGDATABASE=postgres
unset PGHOSTADDR PGOPTIONS PGSSLMODE PGSERVICE DATABASE_URL
export PGPASSWORD=$(node -p 'crypto.randomUUID()')
printf '%s\n' "$PGPASSWORD" > "$DIR/secret"
"$BIN/initdb" -A scram-sha-256 --pwfile="$DIR/secret" --encoding=UTF8 --no-locale -D "$DIR/db" >/dev/null
"$BIN/pg_ctl" -o "-h 127.0.0.1 -p $PGPORT -k '' -F" -D "$DIR/db" -l "$DIR/postgres.log" start >/dev/null || { tail "$DIR/postgres.log"; exit 1; }
trap '"$BIN/pg_ctl" -D "$DIR/db" stop -m immediate >/dev/null && rm -rf "$DIR"' EXIT
export SJ_LOCAL_FIXTURE="$DIR/db"
node tests.mjs
