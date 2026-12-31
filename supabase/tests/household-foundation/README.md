# Household sharing — staged foundation

**Do not merge/deploy this branch as a complete feature yet.** The draft includes the invitation and membership foundation, a gated web invitation UI, and a separate shared-content authorization migration. The feature flag remains off; neither migration has been applied to production.

## Product decisions
- One additional household member for an active Basic, Pro, or Unlimited subscription.
- Separate verified email/password sign-in (Google sign-in not necessary); owner pays.
- Invitation email expires after 48 hours, is single-use, and must match the verified email on the receiving account. Owners can remove members and members can leave.
- Household data remains owned by the paid account. No personal data migration or merging of independent accounts on joining. If a plan lapses, member access is suspended; existing personal records are not erased.
- Account identity, password, avatar, subscription payment details, account deletion and admin permissions remain personal. Member gets a household plan summary, not the owner's billing record. An independently paying member must contact support before joining.

## API contract
- `household_state()` returns role, owner ID, effective data owner ID, paid status, plan/recipe limit and owner-only invite/member status.
- `household_data_owner()` resolves the caller's effective data scope, never accepts an arbitrary user ID.
- `household_create_invite(email)` issues a token; `household-invite` Edge Function calls it as the verified caller and delivers the email with Resend. No new payment-provider credentials.
- `household_accept_invite(token)`, `household_cancel_invite()`, `household_leave_or_remove()` enforce membership server-side.

## Required before launch
1. Wire the web invite/accept UI (preserve the fragment across email confirmation without putting the token into analytics or logs). Add the owner/member views with owner-only purchase and management controls.
2. Update both web and KMP shared repositories to use effective data owner for recipes, meal plans, inventory, grocery lists/items/overrides, receipts, budget and shared preferences. Keep authentication identity and personal settings separate. Scope query/cache keys and clear shared cached data on leave/revocation.
3. Add explicit resource-specific RLS policies for shared content only, including insert and update checks, foreign-key ownership, storage and function authorization. Never share profile rows or billing, since profiles contain the private calendar feed token. Use a limited shared-preferences interface. Audit all Edge Functions/AI quotas, OAuth/MCP/extension and video/image imports for the caller vs data owner distinction. Enforce the household's recipe allowance for concurrent inserts.
4. Ensure RevenueCat purchases/restore, admin operations, account deletion, calendar feed and existing clients cannot act on the owner's personal account. Confirm downgrade/revocation semantics and old-client compatibility.
5. Test with owner, member, outsider, free/lapsed accounts across web, Android and iOS in a staging environment. Confirm cross-household queries and all billing actions remain denied to members. Recheck database advisors.
6. Verify existing paid entitlements, apply reviewed migrations and deploy the new function only after the join route and shared access policies are ready. Then invite the real member.

## Isolated SQL regression test
Run `npm ci && npm test` in this directory. It creates a temporary in-memory PostgreSQL-compatible database with mocked Supabase identity and baseline subscription RLS; it does not touch production. The second test file exercises a minimal fixture with the reviewed production policy names, shared table ownership, foreign keys, recipe allowance and storage paths. Neither fixture is a full Supabase staging project. Concurrent insert behavior, real PostgREST relationship resolution and storage API behavior require staging testing.

## Shared-resource authorization phase
- The allowlist includes recipes, meal plans, inventory items/deletion logs, grocery list items/lists/checks/deletions/overrides, receipt scans/items and shopping lists. Only the active effective owner is accessible through RLS. Member's previous content is retained and becomes visible again on leaving or lapse.
- Existing permissions are preserved for append-only inventory deletion logs and receipt scans (no update policy). Three composite foreign keys prevent references to other accounts' parent rows. The prior parent relationship names remain unchanged. The recipe allowance trigger uses a transaction lock per account to coordinate inserts under the normal READ COMMITTED isolation level.
- The existing public image read policy is unchanged; only image writes are scoped. Profiles (including private calendar token), billing, subscription and avatars are never made shared by the new policies.
- A read-only production schema preflight confirmed no cross-account reference mismatches. Recheck schema drift and constraints before deployment. Existing Edge Functions bypassing RLS through service role must be separately reviewed and updated. Do not apply the migration before data-scope and entitlement changes are ready in supported clients.

## Shared shopping preferences phase
The migration exposes just ZIP code, preferred store, grocery budget, household size and spending goal through invoker RPC wrappers. Private functions independently resolve caller scope, validate the requested expected owner and allowlisted patch keys, and leave personal profile data intact. The owner and active member can edit those five fields. If membership lapses or ends, old-scope calls fail and the former member's own preferences remain intact. Diet restrictions, meal times, email, avatar and calendar token are not shared. The feature remains gated and standalone paths retain direct personal-profile access. The third isolated test file verifies unauthorized access, private-field exclusion and update integrity, input validation, and stale-scope rejection. Real Supabase and mobile integration remain pending.

## Backend entitlement phase
- Image generation resolves the verified caller's household paid entitlement and effective recipe owner. Recipe reads, image uploads and row updates use the caller's session/RLS rather than service role; paid scope is checked again before every external call and before persistence.
- Video import reservations are still service-only, but use a database-side household resolution and retain the authenticated actor separately. The existing minute/day, concurrency and global budget rules remain intact. A fourth isolated fixture checks shared limits, actor recording, unauthorized callers, lapse/removal and global controls.
- Shopping MCP uses explicit effective-owner filters and allowlisted shopping defaults, while the shopper's email, name and diet restrictions remain personal. Calendar feed recipe lookup is restricted to the token holder's own rows; household calendar subscription support is not yet implemented.
- Run the focused web/Edge tests with `npx vitest run scripts/household-scope.test.ts scripts/video-extraction.test.ts` from the repo root. Other AI endpoints keep existing entitlements; no new quotas were created. The image/storage/MCP paths still need real Supabase integration tests.

## Pre-release verification

- Set the Edge Function secret `HOUSEHOLD_APP_ORIGIN` to the exact HTTPS origin of the matching website, with no path or credentials. Point it at the test site on staging. Missing or malformed configuration and mismatched browser origins prevent token creation. Do not deploy the function until the matching join page is available.
- In this directory, use Node 24 and run `npm ci --ignore-scripts`, `npm test`, and `node test-invite-flow.mjs`. The last test passes a simulated email through the invitation handler, the website's token capture script and the SQL functions. It verifies recipient matching, token reuse protection, a bulk grocery save, private billing and access removal. It never sends email.
- With Docker available, run `bash test-concurrency.sh`. It runs the migrations on synthetic fixtures inside a disposable network-isolated PostgreSQL 17 container and checks two real transactions racing for the last recipe slot. No connection string is used.
- With Docker, Node 24 and Supabase CLI 2.81.3 available, run `bash test-local-stack.sh` on a disposable runner with the local Supabase ports free. It uses a new temporary project, synthetic application tables, the actual household migrations, local password authentication, PostgREST and Storage. Only the mail provider is intercepted in the invitation handler. The runner stops the stack and removes local data on exit.
- Hosted email confirmation and delivery, real app data schema compatibility, native device sessions, third-party services and store transactions still need verification.

## Account-limited pilot

The private enrollment table starts empty. A database administrator can enroll one approved paid owner's Auth UUID with one approved lowercase, trimmed recipient address in `household_private.pilot_owners`. Keep real identifiers out of code, build settings and logs. Only the owner can issue a matching invitation. The recipient signs in independently and accepts it. The account card requires both the build flag and server enrollment. A disabled UI flag alone does not revoke access.

To end a pilot, delete its enrollment row. Foreign keys remove the pending invitation and membership, leaving recipes and account data intact. The next request uses personal access. A regular member removal leaves the approved pair eligible for re-invitation.

This restriction covers participation. The migrations also change shared table policies, constraints, recipe quotas and subscription grants for the database. Review existing clients and the hosted schema before applying them. Keep the release flags off until live deployment is approved.
