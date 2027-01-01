import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  adjustGroceryItems, buildRecipeGroceryItems, CHECK_TTL_DAYS, combineGroceryItems,
  dateInZone, groceryWindow, isGroceryChecked, latestByKey, manualGroceryItem, needsBuying,
  readGroceryView, wantedKeys, type MealPlan, type Inventory, type ManualItem, type GroceryOverride,
} from "../_shared/live-grocery.ts";

// PostgREST limits a response to 1,000 rows by default. Never silently shop a
// truncated list. Stable ordering also makes the preview revision reproducible.
const PAGE = 500;
async function readAll<T>(query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error || !Array.isArray(data)) throw new Error(error?.message ?? "Couldn't read the live grocery list");
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

type Profile = {
  display_name: string | null; preferred_store: string | null; zip_code: string | null;
  diet_restrictions: string[] | null; household_size: number | null;
  timezone: string | null; grocery_view: unknown;
};

/** Rebuild the same main list the web UI renders, under the caller's RLS. */
export async function readLiveList(supabase: SupabaseClient, userId: string, timezone?: string, now = new Date()) {
  const { data, error } = await supabase.from("profiles")
    .select("display_name, preferred_store, zip_code, diet_restrictions, household_size, timezone, grocery_view")
    .eq("user_id", userId).single();
  if (error || !data) throw new Error(error?.message ?? "Couldn't read your grocery list settings");
  const profile = data as Profile;
  const view = readGroceryView(profile.grocery_view);
  const zone = timezone || profile.timezone || "UTC";
  const window = groceryWindow(view, dateInZone(now, zone));
  const cutoff = new Date(now.getTime() - CHECK_TTL_DAYS * 86400_000).toISOString();
  const [plans, inventory, manual, checks, removals, overrides] = await Promise.all([
    readAll<MealPlan>((from, to) => {
      let query = supabase.from("meal_plans").select("created_at, recipe:recipes(id, title, ingredients)")
        .gte("date", window.start).order("date").order("id");
      if (window.end) query = query.lte("date", window.end);
      // PostgREST returns the many-to-one recipe relation as one object.
      return query.range(from, to) as unknown as PromiseLike<{ data: MealPlan[] | null; error: { message: string } | null }>;
    }),
    readAll<Inventory>((from, to) => supabase.from("inventory_items").select("id, name").order("id").range(from, to)),
    readAll<ManualItem>((from, to) => supabase.from("grocery_items").select("id, name, quantity, unit, category").eq("is_checked", false).order("id").range(from, to)),
    readAll<{ item_key: string; created_at: string }>((from, to) => supabase.from("grocery_checked_keys").select("item_key, created_at").gte("created_at", cutoff).order("id").range(from, to)),
    readAll<{ item_key: string; deleted_at: string }>((from, to) => supabase.from("grocery_deleted_keys").select("item_key, deleted_at").gte("deleted_at", cutoff).order("id").range(from, to)),
    readAll<GroceryOverride & { item_key: string }>((from, to) => supabase.from("grocery_overrides").select("item_key, quantity, unit, category").order("id").range(from, to)),
  ]);
  const checked = latestByKey(checks.map(r => ({ key: r.item_key, at: r.created_at })));
  const removed = latestByKey(removals.map(r => ({ key: r.item_key, at: r.deleted_at })));
  const combined = combineGroceryItems(buildRecipeGroceryItems(plans, inventory), manual.map(manualGroceryItem), removed);
  const aisles: Record<string, { aisle: string }> = Object.create(null);
  const keys = [...new Set(combined.map(i => i.key))];
  for (let i = 0; i < keys.length; i += 50) {
    const { data: rows, error } = await supabase.from("ingredient_aisles").select("item_key, aisle").in("item_key", keys.slice(i, i + 50));
    if (error) throw new Error(error.message);
    for (const row of rows ?? []) aisles[row.item_key] = row;
  }
  const overrideMap = Object.fromEntries(overrides.map(o => [o.item_key, o]));
  const wanted = wantedKeys(view, now.getTime());
  const items = adjustGroceryItems(combined, overrideMap, aisles)
    .filter(item => needsBuying(item, isGroceryChecked(item, checked), wanted))
    .map(({ key, name, quantity, unit, category, note, recipes }) => ({ key, name, quantity, unit, category, note, recipes }));
  return { items, profile, window };
}

/** Compare the actual items and shopping preferences, not a stale saved row ID. */
export async function listRevision(list: Awaited<ReturnType<typeof readLiveList>>): Promise<string> {
  const { items, window, profile } = list;
  const canonical = JSON.stringify({
    start: window.start, end: window.end, store: profile.preferred_store, zip: profile.zip_code,
    diet: [...(profile.diet_restrictions ?? [])].sort(),
    items: items.map(item => ({ ...item, recipes: [...item.recipes].sort() })).sort((a, b) => a.key.localeCompare(b.key)),
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
