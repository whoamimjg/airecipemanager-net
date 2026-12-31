import type { HouseholdState } from "./household";

export const CONTENT_CACHE_PREFIX = "arm-content:";

// Never fall back to the signed-in ID while a household lookup is unresolved.
export function resolveContentOwner(actorId: string | undefined, enabled: boolean, state?: HouseholdState): string | undefined {
  if (!actorId) return undefined;
  if (!enabled) return actorId;
  if (!state) return undefined;
  if (state.role === "owner") {
    return state.owner_id === actorId && state.data_owner_id === actorId ? actorId : undefined;
  }
  if (state.owner_id === actorId) return undefined;
  const expected = state.paid ? state.owner_id : actorId;
  return state.data_owner_id === expected ? expected : undefined;
}

export function contentCacheKey(actorId: string | undefined, ownerId: string | undefined): string {
  return CONTENT_CACHE_PREFIX + (actorId ?? "signed-out") + ":" + (ownerId ?? "unavailable");
}

export function requireContentOwner(ownerId: string | undefined): string {
  if (!ownerId) throw new Error("Household data access is unavailable. Please try again.");
  return ownerId;
}

export function isRetiredContentKey(queryKey: readonly unknown[], currentKey: string | undefined): boolean {
  const key = queryKey[1];
  return typeof key === "string" && key.startsWith(CONTENT_CACHE_PREFIX) && key !== currentKey;
}
