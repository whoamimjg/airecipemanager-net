import {PGlite} from "@electric-sql/pglite";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
const ids = {owner:"00000000-0000-0000-0000-000000000001", member:"00000000-0000-0000-0000-000000000002", other:"00000000-0000-0000-0000-000000000003", free:"00000000-0000-0000-0000-000000000004", unverified:"00000000-0000-0000-0000-000000000005"};
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; grant usage on schema auth to authenticated, anon;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create type public.subscription_plan as enum ('free','basic','pro','unlimited');
create table public.subscriptions(user_id uuid primary key references auth.users(id), plan subscription_plan, recipe_limit int, is_active boolean);
alter table public.subscriptions enable row level security;
grant select,insert,update,delete on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
create policy "Users can insert own subscription" on public.subscriptions for insert to authenticated with check (auth.uid()=user_id);
create policy "Users can update own subscription" on public.subscriptions for update to authenticated using (auth.uid()=user_id);
create policy "Users can view own subscription" on public.subscriptions for select to authenticated using (auth.uid()=user_id);
`);
for(const [name,id] of Object.entries(ids)){
 await db.query("insert into auth.users values ($1,$2,$3)",[id,name+"@example.test",name==="unverified"?null:new Date()]);
 await db.query("insert into public.subscriptions values ($1,$2,$3,true)",[id,name==="owner"?"pro":"free",name==="owner"?500:25]);
}
await db.exec(await fs.readFile(new URL("../../migrations/20261222215502_household_access_foundation.sql", import.meta.url),"utf8"));
await db.query("insert into household_private.pilot_owners values ($1,'member@example.test')",[ids.owner]);
async function role(name,role="authenticated"){await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[name?ids[name]:""]);await db.exec("set role "+role);}
async function scalar(sql,params=[]){const r=await db.query(sql,params);return Object.values(r.rows[0])[0]}

await db.exec(`
create table public.profiles (
  user_id uuid primary key references auth.users(id),
  email text, display_name text, calendar_token uuid not null default gen_random_uuid(),
  diet_restrictions text[], breakfast_time time,
  zip_code text, preferred_store text, monthly_grocery_budget numeric,
  household_size integer, grocery_goal text
);
alter table public.profiles enable row level security;
grant select,update on public.profiles to authenticated;
create policy own_profile on public.profiles for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
`);
for (const [who,id] of Object.entries(ids)) {
  await db.query("insert into public.profiles(user_id,email,display_name,diet_restrictions,breakfast_time,zip_code,preferred_store,monthly_grocery_budget,household_size,grocery_goal) values ($1,$2,$3,array['personal'],'08:00',$4,$5,$6,2,'happy')",
    [id,who+"@example.test", who, who==="owner"?"44319":"10001",who==="owner"?"aldi":"walmart",who==="owner"?600:200]);
}
const privateBefore=(await db.query("select email,display_name,calendar_token,diet_restrictions,breakfast_time from public.profiles where user_id=$1",[ids.owner])).rows[0];
await db.exec(await fs.readFile(new URL("../../migrations/20261223132700_household_shared_preferences.sql", import.meta.url),"utf8"));
const read = id => scalar("select public.household_preferences_get($1)",[id]);
const update = (id,patch) => scalar("select public.household_preferences_update($1,$2::jsonb)",[id,JSON.stringify(patch)]);
await role(null,"anon");
await assert.rejects(read(ids.owner),/permission denied/);
await assert.rejects(update(ids.owner,{preferred_store:"target"}),/permission denied/);
await role("other");
await assert.rejects(read(ids.owner),/scope changed/);
await assert.rejects(update(ids.owner,{zip_code:"55555"}),/scope changed/);
assert.equal((await read(ids.other)).zip_code,"10001");
console.log("PASS anonymous and unrelated callers cannot read or modify another account's preferences");
await role("owner");
const token=await scalar("select public.household_create_invite('member@example.test')");
await role("member"); await scalar("select public.household_accept_invite($1)",[token]);
const data=await read(ids.owner);
assert.deepEqual(Object.keys(data).sort(),["grocery_goal","household_size","monthly_grocery_budget","preferred_store","zip_code"].sort());
assert.equal(data.zip_code,"44319");
assert.equal(data.monthly_grocery_budget,600);
assert.equal(await scalar("select count(*) from public.profiles where user_id=$1",[ids.owner]),0);
await assert.rejects(db.query("select * from household_private.members"),/permission denied/);
await assert.rejects(read(ids.member),/scope changed/);
console.log("PASS member reads only five shared fields; owner profile and membership table stay private");
const updated=await update(ids.owner,{monthly_grocery_budget:712.50,household_size:3,grocery_goal:"improve"});
assert.equal(updated.monthly_grocery_budget,712.5);
assert.equal(updated.preferred_store,"aldi");
assert.equal((await update(ids.owner,{preferred_store:"target",zip_code:"01234"})).zip_code,"01234");
await role("owner");
assert.equal((await read(ids.owner)).preferred_store,"target");
assert.equal((await read(ids.owner)).household_size,3);
const privateAfter=(await db.query("select email,display_name,calendar_token,diet_restrictions,breakfast_time from public.profiles where user_id=$1",[ids.owner])).rows[0];
assert.deepEqual(privateAfter,privateBefore);
console.log("PASS member edits sync to owner; omitted fields and personal profile fields remain unchanged");
await role("member");
for(const patch of [{calendar_token:null},{email:"evil@example.test"},{user_id:ids.member},{zip_code:"12"},{zip_code:12345},{preferred_store:"invented"},{monthly_grocery_budget:-1},{monthly_grocery_budget:1.001},{monthly_grocery_budget:"123"},{household_size:1.5},{household_size:0},{household_size:1001},{grocery_goal:"unknown"},[]]){
  await assert.rejects(update(ids.owner,patch),/invalid|unsupported|five-digit/i,JSON.stringify(patch));
}
assert.equal((await read(ids.owner)).zip_code,"01234");
assert.equal((await update(ids.owner,{zip_code:null})).zip_code,null);
assert.equal((await read(ids.owner)).monthly_grocery_budget,712.5);
console.log("PASS strict patch validation, explicit clearing, and protected-column rejection");
await db.exec("reset role");await db.query("update public.subscriptions set is_active=false where user_id=$1",[ids.owner]);
await role("member");
await assert.rejects(read(ids.owner),/scope changed/);await assert.rejects(update(ids.owner,{preferred_store:"kroger"}),/scope changed/);
assert.equal((await read(ids.member)).preferred_store,"walmart");
await db.exec("reset role");await db.query("update public.subscriptions set is_active=true where user_id=$1",[ids.owner]);
await role("member");assert.equal((await read(ids.owner)).preferred_store,"target");
await role("owner");await db.query("select public.household_leave_or_remove()");
await role("member");await assert.rejects(update(ids.owner,{preferred_store:"kroger"}),/scope changed/);
assert.equal((await read(ids.member)).monthly_grocery_budget,200);
await update(ids.member,{preferred_store:"kroger"});
await role("owner");assert.equal((await read(ids.owner)).preferred_store,"target");
console.log("PASS lapse and removal deny stale-scope calls; personal preferences restored without data copying");
await db.close();
