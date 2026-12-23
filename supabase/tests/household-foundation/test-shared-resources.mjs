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
async function role(name,role="authenticated"){await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[name?ids[name]:""]);await db.exec("set role "+role);}
async function scalar(sql,params=[]){const r=await db.query(sql,params);return Object.values(r.rows[0])[0]}

const tables = ["recipes","meal_plans","inventory_items","inventory_deletions","grocery_items","grocery_lists","grocery_list_items","grocery_checked_keys","grocery_deleted_keys","grocery_overrides","receipt_scans","receipt_items","shopping_lists"];
const links = { meal_plans: ["recipes", "recipe_id"], grocery_list_items: ["grocery_lists", "list_id"], receipt_items: ["receipt_scans", "receipt_id"] };
await db.exec(`
create table public.profiles (id uuid primary key default gen_random_uuid(), user_id uuid not null, calendar_token uuid default gen_random_uuid());
create table public.billing_history (id uuid primary key default gen_random_uuid(), user_id uuid not null, amount numeric);
alter table public.profiles enable row level security;
alter table public.billing_history enable row level security;
grant select,update on public.profiles to authenticated;
grant select on public.billing_history to authenticated;
create policy own_profile on public.profiles for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy own_billing on public.billing_history for select to authenticated using (auth.uid()=user_id);
create schema storage;
grant usage on schema storage to authenticated, anon;
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text not null, name text not null);
alter table storage.objects enable row level security;
grant select,insert,update,delete on storage.objects to authenticated;
grant select on storage.objects to anon;
create function storage.foldername(path text) returns text[] language sql immutable as $$ select string_to_array(path,'/') $$;
create policy "Recipe images are publicly accessible" on storage.objects for select using (bucket_id='recipe-images');
create policy "Users can upload their own recipe images" on storage.objects for insert with check (bucket_id='recipe-images' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "Users can update their own recipe images" on storage.objects for update using (bucket_id='recipe-images' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "Users can delete their own recipe images" on storage.objects for delete using (bucket_id='recipe-images' and (storage.foldername(name))[1]=auth.uid()::text);
create table public.recipes (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.recipes enable row level security;
grant select,insert,update,delete on public.recipes to authenticated, anon;
create policy "Users can delete own recipes" on public.recipes for DELETE to public using (auth.uid()=user_id);
create policy "Users can insert own recipes" on public.recipes for INSERT to public with check (auth.uid()=user_id);
create policy "Users can update own recipes" on public.recipes for UPDATE to public using (auth.uid()=user_id);
create policy "Users can view own recipes" on public.recipes for SELECT to public using (auth.uid()=user_id);
create table public.meal_plans (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text, recipe_id uuid references public.recipes(id) on delete cascade);
alter table public.meal_plans enable row level security;
grant select,insert,update,delete on public.meal_plans to authenticated, anon;
create policy "Users can delete own meal plans" on public.meal_plans for DELETE to authenticated using (auth.uid()=user_id);
create policy "Users can insert own meal plans" on public.meal_plans for INSERT to authenticated with check (auth.uid()=user_id);
create policy "Users can update own meal plans" on public.meal_plans for UPDATE to authenticated using (auth.uid()=user_id);
create policy "Users can view own meal plans" on public.meal_plans for SELECT to authenticated using (auth.uid()=user_id);
create table public.inventory_items (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.inventory_items enable row level security;
grant select,insert,update,delete on public.inventory_items to authenticated, anon;
create policy "Users can delete own inventory" on public.inventory_items for DELETE to public using (auth.uid()=user_id);
create policy "Users can insert own inventory" on public.inventory_items for INSERT to public with check (auth.uid()=user_id);
create policy "Users can update own inventory" on public.inventory_items for UPDATE to public using (auth.uid()=user_id);
create policy "Users can view own inventory" on public.inventory_items for SELECT to public using (auth.uid()=user_id);
create table public.inventory_deletions (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.inventory_deletions enable row level security;
grant select,insert,update,delete on public.inventory_deletions to authenticated, anon;
create policy "Users can insert own deletion logs" on public.inventory_deletions for INSERT to authenticated with check (auth.uid()=user_id);
create policy "Users can view own deletion logs" on public.inventory_deletions for SELECT to authenticated using (auth.uid()=user_id);
create table public.grocery_items (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.grocery_items enable row level security;
grant select,insert,update,delete on public.grocery_items to authenticated, anon;
create policy "Users can delete own grocery items" on public.grocery_items for DELETE to authenticated using (auth.uid()=user_id);
create policy "Users can insert own grocery items" on public.grocery_items for INSERT to authenticated with check (auth.uid()=user_id);
create policy "Users can update own grocery items" on public.grocery_items for UPDATE to authenticated using (auth.uid()=user_id);
create policy "Users can view own grocery items" on public.grocery_items for SELECT to authenticated using (auth.uid()=user_id);
create table public.grocery_lists (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.grocery_lists enable row level security;
grant select,insert,update,delete on public.grocery_lists to authenticated, anon;
create policy "Users manage own grocery lists" on public.grocery_lists for ALL to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create table public.grocery_list_items (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text, list_id uuid not null references public.grocery_lists(id) on delete cascade);
alter table public.grocery_list_items enable row level security;
grant select,insert,update,delete on public.grocery_list_items to authenticated, anon;
create policy "Users manage own grocery list items" on public.grocery_list_items for ALL to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create table public.grocery_checked_keys (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.grocery_checked_keys enable row level security;
grant select,insert,update,delete on public.grocery_checked_keys to authenticated, anon;
create policy "Users can delete own checked keys" on public.grocery_checked_keys for DELETE to authenticated using (auth.uid()=user_id);
create policy "Users can insert own checked keys" on public.grocery_checked_keys for INSERT to authenticated with check (auth.uid()=user_id);
create policy "Users can update own checked keys" on public.grocery_checked_keys for UPDATE to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "Users can view own checked keys" on public.grocery_checked_keys for SELECT to authenticated using (auth.uid()=user_id);
create table public.grocery_deleted_keys (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.grocery_deleted_keys enable row level security;
grant select,insert,update,delete on public.grocery_deleted_keys to authenticated, anon;
create policy "Users can delete own grocery deletions" on public.grocery_deleted_keys for DELETE to authenticated using (auth.uid()=user_id);
create policy "Users can insert own grocery deletions" on public.grocery_deleted_keys for INSERT to authenticated with check (auth.uid()=user_id);
create policy "Users can update own grocery deletions" on public.grocery_deleted_keys for UPDATE to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "Users can view own grocery deletions" on public.grocery_deleted_keys for SELECT to authenticated using (auth.uid()=user_id);
create table public.grocery_overrides (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.grocery_overrides enable row level security;
grant select,insert,update,delete on public.grocery_overrides to authenticated, anon;
create policy "Users can delete own grocery overrides" on public.grocery_overrides for DELETE to authenticated using (auth.uid()=user_id);
create policy "Users can insert own grocery overrides" on public.grocery_overrides for INSERT to authenticated with check (auth.uid()=user_id);
create policy "Users can update own grocery overrides" on public.grocery_overrides for UPDATE to authenticated using (auth.uid()=user_id);
create policy "Users can view own grocery overrides" on public.grocery_overrides for SELECT to authenticated using (auth.uid()=user_id);
create table public.receipt_scans (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.receipt_scans enable row level security;
grant select,insert,update,delete on public.receipt_scans to authenticated, anon;
create policy "Users can delete own receipts" on public.receipt_scans for DELETE to authenticated using (auth.uid()=user_id);
create policy "Users can insert own receipts" on public.receipt_scans for INSERT to authenticated with check (auth.uid()=user_id);
create policy "Users can view own receipts" on public.receipt_scans for SELECT to authenticated using (auth.uid()=user_id);
create table public.receipt_items (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text, receipt_id uuid not null references public.receipt_scans(id) on delete cascade);
alter table public.receipt_items enable row level security;
grant select,insert,update,delete on public.receipt_items to authenticated, anon;
create policy "Users can delete own receipt items" on public.receipt_items for DELETE to authenticated using (auth.uid()=user_id);
create policy "Users can insert own receipt items" on public.receipt_items for INSERT to authenticated with check (auth.uid()=user_id);
create policy "Users can update own receipt items" on public.receipt_items for UPDATE to authenticated using (auth.uid()=user_id);
create policy "Users can view own receipt items" on public.receipt_items for SELECT to authenticated using (auth.uid()=user_id);
create table public.shopping_lists (id uuid primary key default gen_random_uuid(), user_id uuid not null, payload text);
alter table public.shopping_lists enable row level security;
grant select,insert,update,delete on public.shopping_lists to authenticated, anon;
create policy "shopping_lists_delete_own" on public.shopping_lists for DELETE to public using (auth.uid()=user_id);
create policy "shopping_lists_insert_own" on public.shopping_lists for INSERT to public with check (auth.uid()=user_id);
create policy "shopping_lists_select_own" on public.shopping_lists for SELECT to public using (auth.uid()=user_id);
create policy "shopping_lists_update_own" on public.shopping_lists for UPDATE to public using (auth.uid()=user_id) with check (auth.uid()=user_id);
create function public.enforce_recipe_plan_limit() returns trigger language plpgsql security definer as $$ begin return new; end $$;
create trigger recipes_enforce_plan_limit before insert on public.recipes for each row execute function public.enforce_recipe_plan_limit();`);
const seeded = {};
for (const table of tables) {
  seeded[table] = {};
  for (const who of ["owner", "member", "other"]) {
    const link = links[table];
    seeded[table][who] = link
      ? await scalar("insert into public."+table+" (user_id,payload,"+link[1]+") values ($1,$2,$3) returning id",[ids[who],who,seeded[link[0]][who]])
      : await scalar("insert into public."+table+" (user_id,payload) values ($1,$2) returning id",[ids[who],who]);
  }
}
for (const who of ["owner","member","other"]) {
  await db.query("insert into public.profiles(user_id) values ($1)",[ids[who]]);
  await db.query("insert into public.billing_history(user_id,amount) values ($1,42)",[ids[who]]);
  await db.query("insert into storage.objects(bucket_id,name) values ('recipe-images',$1)",[ids[who]+"/recipe.png"]);
}
await db.exec(await fs.readFile(new URL("../../migrations/20261223131059_household_shared_resources.sql", import.meta.url),"utf8"));

async function visible(who) {
  for (const table of tables) {
    const rows = (await db.query("select distinct user_id from public."+table)).rows;
    assert.deepEqual(rows.map(r=>r.user_id),[ids[who]],table+" visible scope");
  }
}
await role("owner"); await visible("owner");
await role("member"); await visible("member");
await role("other"); await visible("other");
await role(null,"anon");
for (const table of tables) assert.equal(await scalar("select count(*) from public."+table),0,table);
console.log("PASS all 13 tables retain standalone isolation and deny anonymous reads");

await role("owner"); const token = await scalar("select public.household_create_invite('member@example.test')");
await role("member"); await scalar("select public.household_accept_invite($1)",[token]); await visible("owner");
for (const table of tables) {
  const link = links[table];
  const otherId = ids.other;
  const insert = "insert into public."+table+" (user_id,payload"+(link?","+link[1]:"")+") values ($1,$2"+(link?",$3":"")+") returning id";
  const values = (id,parent) => link?[id,"new",seeded[link[0]][parent]]:[id,"new"];
  await assert.rejects(db.query(insert,values(otherId,"other")),/row-level security|outside the active account scope/i,table);
  await assert.rejects(db.query(insert,values(ids.member,"member")),/row-level security|outside the active account scope/i,table);
  const newId = await scalar(insert,values(ids.owner,"owner"));
  const up = await db.query("update public."+table+" set payload='edited' where id=$1 returning id",[newId]);
  assert.equal(up.rows.length,["inventory_deletions","receipt_scans"].includes(table)?0:1,table+" update");
  const outside = await db.query("update public."+table+" set payload='forbidden' where id=$1 returning id",[seeded[table].other]);
  assert.equal(outside.rows.length,0,table+" outsider update");
  if (!["inventory_deletions","receipt_scans"].includes(table)) await assert.rejects(db.query("update public."+table+" set user_id=$1 where id=$2",[otherId,newId]),/row-level security/i,table+" transfer");
  const del = await db.query("delete from public."+table+" where id=$1 returning id",[newId]);
  assert.equal(del.rows.length,table==="inventory_deletions"?0:1,table+" delete");
  assert.equal((await db.query("delete from public."+table+" where id=$1 returning id",[seeded[table].other])).rows.length,0,table+" outsider delete");
}
console.log("PASS member CRUD uses owner scope; outsider writes, row transfers, and forbidden log/receipt updates denied");
await role("owner"); await visible("owner"); await role("other"); await visible("other"); await role("member");
for (const [table,[parent,column]] of Object.entries(links)) {
  await assert.rejects(db.query("insert into public."+table+" (user_id,payload,"+column+") values ($1,'cross',$2)",[ids.owner,seeded[parent].other]),/foreign key/i,table);
  await assert.rejects(db.query("update public."+table+" set "+column+"=$1 where id=$2",[seeded[parent].other,seeded[table].owner]),/foreign key/i,table+" update");
}
console.log("PASS three cross-account foreign-key relationships reject mismatched references");
for (const table of ["profiles","billing_history","subscriptions"]) assert.equal(await scalar("select count(*) from public."+table+" where user_id=$1",[ids.owner]),0);
await assert.rejects(db.query("update public.subscriptions set recipe_limit=-1 where user_id=$1",[ids.owner]),/permission denied/i);
console.log("PASS owner profile/calendar token, billing, subscription inaccessible to household member");
await db.query("insert into storage.objects(bucket_id,name) values ('recipe-images',$1)",[ids.owner+"/new.png"]);
await assert.rejects(db.query("insert into storage.objects(bucket_id,name) values ('recipe-images',$1)",[ids.other+"/new.png"]),/row-level security/i);
await assert.rejects(db.query("update storage.objects set name=$1 where name=$2",[ids.other+"/moved.png",ids.owner+"/new.png"]),/row-level security/i);
assert.equal((await db.query("delete from storage.objects where name=$1 returning id",[ids.other+"/recipe.png"])).rows.length,0);
assert.equal((await db.query("delete from storage.objects where name=$1 returning id",[ids.owner+"/new.png"])).rows.length,1);
console.log("PASS shared image writes constrained to owner folder; existing public read policy unchanged");
await db.exec("reset role"); await db.query("update public.subscriptions set recipe_limit=2 where user_id=$1",[ids.owner]);
await role("member"); await db.query("insert into public.recipes(user_id,payload) values ($1,'last recipe')",[ids.owner]);
await role("owner"); await assert.rejects(db.query("insert into public.recipes(user_id,payload) values ($1,'too many')",[ids.owner]),/recipe limit/i);
console.log("PASS owner and member consume one recipe allowance");
await db.exec("reset role");await db.query("update public.subscriptions set is_active=false where user_id=$1",[ids.owner]);await role("member");await visible("member");
await assert.rejects(db.query("insert into public.recipes(user_id,payload) values ($1,'lapsed')",[ids.owner]),/outside the active account scope/i);
await db.exec("reset role");await db.query("update public.subscriptions set is_active=true where user_id=$1",[ids.owner]);await role("member");await visible("owner");
await role("owner");await db.query("select public.household_leave_or_remove()");await role("member");await visible("member");
assert.equal(await scalar("select count(*) from public.recipes where user_id=$1",[ids.owner]),0);
console.log("PASS lapse, reactivation and member removal immediately change all shared table access without moving data");
await db.close();
