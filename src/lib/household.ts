export const HOUSEHOLD_ENABLED = import.meta.env.VITE_HOUSEHOLD_SHARING_ENABLED === "true";
export const HOUSEHOLD_JOIN_PATH = "/household/join";
export const HOUSEHOLD_INVITE_KEY = "arm.household.invite";

export type HouseholdState = {
  role: "owner" | "member";
  owner_id: string;
  data_owner_id: string;
  paid: boolean;
  plan: string;
  recipe_limit: number;
  member_email: string | null;
  pending_email: string | null;
  invite_expires_at: string | null;
};

export function parseHouseholdState(value: unknown): HouseholdState {
  if (!value || typeof value !== "object") throw new Error("Invalid household response");
  const s = value as Record<string, unknown>;
  const nullableString = (v: unknown) => v === null || typeof v === "string";
  if ((s.role !== "owner" && s.role !== "member") ||
      typeof s.owner_id !== "string" || typeof s.data_owner_id !== "string" ||
      typeof s.paid !== "boolean" || typeof s.plan !== "string" ||
      typeof s.recipe_limit !== "number" ||
      !nullableString(s.member_email) || !nullableString(s.pending_email) ||
      !nullableString(s.invite_expires_at)) throw new Error("Invalid household response");
  return value as HouseholdState;
}

export function mayManageHouseholdBilling(enabled: boolean, state?: HouseholdState): boolean {
  return !enabled || state?.role === "owner";
}

export function readHouseholdInvite(): string | null {
  try {
    const token = sessionStorage.getItem(HOUSEHOLD_INVITE_KEY);
    return token && /^[0-9a-f]{64}$/.test(token) ? token : null;
  } catch {
    return null;
  }
}

export function clearHouseholdInvite() {
  try { sessionStorage.removeItem(HOUSEHOLD_INVITE_KEY); } catch { /* storage unavailable */ }
}
