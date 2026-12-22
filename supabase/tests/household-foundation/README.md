# Household sharing — staged foundation

**Do not merge/deploy this branch as a complete feature yet.** The invitation and membership foundation is intentionally separated from shared-data authorization and client rollout. No existing content policies are broadened, and the join URL is not wired until the application integration is ready.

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
Run `npm ci && npm test` in this directory. It creates a temporary in-memory PostgreSQL-compatible database with mocked Supabase identity and baseline subscription RLS; it does not touch production. This is a foundation test, not a complete integration test.
