import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useContentScope } from "@/contexts/ContentScopeContext";
import { HOUSEHOLD_ENABLED } from "@/lib/household";

export function useRecipeLimit() {
  const { user } = useAuth();
  const { ownerId, scopeKey, household, requireOwner } = useContentScope();
  const counts = useQuery({
    queryKey: ["recipes", scopeKey, "count"],
    staleTime: 0, refetchOnWindowFocus: true,
    queryFn: async () => {
      const { count, error } = await supabase.from("recipes")
        .select("*", { count: "exact", head: true }).eq("user_id", requireOwner());
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!ownerId,
  });

  // Legacy solo accounts still read their personal subscription when the
  // rollout is off. When enabled, use the billing-safe household summary.
  const personal = useQuery({
    queryKey: ["subscription", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("subscriptions").select("*")
        .eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user && !HOUSEHOLD_ENABLED,
  });
  const subscription = HOUSEHOLD_ENABLED ? household : personal.data;
  const recipeCount = counts.data ?? 0;
  const limit = subscription?.recipe_limit ?? 25;
  const isUnlimited = limit < 0;
  const atLimit = !isUnlimited && recipeCount >= limit;
  const nearLimit = !isUnlimited && !atLimit && recipeCount >= limit * 0.8;
  const remaining = isUnlimited ? Infinity : Math.max(0, limit - recipeCount);
  const plan = subscription?.plan ?? "free";
  const canUpgrade = !HOUSEHOLD_ENABLED || household?.role === "owner";
  const ready = !!ownerId && counts.isSuccess && (HOUSEHOLD_ENABLED ? !!household : personal.isSuccess);

  return { recipeCount, limit, isUnlimited, atLimit, nearLimit, remaining, plan, canUpgrade, ready };
}
