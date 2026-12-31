-- A trusted Edge Function authenticates the actor before calling this service-only RPC.
-- Retain the actor separately from the account charged for the household allowance.
begin;
alter table public.video_import_attempts
  add column actor_id uuid references auth.users(id) on delete set null;

create function public.reserve_household_video_import(p_actor_id uuid, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  owning_id uuid;
  effective_owner uuid := p_actor_id;
  result jsonb;
begin
  if p_actor_id is null or p_request_id is null then
    raise exception 'Missing import identity' using errcode = '22023';
  end if;
  -- Serialize with member acceptance, removal, and leaving.
  perform pg_catalog.pg_advisory_xact_lock(771923, 1);
  select m.owner_id into owning_id from household_private.members m where m.member_id = p_actor_id;
  if owning_id is not null then
    -- Lock subscription state for this reservation transaction.
    perform 1 from public.subscriptions where user_id = owning_id for share;
    if household_private.is_paid(owning_id) then effective_owner := owning_id; end if;
  end if;
  -- Existing atomic concurrency, minute/day and global monthly caps remain unchanged.
  result := public.reserve_video_import(effective_owner, p_request_id);
  if result->>'allowed' = 'true' then
    update public.video_import_attempts set actor_id = p_actor_id where request_id = p_request_id;
  end if;
  return result;
end;
$$;
revoke all on function public.reserve_household_video_import(uuid, uuid) from public, anon, authenticated;
grant execute on function public.reserve_household_video_import(uuid, uuid) to service_role;
commit;
