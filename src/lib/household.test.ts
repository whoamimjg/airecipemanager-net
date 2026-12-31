// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { clearHouseholdInvite, HOUSEHOLD_INVITE_KEY, mayManageHouseholdBilling, parseHouseholdState, readHouseholdInvite } from "./household";

const response = {
  role: "owner", owner_id: "owner", data_owner_id: "owner", paid: true,
  plan: "basic", recipe_limit: 100, member_email: null, pending_email: null,
  invite_expires_at: null,
};

describe("household state and billing", () => {
  it("accepts a complete owner response", () => {
    expect(parseHouseholdState(response).role).toBe("owner");
  });
  it("only recognizes an explicit boolean pilot enrollment", () => {
    expect(parseHouseholdState(response).pilot_enabled).toBeUndefined();
    expect(parseHouseholdState({ ...response, pilot_enabled: true }).pilot_enabled).toBe(true);
    expect(() => parseHouseholdState({ ...response, pilot_enabled: "false" })).toThrow();
  });
  it("fails closed on absent or malformed state", () => {
    expect(() => parseHouseholdState(null)).toThrow();
    expect(() => parseHouseholdState({ ...response, role: "admin" })).toThrow();
    expect(() => parseHouseholdState({ ...response, paid: "true" })).toThrow();
    expect(mayManageHouseholdBilling(true, undefined)).toBe(false);
  });
  it("allows owner billing even on the free plan", () => {
    expect(mayManageHouseholdBilling(true, parseHouseholdState({ ...response, paid: false, plan: "free" }))).toBe(true);
  });
  it("rejects incomplete identities, unrecognized paid plans and private fields on member responses", () => {
    for (const patch of [
      { owner_id: " " }, { data_owner_id: "" }, { plan: "free" }, { plan: "unknown" },
      { recipe_limit: NaN }, { role: "member", pending_email: "other@example.test" },
      { role: "member", member_email: "guest@example.test" }, { role: "member", invite_expires_at: "today" },
    ]) expect(() => parseHouseholdState({ ...response, ...patch })).toThrow();
  });
  it("disallows member billing whether active or lapsed", () => {
    for (const paid of [true, false]) {
      expect(mayManageHouseholdBilling(true, parseHouseholdState({ ...response, role: "member", paid }))).toBe(false);
    }
  });
  it("preserves current billing behavior when rollout is disabled", () => {
    expect(mayManageHouseholdBilling(false)).toBe(true);
  });
});

describe("invitation token storage", () => {
  beforeEach(() => sessionStorage.clear());
  it("does not accept missing or malformed tokens", () => {
    expect(readHouseholdInvite()).toBeNull();
    sessionStorage.setItem(HOUSEHOLD_INVITE_KEY, "bad-token");
    expect(readHouseholdInvite()).toBeNull();
  });
  it("accepts valid tokens and clears them after acceptance", () => {
    const token = "a".repeat(64);
    sessionStorage.setItem(HOUSEHOLD_INVITE_KEY, token);
    expect(readHouseholdInvite()).toBe(token);
    clearHouseholdInvite();
    expect(readHouseholdInvite()).toBeNull();
  });
});
