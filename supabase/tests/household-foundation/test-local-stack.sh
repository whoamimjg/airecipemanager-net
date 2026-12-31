#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
cd "$work"
unset SUPABASE_ACCESS_TOKEN SUPABASE_DB_PASSWORD SUPABASE_PROJECT_ID
supabase init >/dev/null
trap 'supabase stop --no-backup >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
mkdir -p supabase/migrations
# Keep native Auth, Storage, API roles and JWT helpers. Only the base app schema is a fixture.
{
  sed -n '/^create type public.subscription_plan/,$p' "$here/identity.sql"
  sed '/^create schema storage;/,/^create function storage.foldername/d' "$here/resources.sql"
  cat <<'SQL'
alter table public.profiles add constraint profiles_qa_user unique(user_id),
  add column zip_code text, add column preferred_store text,
  add column monthly_grocery_budget numeric, add column household_size integer,
  add column grocery_goal text;
insert into storage.buckets(id, name, public) values ('recipe-images', 'recipe-images', true);
SQL
} > supabase/migrations/00000000000000_test_fixture.sql
cp "$here"/../../migrations/20261111115017_clipparse_video_import_limits.sql supabase/migrations/
cp "$here"/../../migrations/2026122*_household_*.sql supabase/migrations/
# Fixture-only enrollment is confined to the disposable instance.
cat > supabase/migrations/20261224000000_test_enrollment.sql <<'SQL'
create function household_private.seed_test_pair() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users where id = new.user_id and email = 'owner@example.test') then
    insert into household_private.pilot_owners values (new.user_id, 'guest@example.test');
  end if;
  return new;
end;
$$;
create trigger seed_test_pair after insert on public.subscriptions
  for each row execute function household_private.seed_test_pair();
SQL
if ! supabase start -x realtime,studio,imgproxy,edge-runtime,logflare,vector,supavisor,postgres-meta >"$work/start.log" 2>&1; then
  grep -Ei 'error|failed|does not exist|unhealthy|invalid|denied' "$work/start.log" | grep -Eiv 'password|token|secret|key|postgres://' | tail -20 || true
  exit 1
fi
supabase status -o json 2>/dev/null | node "$here/test-local-stack.mjs"
