-- Household sharing foundation. Do not apply until all supported clients use
-- household_data_owner() for shared content and owner-only billing is wired.
-- Existing rows stay keyed by the account that owns them; no data is moved.
begin;

create schema if not exists household_private;
revoke all on schema household_private from public, anon, authenticated;

-- Closed pilot. No client grants or seeded production accounts. Deleting
-- enrollment removes active membership and outstanding tokens, never content.
create table household_private.pilot_owners (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  invited_email text not null check (invited_email = lower(btrim(invited_email)) and invited_email <> ''),
  unique (owner_id, invited_email)
);
alter table household_private.pilot_owners enable row level security;

create table household_private.members (
  owner_id uuid primary key references household_private.pilot_owners(owner_id) on delete cascade,
  member_id uuid not null unique references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  constraint household_distinct_users check (owner_id <> member_id)
);
create table household_private.invites (
  owner_id uuid primary key,
  invited_email text not null,
  token_hash bytea not null unique,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz,
  foreign key (owner_id, invited_email)
    references household_private.pilot_owners(owner_id, invited_email) on delete cascade
);
alter table household_private.members enable row level security;
alter table household_private.invites enable row level security;
revoke all on all tables in schema household_private from public, anon, authenticated;

-- A client must not be able to grant itself a paid plan or change its allowance.
-- RevenueCat's service-role webhook and server-side administration remain able to write.
drop policy if exists "Users can insert own subscription" on public.subscriptions;
drop policy if exists "Users can update own subscription" on public.subscriptions;
revoke insert, update, delete on public.subscriptions from public, anon, authenticated;

create function household_private.is_paid(account_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.subscriptions s
     where s.user_id = account_id and s.is_active is true
       and s.plan::text in ('basic','pro','unlimited')
  );
$$;
revoke all on function household_private.is_paid(uuid) from public, anon, authenticated;

-- Only resolve the calling identity. No caller-supplied owner or member ID.
create function public.household_data_owner()
returns uuid language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select m.owner_id from household_private.members m
     where m.member_id = auth.uid() and household_private.is_paid(m.owner_id)),
    auth.uid()
  );
$$;

create function public.household_state()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  owning_id uuid;
  guest uuid;
  plan_name text;
  plan_limit integer;
  pending text;
  expiry timestamptz;
  guest_email text;
begin
  if actor is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  select m.owner_id into owning_id from household_private.members m where m.member_id = actor;
  if owning_id is null then
    owning_id := actor;
    select m.member_id into guest from household_private.members m where m.owner_id = actor;
    if guest is not null then
      select u.email into guest_email from auth.users u where u.id = guest;
    end if;
    select i.invited_email, i.expires_at into pending, expiry
      from household_private.invites i where i.owner_id = actor
      and i.closed_at is null and i.expires_at > now();
  end if;
  select s.plan::text, s.recipe_limit into plan_name, plan_limit
    from public.subscriptions s where s.user_id = owning_id and s.is_active is true;
  return jsonb_build_object(
    'pilot_enabled', exists (select 1 from household_private.pilot_owners p where p.owner_id = owning_id),
    'role', case when owning_id = actor then 'owner' else 'member' end,
    'owner_id', owning_id,
    'data_owner_id', public.household_data_owner(),
    'paid', household_private.is_paid(owning_id),
    'plan', coalesce(plan_name, 'free'),
    'recipe_limit', coalesce(plan_limit, 25),
    'member_email', guest_email,
    'pending_email', pending,
    'invite_expires_at', expiry
  );
end;
$$;

-- This returns the one-time token only to its issuing owner. The email function
-- will deliver it to the nominated address; acceptance also requires verification.
create function public.household_create_invite(invite_email text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  normalized_email text := lower(btrim(invite_email));
  actor_email text;
  raw_token text;
begin
  if actor is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(771923, 1);
  if not household_private.is_paid(actor) then
    raise exception 'Household sharing requires an active paid plan' using errcode = '42501';
  end if;
  select lower(u.email) into actor_email from auth.users u
    where u.id = actor and u.email_confirmed_at is not null;
  if actor_email is null then raise exception 'Verify your email first' using errcode = '42501'; end if;
  if normalized_email is null or length(normalized_email) > 254
     or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     or normalized_email = actor_email then
    raise exception 'Enter a different valid email address' using errcode = '22023';
  end if;
  if exists (select 1 from household_private.members m where m.owner_id = actor or m.member_id = actor) then
    raise exception 'This account already belongs to a household' using errcode = '23505';
  end if;
  if exists (select 1 from household_private.invites i where i.owner_id = actor and i.issued_at > now() - interval '5 minutes') then
    raise exception 'Please wait five minutes before issuing another invitation' using errcode = '22023';
  end if;
  if not exists (select 1 from household_private.pilot_owners p
                 where p.owner_id = actor and p.invited_email = normalized_email) then
    raise exception 'This account and email are not enrolled together in the household pilot' using errcode = '42501';
  end if;
  raw_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into household_private.invites(owner_id, invited_email, token_hash, issued_at, expires_at, closed_at)
    values (actor, normalized_email, sha256(convert_to(raw_token, 'UTF8')), now(), now() + interval '48 hours', null)
    on conflict (owner_id) do update set invited_email = excluded.invited_email,
      token_hash = excluded.token_hash, issued_at = excluded.issued_at,
      expires_at = excluded.expires_at, closed_at = null;
  return raw_token;
end;
$$;

create function public.household_accept_invite(invite_token text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  actor_email text;
  invited household_private.invites%rowtype;
begin
  if actor is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  if invite_token is null or invite_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid or expired invitation' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(771923, 1);
  select lower(u.email) into actor_email from auth.users u
    where u.id = actor and u.email_confirmed_at is not null;
  select i.* into invited from household_private.invites i
    where i.token_hash = sha256(convert_to(invite_token, 'UTF8'))
      and i.closed_at is null and i.expires_at > now();
  if not found or actor_email is null or invited.invited_email <> actor_email or invited.owner_id = actor then
    raise exception 'Invalid or expired invitation' using errcode = '22023';
  end if;
  if not household_private.is_paid(invited.owner_id) then
    raise exception 'This household does not have an active paid plan' using errcode = '42501';
  end if;
  if household_private.is_paid(actor) then
    raise exception 'You already have an active paid subscription; contact support before joining' using errcode = '42501';
  end if;
  if exists (select 1 from household_private.members m
    where m.owner_id in (actor, invited.owner_id) or m.member_id in (actor, invited.owner_id)) then
    raise exception 'One of these accounts already belongs to a household' using errcode = '23505';
  end if;
  insert into household_private.members(owner_id, member_id) values (invited.owner_id, actor);
  update household_private.invites set closed_at = now()
    where owner_id in (actor, invited.owner_id);
  return invited.owner_id;
end;
$$;

create function public.household_cancel_invite()
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(771923, 1);
  update household_private.invites set closed_at = now() where owner_id = auth.uid() and closed_at is null;
end;
$$;

-- Owners may remove their member; members may leave. Access is evaluated on every
-- request rather than embedded in JWTs, and is revoked immediately on removal.
create function public.household_leave_or_remove()
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(771923, 1);
  delete from household_private.members where owner_id = auth.uid() or member_id = auth.uid();
  update household_private.invites set closed_at = now() where owner_id = auth.uid() and closed_at is null;
end;
$$;

revoke all on function public.household_data_owner(), public.household_state(),
  public.household_create_invite(text), public.household_accept_invite(text),
  public.household_cancel_invite(), public.household_leave_or_remove() from public, anon, authenticated;
grant execute on function public.household_data_owner(), public.household_state(),
  public.household_create_invite(text), public.household_accept_invite(text),
  public.household_cancel_invite(), public.household_leave_or_remove() to authenticated;

-- Deliberately defer shared-resource RLS activation to the client integration
-- migration. No existing data-access policies are broadened by this foundation.
-- A joined member is not yet granted access to the owner's rows.

commit;
