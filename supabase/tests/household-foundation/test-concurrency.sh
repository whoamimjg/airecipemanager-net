#!/usr/bin/env bash
# Deliberately use only a new disposable DB. Never accept a caller's database URL.
set -euo pipefail
cd "$(dirname "$0")"
tmp="$(mktemp -d)"
container="$(docker run --rm --network none -d -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" postgres:17)"
cleanup() {
  docker rm -f "$container" >/dev/null || true
  rm -rf "$tmp"
}
trap cleanup EXIT
for _ in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null; then break; fi
  sleep 1
done
sql() {
  docker exec -i "$container" psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d postgres "$@"
}
sql < identity.sql
sql < ../../migrations/20261222215502_household_access_foundation.sql
sql < resources.sql
sql < ../../migrations/20261223131059_household_shared_resources.sql
owner=00000000-0000-0000-0000-000000000001
member=00000000-0000-0000-0000-000000000002
sql <<SQL
INSERT INTO auth.users VALUES
  ('$owner', 'owner@example.test', now()), ('$member', 'member@example.test', now());
INSERT INTO household_private.pilot_owners VALUES ('$owner', 'member@example.test');
INSERT INTO public.subscriptions VALUES ('$owner','basic',1,true), ('$member','free',25,true);
SET ROLE authenticated;
SET request.jwt.claim.sub = '$owner';
SELECT public.household_create_invite('member@example.test') AS token \gset
SET request.jwt.claim.sub = '$member';
SELECT public.household_accept_invite(:'token');
SQL

# Hold the first transaction until the second is visibly waiting on the quota lock.
mkfifo "$tmp/commands"
sql <"$tmp/commands" >"$tmp/first" &
first=$!
exec 3>"$tmp/commands"
cat >&3 <<SQL
SET application_name = 'household_first';
SET ROLE authenticated;
SET request.jwt.claim.sub = '$owner';
BEGIN;
INSERT INTO public.recipes(user_id,payload) VALUES ('$owner','owner final slot');
SQL
wait_for() {
  for _ in {1..50}; do
    if [[ "$(sql -c "SELECT count(*) FROM pg_stat_activity WHERE $1")" == 1 ]]; then return 0; fi
    sleep 0.1
  done
  echo "Test coordination failed: $1" >&2
  exit 1
}
wait_for "application_name='household_first' AND state='idle in transaction'"
sql >"$tmp/second" 2>&1 <<SQL &
SET application_name = 'household_second';
SET ROLE authenticated;
SET request.jwt.claim.sub = '$member';
SET statement_timeout = '30s';
INSERT INTO public.recipes(user_id,payload) VALUES ('$owner','member final slot');
SQL
second=$!
wait_for "application_name='household_second' AND wait_event_type='Lock' AND wait_event='advisory'"
echo 'COMMIT;' >&3
exec 3>&-
wait "$first"
if wait "$second"; then echo 'Both inserts consumed the last slot' >&2; exit 1; fi
grep -qi 'recipe limit' "$tmp/second" || { cat "$tmp/second"; exit 1; }
[[ "$(sql -c "SELECT count(*) FROM public.recipes WHERE user_id='$owner'")" == 1 ]]
echo "PASS owner and member contending for one recipe slot saved exactly one row"
