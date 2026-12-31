-- Share shopping and budget preferences without sharing access to profile rows.
-- Existing profile fields stay the source of truth; no copying or moving data.
begin;

create schema household_preferences_private;
revoke all on schema household_preferences_private from public, anon, authenticated;
grant usage on schema household_preferences_private to authenticated;

create function household_preferences_private.read_preferences(expected_owner uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  effective_owner uuid := public.household_data_owner();
  result jsonb;
begin
  if actor is null or expected_owner is null or effective_owner is distinct from expected_owner then
    raise exception 'Household data scope changed or is unavailable' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'zip_code', p.zip_code,
    'preferred_store', p.preferred_store,
    'monthly_grocery_budget', p.monthly_grocery_budget,
    'household_size', p.household_size,
    'grocery_goal', p.grocery_goal
  ) into result from public.profiles p where p.user_id = effective_owner;
  return coalesce(result, jsonb_build_object(
    'zip_code', null, 'preferred_store', null, 'monthly_grocery_budget', null,
    'household_size', null, 'grocery_goal', null));
end;
$$;

create function household_preferences_private.update_preferences(expected_owner uuid, patch jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  effective_owner uuid;
  amount numeric;
  size numeric;
  goal text;
  zip text;
  store text;
begin
  if actor is null or expected_owner is null then
    raise exception 'Household data scope changed or is unavailable' using errcode = '42501';
  end if;
  -- Serialize against invitation acceptance, removal and leaving. The caller
  -- may present a stale expected owner, but cannot use it to select any row.
  perform pg_catalog.pg_advisory_xact_lock(771923, 1);
  effective_owner := public.household_data_owner();
  if effective_owner is distinct from expected_owner then
    raise exception 'Household data scope changed or is unavailable' using errcode = '42501';
  end if;
  -- If sharing is active, coordinate with concurrent subscription updates.
  if effective_owner <> actor then
    perform 1 from public.subscriptions where user_id = effective_owner for share;
    if public.household_data_owner() is distinct from effective_owner then
      raise exception 'Household data scope changed or is unavailable' using errcode = '42501';
    end if;
  end if;

  if patch is null or jsonb_typeof(patch) <> 'object' or
     (patch - array['zip_code','preferred_store','monthly_grocery_budget','household_size','grocery_goal']) <> '{}'::jsonb then
    raise exception 'Unsupported household preference' using errcode = '22023';
  end if;
  if patch ? 'zip_code' and patch->'zip_code' <> 'null'::jsonb then
    zip := patch->>'zip_code';
    if jsonb_typeof(patch->'zip_code') <> 'string' or zip !~ '^[0-9]{5}$' then
      raise exception 'Enter a five-digit ZIP code' using errcode = '22023';
    end if;
  end if;
  if patch ? 'preferred_store' and patch->'preferred_store' <> 'null'::jsonb then
    store := patch->>'preferred_store';
    if jsonb_typeof(patch->'preferred_store') <> 'string' or
       store not in ('kroger','walmart','meijer','giant_eagle','aldi','target','costco','other') then
      raise exception 'Invalid preferred store' using errcode = '22023';
    end if;
  end if;
  if patch ? 'monthly_grocery_budget' and patch->'monthly_grocery_budget' <> 'null'::jsonb then
    if jsonb_typeof(patch->'monthly_grocery_budget') <> 'number' then
      raise exception 'Invalid grocery budget' using errcode = '22023';
    end if;
    amount := (patch->>'monthly_grocery_budget')::numeric;
    if amount < 0 or amount > 1000000 or amount <> round(amount, 2) then
      raise exception 'Invalid grocery budget' using errcode = '22023';
    end if;
  end if;
  if patch ? 'household_size' and patch->'household_size' <> 'null'::jsonb then
    if jsonb_typeof(patch->'household_size') <> 'number' then
      raise exception 'Invalid household size' using errcode = '22023';
    end if;
    size := (patch->>'household_size')::numeric;
    if size < 1 or size > 1000 or trunc(size) <> size then
      raise exception 'Invalid household size' using errcode = '22023';
    end if;
  end if;
  if patch ? 'grocery_goal' and patch->'grocery_goal' <> 'null'::jsonb then
    goal := patch->>'grocery_goal';
    if jsonb_typeof(patch->'grocery_goal') <> 'string' or goal not in ('happy','improve') then
      raise exception 'Invalid grocery spending goal' using errcode = '22023';
    end if;
  end if;

  -- Absent keys leave existing values alone; explicit JSON null clears them.
  -- Do not accept column names or a target profile from the caller.
  update public.profiles p set
    zip_code = case when patch ? 'zip_code' then zip else p.zip_code end,
    preferred_store = case when patch ? 'preferred_store' then store else p.preferred_store end,
    monthly_grocery_budget = case when patch ? 'monthly_grocery_budget' then amount else p.monthly_grocery_budget end,
    household_size = case when patch ? 'household_size' then size::integer else p.household_size end,
    grocery_goal = case when patch ? 'grocery_goal' then goal else p.grocery_goal end
  where p.user_id = effective_owner;
  if not found then raise exception 'Household profile is unavailable' using errcode = '22023'; end if;
  return household_preferences_private.read_preferences(expected_owner);
end;
$$;

-- Only the invoker wrappers below are exposed through the public API.
create function public.household_preferences_get(expected_owner uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select household_preferences_private.read_preferences(expected_owner); $$;
create function public.household_preferences_update(expected_owner uuid, patch jsonb)
returns jsonb language sql volatile security invoker set search_path = ''
as $$ select household_preferences_private.update_preferences(expected_owner, patch); $$;

revoke all on function household_preferences_private.read_preferences(uuid),
  household_preferences_private.update_preferences(uuid, jsonb),
  public.household_preferences_get(uuid), public.household_preferences_update(uuid, jsonb)
from public, anon, authenticated;
grant execute on function household_preferences_private.read_preferences(uuid),
  household_preferences_private.update_preferences(uuid, jsonb),
  public.household_preferences_get(uuid), public.household_preferences_update(uuid, jsonb)
to authenticated;
commit;
