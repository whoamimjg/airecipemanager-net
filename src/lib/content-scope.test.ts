import { describe, expect, it } from "vitest";
import { contentCacheKey, isRetiredContentKey, requireContentOwner, resolveContentOwner } from "./content-scope";
import type { HouseholdState } from "./household";

const member: HouseholdState = {
  role: "member", owner_id: "owner", data_owner_id: "owner", paid: true,
  plan: "pro", recipe_limit: 500, member_email: null, pending_email: null, invite_expires_at: null,
};

describe("household data scope", () => {
  it("preserves the existing account when the feature is off", () => expect(resolveContentOwner("me", false)).toBe("me"));
  it("fails closed when identity or verified household state is missing", () => {
    expect(resolveContentOwner(undefined, true, member)).toBeUndefined();
    expect(resolveContentOwner("member", true)).toBeUndefined();
    expect(() => requireContentOwner(undefined)).toThrow();
  });
  it("keeps an owner on their account and resolves a paid member to the owner", () => {
    expect(resolveContentOwner("owner", true, {...member, role: "owner"})).toBe("owner");
    expect(resolveContentOwner("member", true, member)).toBe("owner");
  });
  it("returns a lapsed member to their own data and rejects inconsistent state", () => {
    expect(resolveContentOwner("member", true, {...member, paid: false, data_owner_id: "member"})).toBe("member");
    expect(resolveContentOwner("member", true, {...member, paid: false})).toBeUndefined();
    expect(resolveContentOwner("member", true, {...member, data_owner_id: "stranger"})).toBeUndefined();
    expect(resolveContentOwner("member", true, {...member, role: "owner"})).toBeUndefined();
  });
  it("isolates cache keys by actor and effective owner, and retires keys on revocation", () => {
    const old = contentCacheKey("member", "owner");
    const next = contentCacheKey("member", "member");
    expect(old).not.toBe(next);
    expect(old).not.toBe(contentCacheKey("owner", "owner"));
    expect(isRetiredContentKey(["recipes", old], next)).toBe(true);
    expect(isRetiredContentKey(["recipes", next], next)).toBe(false);
    expect(isRetiredContentKey(["recipes", old], undefined)).toBe(true);
    expect(isRetiredContentKey(["profile", "member"], next)).toBe(false);
  });
});
