#!/usr/bin/env bash
# Pruebas de extremo a extremo: interfaz real (Playwright/Chromium) + db.rs/tools.rs reales contra PostgreSQL local.
# Requisitos: PostgreSQL (initdb/pg_ctl/psql), Rust, Node con `playwright` (NODE_PATH) y Chromium.
set -euo pipefail
cd "$(dirname "$0")"
export S="${S:-$(mktemp -d)}"; mkdir -p "$S/dl2"
(cd bridge && cargo build --quiet)
export BRIDGE="$PWD/bridge/target/debug/chk"
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
if ! pg_isready -h 127.0.0.1 -p 5433 >/dev/null 2>&1; then
  B=$(ls -d /usr/lib/postgresql/*/bin | head -1); D="${PGDATA_TEST:-/tmp/dataryn-pg}"
  [ -d "$D" ] || { mkdir -p "$D"; chown postgres "$D" 2>/dev/null || true; su postgres -c "$B/initdb -D $D -A trust >/dev/null"; }
  rm -f "$D/postmaster.pid"
  su postgres -c "$B/pg_ctl -D $D -o '-p 5433 -c listen_addresses=127.0.0.1 -c unix_socket_directories=/tmp' -l /tmp/dataryn-pg.log -w start"
fi
fail=0
for f in e2e/e2e*.js; do
  echo "=== $f"; out=$(node "$f" 2>&1) || true; echo "$out" | grep -E "PASS|FAIL|ERRS" || true
  echo "$out" | grep -qE "^FAIL|FALL|PAGEERR" && fail=1
done
exit $fail
