// No Supabase keys or mail delivery. Exercise the actual handler and DB functions together.
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { handleHouseholdInvite } from "../../functions/household-invite/handler.ts";
import { resolveContentOwner } from "../../../src/lib/content-scope.ts";

const read = path => readFile(new URL(path, import.meta.url), "utf8");
const html = await read("../../../index.html");
const capture = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m => m[1].includes("arm.household.invite"))?.[1];
assert.ok(capture);
const origin = "https://preview.example.test";
const db = new PGlite();
const owner = crypto.randomUUID(), member = crypto.randomUUID(), other = crypto.randomUUID();
const scalar = async (sql, args = []) => (await db.query(sql, args)).rows[0].value;
async function signIn(id) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec("set role authenticated");
}
try {
  await db.exec(await read("./identity.sql"));
  await db.exec(await read("../../migrations/20261222215502_household_access_foundation.sql"));
  await db.exec(await read("./resources.sql"));
  await db.exec(await read("../../migrations/20261223131059_household_shared_resources.sql"));
  for (const [id, name] of [[owner, "owner"], [member, "guest"], [other, "other"]]) {
    await db.query("insert into auth.users values ($1,$2,now())", [id, name+"@example.test"]);
    await db.query("insert into subscriptions values ($1,$2,100,true)", [id, id === owner ? "basic" : "free"]);
    await db.query("insert into profiles(user_id) values ($1)", [id]);
    await db.query("insert into billing_history(user_id,amount) values ($1,10)", [id]);
  }
  await db.query("insert into household_private.pilot_owners values ($1,'guest@example.test')", [owner]);
  await signIn(owner);
  let delivered;
  const response = await handleHouseholdInvite(new Request(origin, {
    method: "POST", headers: { Authorization: "Bearer fixture", Origin: origin },
    body: JSON.stringify({email: " Guest@Example.test "}),
  }), {
    appOrigin: origin, apiKey: "offline",
    authenticate: async authorization => {
      assert.equal(authorization, "Bearer fixture");
      return async email => ({data: await scalar("select household_create_invite($1) as value", [email]), error: null});
    },
    send: async (_, options) => { delivered = JSON.parse(options.body); return new Response("ok"); },
  });
  assert.deepEqual(await response.json(), {ok:true});
  assert.deepEqual(delivered.to, ["guest@example.test"]);
  const link = new URL(delivered.html.match(/href="([^"]+)"/)[1]);
  assert.equal(link.origin, origin);
  assert.equal(link.search, "");
  const store = new Map();
  let clean;
  runInNewContext(capture, {
    location: link, URLSearchParams, window: {},
    sessionStorage: { setItem: (k,v) => store.set(k,v), removeItem: k => store.delete(k) },
    history: { replaceState: (_, __, next) => { clean = next; } },
  }, { timeout: 1000 });
  assert.equal(clean, "/household/join");
  const token = store.get("arm.household.invite");
  assert.match(token, /^[a-f0-9]{64}$/);
  const accept = () => scalar("select household_accept_invite($1) as value", [token]);
  await signIn(other);
  await assert.rejects(accept(), /invalid or expired/i);
  await signIn(member);
  assert.equal(await accept(), owner);
  await assert.rejects(accept(), /invalid or expired/i);
  const state = () => scalar("select household_state() as value");
  assert.equal(resolveContentOwner(member, true, await state()), owner);
  for (const table of ["profiles","billing_history","subscriptions"]) {
    const rows = (await db.query("select user_id from "+table)).rows;
    assert.deepEqual(rows.map(row=>row.user_id), [member]);
  }
  await db.query("insert into grocery_items(user_id,payload) values ($1,'milk'), ($1,'eggs')", [owner]);
  await signIn(owner);
  assert.equal(await scalar("select count(*)::int as value from grocery_items"), 2);
  await db.exec("select household_leave_or_remove()");
  await signIn(member);
  assert.equal(resolveContentOwner(member, true, await state()), member);
  assert.equal(await scalar("select count(*)::int as value from grocery_items"), 0);
  await assert.rejects(db.query("insert into grocery_items(user_id,payload) values ($1,'late')", [owner]), /row-level security/i);
  console.log("PASS email → website token capture → verified join → shared groceries → removal and personal billing");
} finally { await db.close(); }
