import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { cleanIngredientName } from "@/lib/ingredient-match";
import { resolveAisle } from "@/lib/grocery-aisles";

export const foodKey = (name: string) => cleanIngredientName(name) || name.trim().toLowerCase();
type Entry = { name: string; key?: string; category?: string | null };
type Lookup = Record<string, { aisle: string; icon?: string | null }>;
const empty: Lookup = Object.create(null);

export function useAisles(items: Entry[]) {
  const keys = [...new Set(items.map(i => i.key || foodKey(i.name)))].filter(Boolean).sort();
  return useQuery({
    queryKey: ["grocery-aisles", keys],
    enabled: !!keys.length,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const result: Lookup = Object.create(null);
      for (let i = 0; i < keys.length; i += 50) {
        const batch = keys.slice(i, i + 50);
        const { data } = await supabase.from("ingredient_aisles").select("item_key,aisle,icon").in("item_key", batch);
        for (const row of data ?? []) result[row.item_key] = row;
      }
      return result;
    },
  }).data ?? empty;
}

// Only unresolved food names need the existing categorization service.
export function useCategories(items: Entry[]) {
  const learned = useAisles(items);
  const unknown = [...new Set(items.filter(i =>
    resolveAisle(i.name, i.category, learned[i.key || foodKey(i.name)]?.aisle) === "Other"
  ).map(i => i.key || foodKey(i.name)))].filter(Boolean).sort();
  const { data } = useQuery({
    queryKey: ["grocery-missing-aisles", unknown],
    enabled: learned !== empty && unknown.length > 0,
    staleTime: 30 * 60_000,
    retry: false,
    queryFn: async () => {
      const result: Lookup = Object.create(null);
      for (let i = 0; i < unknown.length; i += 50) {
        const ingredients = unknown.slice(i, i + 50);
        const { data } = await supabase.functions.invoke("categorize-ingredients", { body: { ingredients } });
        for (const key of ingredients) {
          const aisle = data?.categories?.[key];
          if (typeof aisle === "string") result[key] = { aisle };
        }
      }
      return result;
    },
  });
  return data ? { ...learned, ...data } : learned;
}
