// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  adjustGroceryItems, buildRecipeGroceryItems, combineGroceryItems, dateInZone,
  DEFAULT_VIEW, groceryKey, groceryWindow, isGroceryChecked, latestByKey, manualGroceryItem,
  needsBuying, readGroceryView, wantedKeys,
} from "../supabase/functions/_shared/live-grocery";
import { readLiveList, listRevision } from "../supabase/functions/mcp/live-list";

const now = new Date("2027-01-01T20:00:00Z");
const at = "2026-12-31T15:00:00Z";
const late = "2027-01-01T18:00:00Z";
const plan = (title: string, names: string[], created_at = at) => ({ created_at, recipe: { title, ingredients: names.map(name => ({ name, quantity: "1", unit: "each" })) } });

describe("shared live grocery calculation", () => {
  it("includes new meals and manual items but excludes bought, removed and owned ingredients", () => {
    const recipes = buildRecipeGroceryItems([plan("Dinner", ["Cilantro", "Garlic", "Chicken breast", "Dijon mustard", "Onion", "Carrots"]), plan("New meal", ["Garlic"], late)], [{ id: "1", name: "Dijon mustard" }]);
    const checked = latestByKey([{ key: groceryKey("Chicken breast"), at: late }, { key: groceryKey("Garlic"), at }]);
    const removed = latestByKey([{ key: groceryKey("Onion"), at: late }]);
    const combined = combineGroceryItems(recipes, [manualGroceryItem({ name: "Milk", quantity: "2", unit: "gallons" })], removed);
    const adjusted = adjustGroceryItems(combined, { [groceryKey("Carrots")]: { quantity: "3", unit: "lb" } }, {});
    const live = adjusted.filter(i => needsBuying(i, isGroceryChecked(i, checked), new Set()));
    expect(live.map(i => i.key).sort()).toEqual(["carrot", "cilantro", "garlic", "milk"].sort());
    expect(live.find(i => i.key === "carrot")).toMatchObject({ quantity: "3", unit: "lb" });
    expect(live.find(i => i.key === "garlic")).toMatchObject({ quantity: "2" });
  });
  it("allows a newer planned meal to restore a previously removed ingredient", () => {
    const recipes = buildRecipeGroceryItems([plan("New meal", ["Onion"], late)], []);
    expect(combineGroceryItems(recipes, [], latestByKey([{ key: "onion", at }]))).toHaveLength(1);
  });
  it("honors the shared Need it preference without modifying inventory and expires it", () => {
    const item = buildRecipeGroceryItems([plan("Dinner", ["Dijon mustard"])], [{ id: "1", name: "Dijon mustard" }])[0];
    const view = readGroceryView({ ...DEFAULT_VIEW, wanted: [{ key: item.key, at: late }, { key: "old", at: "2026-12-01T00:00:00Z" }] });
    const wanted = wantedKeys(view, now.getTime());
    expect(needsBuying(item, false, wanted)).toBe(true);
    expect(wanted.has("old")).toBe(false);
    expect(item.inInventory).toBe(true);
  });
  it("uses the current local date, rolling windows and explicit custom dates", () => {
    expect(dateInZone(new Date("2027-01-01T02:00:00Z"), "America/New_York")).toBe("2026-12-31");
    expect(groceryWindow(DEFAULT_VIEW, "2027-01-01")).toEqual({ start: "2027-01-01", end: null, label: "Jan 1 onward" });
    expect(groceryWindow({ ...DEFAULT_VIEW, range_id: "7" }, "2027-01-01").end).toBe("2027-01-07");
    expect(groceryWindow({ ...DEFAULT_VIEW, range_id: "custom", from: "2027-01-08", to: "2027-01-10" }, "2027-01-01").start).toBe("2027-01-08");
    expect(() => groceryWindow({ ...DEFAULT_VIEW, range_id: "custom" }, "2027-01-01")).toThrow(/dates/);
  });
});

// Fake PostgREST rows exercise the actual API reader (not the former saved-list query).
function database(rows: Record<string, Record<string, unknown>[]>, fail?: string) {
  const reads: string[] = [];
  const client = { from(table: string) {
    reads.push(table);
    let selected = [...(rows[table] ?? [])];
    const q = {
      select: () => q, order: () => q,
      eq: (key: string, value: unknown) => { selected = selected.filter(r => r[key] === value); return q; },
      gte: (key: string, value: string) => { selected = selected.filter(r => String(r[key]) >= value); return q; },
      lte: (key: string, value: string) => { selected = selected.filter(r => String(r[key]) <= value); return q; },
      in: (key: string, values: unknown[]) => { selected = selected.filter(r => values.includes(r[key])); return Promise.resolve(result(selected)); },
      range: (from: number, to: number) => Promise.resolve(result(selected.slice(from, to + 1))),
      single: () => Promise.resolve(result(selected[0] ?? null)),
    };
    const result = (data: unknown) => table === fail ? { data: null, error: { message: "database unavailable" } } : { data, error: null };
    return q;
  } };
  return { client: client as unknown as Parameters<typeof readLiveList>[0], reads };
}
const baseRows = () => ({
  profiles: [{ user_id: "user", preferred_store: "meijer", zip_code: "44319", timezone: "America/New_York", grocery_view: null }],
  meal_plans: [{ ...plan("Past meal", ["Baking powder"]), date: "2026-12-19" }, { ...plan("Upcoming meal", ["Cilantro", "Dijon mustard"]), date: "2027-01-03" }],
  grocery_items: [{ name: "Milk", quantity: "1", is_checked: false }, { name: "Butter", quantity: "1", is_checked: true }],
  inventory_items: [{ id: "pantry", name: "Dijon mustard" }],
  shopping_lists: [{ items: [{ name: "Wrong outdated item" }] }],
});

describe("live API reader", () => {
  it("never reads shopping snapshots and sees changes immediately", async () => {
    const rows = baseRows();
    const { client, reads } = database(rows);
    const first = await readLiveList(client, "user", undefined, now);
    expect(first.items.map(i => i.key).sort()).toEqual(["cilantro", "milk"]);
    expect(reads).not.toContain("shopping_lists");
    const before = await listRevision(first);
    rows.grocery_items[0].is_checked = true;
    rows.grocery_items.push({ name: "Apples", quantity: "2", is_checked: false });
    const next = await readLiveList(client, "user", undefined, now);
    expect(next.items.map(i => i.key).sort()).toEqual(["apple", "cilantro"]);
    expect(await listRevision(next)).not.toBe(before);
  });
  it("returns an explicit empty live list, not the old saved list", async () => {
    const rows = baseRows(); rows.meal_plans = []; rows.grocery_items = [];
    const { client } = database(rows);
    expect((await readLiveList(client, "user", undefined, now)).items).toEqual([]);
  });
  it("fails closed if a source query fails", async () => {
    const { client } = database(baseRows(), "grocery_checked_keys");
    await expect(readLiveList(client, "user", undefined, now)).rejects.toThrow("database unavailable");
  });
  it("paginates manual rows rather than silently truncating the list", async () => {
    const rows = baseRows(); rows.meal_plans = [];
    rows.grocery_items = Array.from({ length: 505 }, (_, i) => ({ name: `fixture${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + i % 26)}zz`, quantity: "1", is_checked: false }));
    const { client } = database(rows);
    expect((await readLiveList(client, "user", undefined, now)).items).toHaveLength(505);
  });
});
