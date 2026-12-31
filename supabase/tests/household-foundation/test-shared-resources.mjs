import {PGlite} from "@electric-sql/pglite";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
const ids = {owner:"00000000-0000-0000-0000-000000000001", member:"00000000-0000-0000-0000-000000000002", other:"00000000-0000-0000-0000-000000000003", free:"00000000-0000-0000-0000-000000000004", unverified:"00000000-0000-0000-0000-000000000005"};
await db.exec(await fs.readFile(new URL("./identity.sql", import.meta.url), "utf8"));
for(const [name,id] of Object.entries(ids)){
 await db.query("insert into auth.users values ($1,$2,$3)",[id,name+"@example.test",name==="unverified"?null:new Date()]);
 await db.query("insert into public.subscriptions values ($1,$2,$3,true)",[id,name==="owner"?"pro":"free",name==="owner"?500:25]);
}
await db.exec(await fs.readFile(new URL("../../migrations/20261222215502_household_access_foundation.sql", import.meta.url),"utf8"));
await db.query("insert into household_private.pilot_owners values ($1,'member@example.test')",[ids.owner]);
async function role(name,role="authenticated"){await db.exec("reset role");await db.query("select set_config('request.jwt.claim.sub',$1,false)",[name?ids[name]:""]);await db.exec("set role "+role);}
async function scalar(sql,params=[]){const r=await db.query(sql,params);return Object.values(r.rows[0])[0]}

const tables = ["recipes","meal_plans","inventory_items","inventory_deletions","grocery_items","grocery_lists","grocery_list_items","grocery_checked_keys","grocery_deleted_keys","grocery_overrides","receipt_scans","receipt_items","shopping_lists"];
const links = { meal_plans: ["recipes", "recipe_id"], grocery_list_items: ["grocery_lists", "list_id"], receipt_items: ["receipt_scans", "receipt_id"] };
await db.exec(await fs.readFile(new URL("./resources.sql", import.meta.url), "utf8"));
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
