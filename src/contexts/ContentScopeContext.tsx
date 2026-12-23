import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useHousehold } from "@/hooks/useHousehold";
import { HOUSEHOLD_ENABLED, type HouseholdState } from "@/lib/household";
import { contentCacheKey, isRetiredContentKey, requireContentOwner, resolveContentOwner } from "@/lib/content-scope";

type ContentScope = {
  ownerId: string | undefined;
  scopeKey: string;
  household: HouseholdState | undefined;
  pending: boolean;
  retry: () => void;
  requireOwner: () => string;
};

const Context = createContext<ContentScope | null>(null);

export function ContentScopeProvider({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const query = useHousehold();
  const cache = useQueryClient();
  const state = HOUSEHOLD_ENABLED && query.isSuccess ? query.data : undefined;
  const actorId = loading ? undefined : user?.id;
  const ownerId = resolveContentOwner(actorId, HOUSEHOLD_ENABLED, state);
  const scopeKey = contentCacheKey(actorId, ownerId);

  // No prior account/household rows can be reused under another identity or
  // scope. Dashboard also remounts on this key to discard local selection/forms.
  useEffect(() => {
    const predicate = (q: { queryKey: readonly unknown[] }) => isRetiredContentKey(q.queryKey, ownerId ? scopeKey : undefined);
    void cache.cancelQueries({ predicate });
    cache.removeQueries({ predicate });
    cache.removeQueries({ predicate: q => q.queryKey[0] === "household" && q.queryKey[1] !== actorId });
  }, [cache, scopeKey, ownerId, actorId]);

  return <Context.Provider value={{
    ownerId, scopeKey, household: state,
    pending: loading || (HOUSEHOLD_ENABLED && !!actorId && query.isPending),
    retry: () => { void query.refetch(); },
    requireOwner: () => requireContentOwner(ownerId),
  }}>{children}</Context.Provider>;
}

export function useContentScope() {
  const scope = useContext(Context);
  if (!scope) throw new Error("ContentScopeProvider is missing");
  return scope;
}
