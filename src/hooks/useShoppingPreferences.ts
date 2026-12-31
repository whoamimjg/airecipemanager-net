import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useContentScope } from "@/contexts/ContentScopeContext";
import { supabase } from "@/integrations/supabase/client";
import { HOUSEHOLD_ENABLED } from "@/lib/household";
import { EMPTY_SHOPPING_PREFERENCES, parseShoppingPreferences, type ShoppingPreferences } from "@/lib/shopping-preferences";

const COLUMNS = "zip_code,preferred_store,monthly_grocery_budget,household_size,grocery_goal";

export async function getShoppingPreferences(ownerId: string): Promise<ShoppingPreferences> {
  if (HOUSEHOLD_ENABLED) {
    const { data, error } = await supabase.rpc("household_preferences_get", { expected_owner: ownerId });
    if (error) throw error;
    return parseShoppingPreferences(data);
  }
  const { data, error } = await supabase.from("profiles").select(COLUMNS).eq("user_id", ownerId).maybeSingle();
  if (error) throw error;
  return data === null ? { ...EMPTY_SHOPPING_PREFERENCES } : parseShoppingPreferences(data);
}

export async function saveShoppingPreferences(ownerId: string, patch: Partial<ShoppingPreferences>): Promise<ShoppingPreferences> {
  // Do not send unrecognized keys, including when using the legacy solo path.
  if (Object.keys(patch).some(key => !Object.prototype.hasOwnProperty.call(EMPTY_SHOPPING_PREFERENCES, key))) throw new Error("Unsupported shopping preference");
  if (HOUSEHOLD_ENABLED) {
    const { data, error } = await supabase.rpc("household_preferences_update", { expected_owner: ownerId, patch });
    if (error) throw error;
    return parseShoppingPreferences(data);
  }
  const { data, error } = await supabase.from("profiles").update(patch).eq("user_id", ownerId).select(COLUMNS).single();
  if (error) throw error;
  return parseShoppingPreferences(data);
}

export function useShoppingPreferences() {
  const { ownerId, scopeKey, requireOwner } = useContentScope();
  return useQuery({
    queryKey: ["shopping-preferences", scopeKey],
    enabled: !!ownerId,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: HOUSEHOLD_ENABLED ? 30_000 : false,
    queryFn: () => getShoppingPreferences(requireOwner()),
  });
}

export function useSaveShoppingPreferences() {
  const { requireOwner } = useContentScope();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<ShoppingPreferences>) => saveShoppingPreferences(requireOwner(), patch),
    onSuccess: async () => {
      const jobs = [
        cache.invalidateQueries({ queryKey: ["shopping-preferences"] }),
        cache.invalidateQueries({ queryKey: ["budget"] }),
      ];
      if (!HOUSEHOLD_ENABLED) jobs.push(cache.invalidateQueries({ queryKey: ["profile"] }));
      await Promise.all(jobs);
    },
  });
}
