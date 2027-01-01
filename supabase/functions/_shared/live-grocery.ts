// Shared main-grocery-list calculation. Both the web list and the authenticated
// shopping API use these exact rules; no shopping snapshot is a source of items.
import { cleanIngredientName, detectPurchaseUnit, formatAmount, ingredientNote, parseAmount, resolveIngredients } from "./ingredient-match.ts";
import { canonicalCategory, resolveAisle } from "./grocery-aisles.ts";

export interface GroceryItem {
  /**
   * Canonical dedup key — the cleaned, singular food name, identical to the key
   * the iOS/Android apps use. Everything persisted (ticks, removals, category
   * overrides) is keyed on THIS, not on the display name: the display name keeps
   * the plural the recipe used ("Bagels"), so keying on it wrote `bagels` where
   * the apps looked for `bagel` and neither side saw the other's changes.
   */
  key: string;
  name: string;
  quantity: string;
  unit: string;
  category: string;
  recipes: string[];
  inInventory: boolean;
  /** Prep detail from the recipe ("grated", "cooked and crumbled"). */
  note: string;
  /** ISO time of the newest meal-plan entry requiring this item; "" for manual rows. */
  plannedAt: string;
}

/**
 * How long a tick on the shopping list stays meaningful. Long enough that a
 * trip survives a refresh or a phone-to-laptop switch, short enough that last
 * week's shop can't hide this week's ingredients.
 */
export const CHECK_TTL_DAYS = 7;

export type MealPlan = { created_at?: string | null; recipe?: { title: string; ingredients: unknown } | null };
export type Inventory = { id: string; name: string };
export type ManualItem = { name: string; quantity?: string | null; unit?: string | null; category?: string | null; id?: string };
export type ManualGroceryItem = { name: string; quantity: string; unit: string; category: string; recipes: string[]; inInventory: boolean; dbId?: string };
export type GroceryOverride = { quantity?: string | null; unit?: string | null; category?: string | null };
export const groceryKey = (name: string) => cleanIngredientName(name) || name.trim().toLowerCase();
export const manualGroceryItem = (item: ManualItem): ManualGroceryItem => ({
  name: item.name, quantity: item.quantity || "1", unit: item.unit || "", category: item.category || "Other",
  recipes: ["Manual"], inInventory: false, dbId: item.id,
});

export function isGroceryRemoved(key: string, plannedAt: string, removed: ReadonlyMap<string, string>, hidden: ReadonlySet<string> = new Set()): boolean {
  if (hidden.has(key)) return true;
  const stamp = removed.get(key);
  return !!stamp && (!plannedAt || stamp >= plannedAt);
}

export function isGroceryChecked(item: Pick<GroceryItem, "key" | "plannedAt">, checked: ReadonlyMap<string, string>): boolean {
  const stamp = checked.get(item.key);
  return stamp !== undefined && (!stamp || !item.plannedAt || stamp >= item.plannedAt);
}

export function latestByKey(rows: { key: string; at: string }[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const { key, at } of rows) if (!map.has(key) || at > map.get(key)!) map.set(key, at);
  return map;
}

export function buildRecipeGroceryItems(mealPlans: MealPlan[], inventory: Inventory[]): GroceryItem[] {
    const contributors: { raw: string; recipeTitle: string; quantity: string; unit: string; plannedAt: string }[] = [];

    mealPlans.forEach(mp => {
      const recipe = mp.recipe;
      if (!recipe?.ingredients || !Array.isArray(recipe.ingredients)) return;

      recipe.ingredients.forEach((ing: unknown) => {
        const obj = ing && typeof ing === "object" ? ing as Record<string, unknown> : null;
        const raw = (typeof ing === "string" ? ing : String(obj?.name ?? "")).trim();
        if (!raw) return;
        contributors.push({
          raw,
          plannedAt: String(mp.created_at ?? ""),
          recipeTitle: recipe.title,
          quantity: obj ? String(obj.quantity ?? obj.amount ?? "") : "",
          // Fall back to the unit you'd buy in ("1 head of cabbage") when the
          // recipe gave none, so the row says how much to pick up.
          unit:
            (obj ? String(obj.unit ?? "") : "") ||
            detectPurchaseUnit(raw),
        });
      });
    });

    const resolved = resolveIngredients(contributors.map(c => c.raw), inventory as { id: string; name: string }[]);

    return resolved.map<GroceryItem>(entry => {
      const mine = contributors.filter(c => entry.sources.includes(c.raw));

      // Total per unit, never across units. Meatloaf asks for Worcestershire
      // twice — 1 tsp and 1 Tbsp — which used to be added together and labelled
      // with whichever unit happened to come first ("2 tsp").
      const byUnit = new Map<string, number>();
      mine.forEach(c => {
        const n = parseAmount(c.quantity);
        if (n === null) return;
        const u = c.unit.trim();
        byUnit.set(u, (byUnit.get(u) ?? 0) + n);
      });
      const measured = Array.from(byUnit.entries());
      // One unit renders as a plain quantity; mixed units keep their own totals
      // ("1 tsp + 1 Tbsp") rather than being silently combined.
      const quantityText =
        measured.length === 1
          ? formatAmount(measured[0][1])
          : measured.map(([u, n]) => `${formatAmount(n)}${u ? ` ${u}` : ""}`).join(" + ");
      const unitText = measured.length === 1 ? measured[0][0] : "";

      // Keep the prep wording the recipe used, without letting it into the name.
      const notes = Array.from(
        new Set(mine.map(c => ingredientNote(c.raw)).filter(Boolean))
      );

      // The newest meal-plan entry needing this item. A tick made before this
      // was about a different shopping list and must not suppress the item now.
      const plannedAt = mine.map(c => c.plannedAt).filter(Boolean).sort().pop() ?? "";

      return {
        key: entry.key,
        name: entry.displayName,
        plannedAt,
        note: notes.join("; "),
        quantity: measured.length > 0 ? quantityText : "",
        unit: unitText,
        category: "Other",
        recipes: Array.from(new Set(mine.map(c => c.recipeTitle))),
        inInventory: entry.inInventory,
      };
    });
}

export function combineGroceryItems(groceryItems: GroceryItem[], dbManualItems: ManualGroceryItem[], removedAtByKey: ReadonlyMap<string, string>, sessionHidden: ReadonlySet<string> = new Set()): GroceryItem[] {
    const combined = groceryItems.filter(i => !isGroceryRemoved(i.key, i.plannedAt, removedAtByKey, sessionHidden)).map(i => ({ ...i, recipes: [...i.recipes] }));
    dbManualItems
      // A hand-added row is never hidden by a stored removal: removing one deletes
      // the row itself, so a surviving manual row is one the user wants. Applying
      // removals here made "Add Butter" silently vanish after butter had been
      // removed from a recipe list earlier in the week.
      .filter(m => !sessionHidden.has(groceryKey(m.name)))
      .forEach(manual => {
        const key = groceryKey(manual.name);
        const existing = combined.find(i => i.key === key);
        if (existing) {
          if (manual.category !== "Other") existing.category = manual.category;
          const mNum = parseFloat(manual.quantity);
          const eNum = parseFloat(existing.quantity);
          if (!isNaN(mNum) && mNum > 0) {
            existing.quantity = !isNaN(eNum) ? String(eNum + mNum) : String(mNum);
          }
          if (!existing.recipes.includes("Manual")) existing.recipes.push("Manual");
        } else {
          // Manually added rows carry no recipe prep note.
          combined.push({
            ...manual,
            key: groceryKey(manual.name),
            note: "",
            plannedAt: "",
          });
        }
      });
    return combined.sort((a, b) => {
      if (a.inInventory !== b.inInventory) return a.inInventory ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
}

export function adjustGroceryItems(items: GroceryItem[], overrides: Readonly<Record<string, GroceryOverride>>, aisles: Readonly<Record<string, { aisle: string }>>): GroceryItem[] {
  return items.map(item => {
    const o = overrides[item.key] ?? overrides[item.name.toLowerCase()];
    return { ...item, quantity: o?.quantity ?? item.quantity, unit: o?.unit ?? item.unit,
      category: canonicalCategory(o?.category ?? resolveAisle(item.name, item.category, aisles[item.key]?.aisle)) };
  });
}

export const needsBuying = (item: GroceryItem, checked: boolean, wanted: ReadonlySet<string>) => (!item.inInventory || wanted.has(item.key)) && !checked;

// The chosen window and explicit inventory overrides are view preferences, not
// saved item snapshots. They follow the account across the website and Chrome.
export type GroceryRangeId = "all" | "7" | "14" | "30" | "custom";
export type GroceryView = { range_id: GroceryRangeId; from: string | null; to: string | null; wanted: { key: string; at: string }[] };
export const DEFAULT_VIEW: GroceryView = { range_id: "all", from: null, to: null, wanted: [] };
const validDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export function readGroceryView(value: unknown): GroceryView {
  if (!value || typeof value !== "object") return { ...DEFAULT_VIEW, wanted: [] };
  const v = value as Partial<GroceryView>;
  const range_id = ["all", "7", "14", "30", "custom"].includes(String(v.range_id)) ? v.range_id! : "all";
  return {
    range_id, from: validDate(v.from) ? v.from : null, to: validDate(v.to) ? v.to : null,
    wanted: Array.isArray(v.wanted) ? v.wanted.filter(r => r && typeof r.key === "string" && typeof r.at === "string" && Number.isFinite(Date.parse(r.at))) : [],
  };
}
export function wantedKeys(view: GroceryView, now = Date.now()): Set<string> {
  return new Set(view.wanted.filter(r => Date.parse(r.at) >= now - CHECK_TTL_DAYS * 86400_000).map(r => r.key));
}
export function dateInZone(now: Date, timezone: string): string {
  // Use calendar parts rather than UTC midnight to match the user's local day.
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const part = (type: string) => parts.find(p => p.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function groceryWindow(view: GroceryView, today: string): { start: string; end: string | null; label: string } {
  let start = today;
  let end: string | null = null;
  if (view.range_id === "custom") {
    if (!view.from || (view.to && view.to < view.from)) throw new Error("Choose valid custom grocery list dates in AI Recipe Manager first.");
    start = view.from;
    end = view.to ?? start;
  } else if (view.range_id !== "all") {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + Number(view.range_id) - 1);
    end = date.toISOString().slice(0, 10);
  }
  const fmt = (date: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(`${date}T00:00:00Z`));
  return { start, end, label: end ? `${fmt(start)} – ${fmt(end)}` : `${fmt(start)} onward` };
}
