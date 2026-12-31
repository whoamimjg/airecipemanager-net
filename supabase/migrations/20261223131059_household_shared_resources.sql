-- Household shared-content authorization. Apply only after both clients and
-- server-side features have been updated and staged. No data is migrated.
begin;

-- Only these explicitly allowlisted tables are shared. Fail if an unexpected
-- policy has been added since review rather than leaving a permissive bypass.
do $$
declare expected record;
begin
  for expected in select * from (values
    ('recipes', 4),
    ('meal_plans', 4),
    ('inventory_items', 4),
    ('inventory_deletions', 2),
    ('grocery_items', 4),
    ('grocery_lists', 1),
    ('grocery_list_items', 1),
    ('grocery_checked_keys', 4),
    ('grocery_deleted_keys', 4),
    ('grocery_overrides', 4),
    ('receipt_scans', 3),
    ('receipt_items', 4),
    ('shopping_lists', 4)
  ) as v(table_name, policy_count)
  loop
    if (select count(*) from pg_catalog.pg_policies
        where schemaname = 'public' and tablename = expected.table_name) <> expected.policy_count then
      raise exception 'Unexpected RLS policies on public.%', expected.table_name;
    end if;
  end loop;
end $$;

-- recipes
alter table public.recipes enable row level security;
drop policy "Users can delete own recipes" on public.recipes;
drop policy "Users can insert own recipes" on public.recipes;
drop policy "Users can update own recipes" on public.recipes;
drop policy "Users can view own recipes" on public.recipes;
create policy household_access on public.recipes for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- meal_plans
alter table public.meal_plans enable row level security;
drop policy "Users can delete own meal plans" on public.meal_plans;
drop policy "Users can insert own meal plans" on public.meal_plans;
drop policy "Users can update own meal plans" on public.meal_plans;
drop policy "Users can view own meal plans" on public.meal_plans;
create policy household_access on public.meal_plans for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- inventory_items
alter table public.inventory_items enable row level security;
drop policy "Users can delete own inventory" on public.inventory_items;
drop policy "Users can insert own inventory" on public.inventory_items;
drop policy "Users can update own inventory" on public.inventory_items;
drop policy "Users can view own inventory" on public.inventory_items;
create policy household_access on public.inventory_items for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- inventory_deletions
alter table public.inventory_deletions enable row level security;
drop policy "Users can insert own deletion logs" on public.inventory_deletions;
drop policy "Users can view own deletion logs" on public.inventory_deletions;
create policy household_select on public.inventory_deletions for select to authenticated using (user_id = (select public.household_data_owner()));
create policy household_insert on public.inventory_deletions for insert to authenticated with check (user_id = (select public.household_data_owner()));

-- grocery_items
alter table public.grocery_items enable row level security;
drop policy "Users can delete own grocery items" on public.grocery_items;
drop policy "Users can insert own grocery items" on public.grocery_items;
drop policy "Users can update own grocery items" on public.grocery_items;
drop policy "Users can view own grocery items" on public.grocery_items;
create policy household_access on public.grocery_items for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- grocery_lists
alter table public.grocery_lists enable row level security;
drop policy "Users manage own grocery lists" on public.grocery_lists;
create policy household_access on public.grocery_lists for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- grocery_list_items
alter table public.grocery_list_items enable row level security;
drop policy "Users manage own grocery list items" on public.grocery_list_items;
create policy household_access on public.grocery_list_items for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- grocery_checked_keys
alter table public.grocery_checked_keys enable row level security;
drop policy "Users can delete own checked keys" on public.grocery_checked_keys;
drop policy "Users can insert own checked keys" on public.grocery_checked_keys;
drop policy "Users can update own checked keys" on public.grocery_checked_keys;
drop policy "Users can view own checked keys" on public.grocery_checked_keys;
create policy household_access on public.grocery_checked_keys for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- grocery_deleted_keys
alter table public.grocery_deleted_keys enable row level security;
drop policy "Users can delete own grocery deletions" on public.grocery_deleted_keys;
drop policy "Users can insert own grocery deletions" on public.grocery_deleted_keys;
drop policy "Users can update own grocery deletions" on public.grocery_deleted_keys;
drop policy "Users can view own grocery deletions" on public.grocery_deleted_keys;
create policy household_access on public.grocery_deleted_keys for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- grocery_overrides
alter table public.grocery_overrides enable row level security;
drop policy "Users can delete own grocery overrides" on public.grocery_overrides;
drop policy "Users can insert own grocery overrides" on public.grocery_overrides;
drop policy "Users can update own grocery overrides" on public.grocery_overrides;
drop policy "Users can view own grocery overrides" on public.grocery_overrides;
create policy household_access on public.grocery_overrides for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- receipt_scans
alter table public.receipt_scans enable row level security;
drop policy "Users can delete own receipts" on public.receipt_scans;
drop policy "Users can insert own receipts" on public.receipt_scans;
drop policy "Users can view own receipts" on public.receipt_scans;
create policy household_select on public.receipt_scans for select to authenticated using (user_id = (select public.household_data_owner()));
create policy household_insert on public.receipt_scans for insert to authenticated with check (user_id = (select public.household_data_owner()));
create policy household_delete on public.receipt_scans for delete to authenticated using (user_id = (select public.household_data_owner()));

-- receipt_items
alter table public.receipt_items enable row level security;
drop policy "Users can delete own receipt items" on public.receipt_items;
drop policy "Users can insert own receipt items" on public.receipt_items;
drop policy "Users can update own receipt items" on public.receipt_items;
drop policy "Users can view own receipt items" on public.receipt_items;
create policy household_access on public.receipt_items for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- shopping_lists
alter table public.shopping_lists enable row level security;
drop policy "shopping_lists_delete_own" on public.shopping_lists;
drop policy "shopping_lists_insert_own" on public.shopping_lists;
drop policy "shopping_lists_select_own" on public.shopping_lists;
drop policy "shopping_lists_update_own" on public.shopping_lists;
create policy household_access on public.shopping_lists for all to authenticated
  using (user_id = (select public.household_data_owner()))
  with check (user_id = (select public.household_data_owner()));

-- Enforce same-account parent/child ownership even for service-role writes.
-- Replace the single-column FKs under their existing names so PostgREST
-- keeps a single relationship per parent.
-- The production preflight found no mismatched parent/child rows. Validation
-- intentionally fails if new mismatches have appeared; do not silently fix data.
alter table public.recipes add constraint recipes_id_user_id_key unique (id, user_id);
alter table public.meal_plans drop constraint meal_plans_recipe_id_fkey;
alter table public.meal_plans add constraint meal_plans_recipe_id_fkey
  foreign key (recipe_id, user_id) references public.recipes(id, user_id) on delete cascade;
alter table public.grocery_lists add constraint grocery_lists_id_user_id_key unique (id, user_id);
alter table public.grocery_list_items drop constraint grocery_list_items_list_id_fkey;
alter table public.grocery_list_items add constraint grocery_list_items_list_id_fkey
  foreign key (list_id, user_id) references public.grocery_lists(id, user_id) on delete cascade;
alter table public.receipt_scans add constraint receipt_scans_id_user_id_key unique (id, user_id);
alter table public.receipt_items drop constraint receipt_items_receipt_id_fkey;
alter table public.receipt_items add constraint receipt_items_receipt_id_fkey
  foreign key (receipt_id, user_id) references public.receipt_scans(id, user_id) on delete cascade;

-- Recipe image uploads use the effective account folder. Existing public image
-- reads are unchanged: this migration does not make historically public URLs private.
drop policy "Users can upload their own recipe images" on storage.objects;
drop policy "Users can update their own recipe images" on storage.objects;
drop policy "Users can delete their own recipe images" on storage.objects;
create policy household_recipe_image_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-images' and (storage.foldername(name))[1] = (select public.household_data_owner())::text);
create policy household_recipe_image_update on storage.objects for update to authenticated
  using (bucket_id = 'recipe-images' and (storage.foldername(name))[1] = (select public.household_data_owner())::text)
  with check (bucket_id = 'recipe-images' and (storage.foldername(name))[1] = (select public.household_data_owner())::text);
create policy household_recipe_image_delete on storage.objects for delete to authenticated
  using (bucket_id = 'recipe-images' and (storage.foldername(name))[1] = (select public.household_data_owner())::text);

-- Reuse the existing recipe allowance trigger, serializing concurrent inserts
-- for a given owner. The member and owner consume the same allowance because
-- RLS requires both to write recipes with the identical effective user_id.
create or replace function public.enforce_recipe_plan_limit()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_limit integer;
  v_active boolean;
  v_count bigint;
begin
  -- BEFORE triggers precede the INSERT policy; avoid disclosing another
  -- account's quota through a deliberately out-of-scope insert.
  if pg_catalog.current_setting('role', true) in ('anon', 'authenticated')
    and new.user_id is distinct from public.household_data_owner() then
    raise exception 'Recipe is outside the active account scope' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 519387));
  select recipe_limit, is_active into v_limit, v_active
    from public.subscriptions where user_id = new.user_id;
  if v_limit is null or v_active is distinct from true then v_limit := 25; end if;
  if v_limit < 0 then return new; end if;
  select count(*) into v_count from public.recipes where user_id = new.user_id;
  if v_count >= v_limit then
    raise exception 'You have reached the %-recipe limit for your plan.', v_limit using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_recipe_plan_limit() from public, anon, authenticated;

-- Profiles (including calendar_token), subscriptions, billing_history, avatar
-- paths, administrative tables and all other resources retain personal scope.
commit;
