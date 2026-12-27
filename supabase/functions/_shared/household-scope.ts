// Resolve authorization from the verified caller's database session, never request input.
export type HouseholdScope = {
  actorId: string;
  ownerId: string;
  dataOwnerId: string;
  role: "owner" | "member";
  paid: boolean;
};

export function parseHouseholdScope(actorId: string, value: unknown): HouseholdScope {
  if (!actorId || !value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Household scope unavailable");
  }
  const v = value as Record<string, unknown>;
  const role = v.role;
  const ownerId = v.owner_id;
  const dataOwnerId = v.data_owner_id;
  const paid = v.paid;
  if ((role !== "owner" && role !== "member") ||
      typeof ownerId !== "string" || !ownerId ||
      typeof dataOwnerId !== "string" || !dataOwnerId ||
      typeof paid !== "boolean" ||
      (paid && (typeof v.plan !== "string" || !["basic", "pro", "unlimited"].includes(v.plan))) ||
      (role === "owner" ? ownerId !== actorId : ownerId === actorId) ||
      dataOwnerId !== (role === "member" && paid ? ownerId : actorId)) {
    throw new Error("Household scope unavailable");
  }
  return { actorId, ownerId, dataOwnerId, role, paid };
}

export async function resolveHouseholdScope(
  actorId: string,
  read: () => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<HouseholdScope> {
  const { data, error } = await read();
  if (error) throw new Error("Household scope unavailable");
  return parseHouseholdScope(actorId, data);
}
