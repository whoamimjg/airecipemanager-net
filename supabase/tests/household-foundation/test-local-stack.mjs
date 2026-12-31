import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { handleHouseholdInvite } from "../../functions/household-invite/handler.ts";

const cfg = JSON.parse(readFileSync(0, "utf8"));
const api = new URL(cfg.API_URL);
assert.ok(api.protocol === "http:" && ["localhost", "127.0.0.1"].includes(api.hostname));
const service = cfg.SERVICE_ROLE_KEY, anon = cfg.ANON_KEY;
assert.ok(service && anon);
async function call(path, access, method = "GET", body, denied = false) {
  const file = body instanceof Uint8Array;
  const res = await fetch(api.origin + path, {
    method, redirect: "error",
    headers: {
      apikey: access === service ? service : anon,
      Authorization: "Bearer " + access,
      "Content-Type": file ? "image/png" : "application/json",
    },
    body: file ? body : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  const label = [method, path.split("?")[0], res.status, data?.code].join(" ");
  if (denied) {
    assert.ok([400,401,403].includes(res.status), "Expected denial " + label);
    if (file) assert.equal(String(data?.statusCode ?? res.status), "403", label);
    return;
  }
  assert.ok(res.ok, label);
  return data;
}
const post = (path, session, body, denied) => call(path, session, "POST", body, denied);
const rpc = (session, name, body = {}, denied) => post("/rest/v1/rpc/household_" + name, session, body, denied);
async function login(name, plan) {
  const email = name + "@example.test", password = crypto.randomUUID() + "!Az9";
  await post("/auth/v1/admin/users", service, {email, password, email_confirm:true});
  const session = await post("/auth/v1/token?grant_type=password", anon, {email, password});
  const user_id = session.user.id;
  await post("/rest/v1/subscriptions", service, {user_id, plan, recipe_limit:50, is_active:true});
  await post("/rest/v1/profiles", service, {user_id, zip_code:"12345"});
  await post("/rest/v1/billing_history", service, {user_id, amount:10});
  return {id:user_id, email, jwt:session.access_token};
}
const owner = await login("owner", "pro"), member = await login("guest", "free"), other = await login("other", "basic");
console.log("PASS independent, confirmed password logins");
assert.equal((await rpc(owner.jwt, "state")).pilot_enabled, true);
assert.equal((await rpc(other.jwt, "state")).pilot_enabled, false);
await rpc(other.jwt, "create_invite", {invite_email:member.email}, true);
await rpc(owner.jwt, "create_invite", {invite_email:other.email}, true);
console.log("PASS invitation restricted to approved owner and email");
const site = "https://preview.example.test";
let invitation;
const result = await handleHouseholdInvite(new Request(site, {
  method:"POST", headers:{Origin:site, Authorization:"Bearer " + owner.jwt},
  body:JSON.stringify({email:member.email}),
}), {
  appOrigin:site, apiKey:"local-only",
  authenticate:async header => {
    const session = header.slice(7);
    assert.equal((await call("/auth/v1/user", session)).id, owner.id);
    return async email => ({data:await rpc(session, "create_invite", {invite_email:email}), error:null});
  },
  send:async (_, options) => {
    const mail = JSON.parse(options.body);
    assert.deepEqual(mail.to, [member.email]);
    invitation = mail.text.match(/#invite=([a-f0-9]{64})/)?.[1];
    return new Response("ok");
  },
});
assert.equal(result.status, 200);
assert.ok(invitation);
const accept = (session, denied) => rpc(session, "accept_invite", {invite_token:invitation}, denied);
await accept(other.jwt, true);
assert.equal(await accept(member.jwt), owner.id);
await accept(member.jwt, true);
assert.equal((await rpc(member.jwt, "state")).data_owner_id, owner.id);
for (const table of ["billing_history", "profiles", "subscriptions"]) {
  assert.deepEqual(await call("/rest/v1/" + table + "?select=user_id", member.jwt), [{user_id:member.id}]);
}
console.log("PASS bound invitation, no replay and private account records");
const groceries = "/rest/v1/grocery_items";
const count = async session => (await call(groceries + "?select=id", session)).length;
await post(groceries, member.jwt, ["milk","eggs"].map(payload => ({user_id:owner.id,payload})));
assert.equal(await count(owner.jwt), 2);
assert.equal(await count(other.jwt), 0);
const recipe_id = crypto.randomUUID();
await post("/rest/v1/recipes", member.jwt, {id:recipe_id,user_id:owner.id,payload:"fixture"});
await post("/rest/v1/meal_plans", member.jwt, {user_id:owner.id,recipe_id});
assert.deepEqual(await call("/rest/v1/meal_plans?select=recipes(payload)", owner.jwt), [{recipes:{payload:"fixture"}}]);
const expected = {expected_owner:owner.id};
const prefs = await rpc(member.jwt, "preferences_update", {...expected,patch:{zip_code:"01234"}});
assert.equal(prefs.zip_code, "01234");
assert.equal("calendar_token" in prefs, false);
console.log("PASS shared grocery batch, meal plan relation and scoped preferences");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
const upload = (session, denied) => post("/storage/v1/object/recipe-images/" + owner.id + "/" + crypto.randomUUID() + ".png", session, png, denied);
await upload(member.jwt);
await upload(other.jwt, true);
const active = is_active => call("/rest/v1/subscriptions?user_id=eq." + owner.id, service, "PATCH", {is_active});
await active(false);
assert.equal(await count(member.jwt), 0);
await upload(member.jwt, true);
await active(true);
assert.equal(await count(member.jwt), 2);
await rpc(owner.jwt, "leave_or_remove");
assert.equal(await count(member.jwt), 0);
assert.equal(await count(owner.jwt), 2);
await post(groceries, member.jwt, {user_id:owner.id, payload:"late"}, true);
await upload(member.jwt, true);
await rpc(member.jwt, "preferences_get", expected, true);
console.log("PASS Storage restrictions, lapse, renewal and revocation with existing sessions");
