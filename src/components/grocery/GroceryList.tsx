import { renderGroceryPrint } from "@/lib/grocery-print";
import { STORE_CATEGORIES, canonicalCategory, aisleIcons } from "@/lib/grocery-aisles";
import { useCategories, foodKey } from "./useAisles";
import GroceryLists from "./GroceryLists";
import { useState, useMemo, useEffect } from "react";
import { addDays, format, parseISO, startOfDay } from "date-fns";
import { useGroceryView } from "./useGroceryView";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  ShoppingCart, Package, Check, AlertTriangle, Pencil, Plus, X, Trash2, Undo2, Printer, Share2, DollarSign, Loader2
} from "lucide-react";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { DateRange } from "react-day-picker";
import ShopMyListDialog from "@/components/grocery/ShopMyListDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { haptics } from "@/lib/native";
import { cleanIngredientName } from "@/lib/ingredient-match";
import { CHECK_TTL_DAYS, buildRecipeGroceryItems, combineGroceryItems, adjustGroceryItems, needsBuying, isGroceryChecked, isGroceryRemoved, latestByKey, wantedKeys, manualGroceryItem, type GroceryItem, type GroceryRangeId } from "../../../supabase/functions/_shared/live-grocery";

/** Known aisles in store order, then any other heading alphabetically, then Other. */
const orderGroups = (groups: Record<string, GroceryItem[]>): [string, GroceryItem[]][] => {
  const ordered: [string, GroceryItem[]][] = [];
  const left = { ...groups };
  STORE_CATEGORIES.forEach(cat => {
    if (cat !== "Other" && left[cat]?.length) {
      ordered.push([cat, left[cat]]);
      delete left[cat];
    }
  });
  Object.keys(left)
    .filter(c => c !== "Other")
    .sort()
    .forEach(c => ordered.push([c, left[c]]));
  if (left["Other"]?.length) ordered.push(["Other", left["Other"]]);
  return ordered;
};


const EMPTY_CHECKED: { key: string; checkedAt: string }[] = [];

const MainList = () => {
  const { user } = useAuth();
  const today = startOfDay(new Date());

  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set());
  // Temporary optimistic hides while a persisted removal is being written.
  // The timestamped removal in the database is the shared source of truth.
  const [sessionHidden, setSessionHidden] = useState<Set<string>>(new Set());
  // Inventory is advisory: an item the user has is shown under "Already in
  // Inventory" rather than dropped, and ticking it there forces it onto the buy
  // list at the full recipe amount without touching the inventory row.
  const { view, ready: viewReady, saving: viewSaving, error: viewError, save: saveView } = useGroceryView(user?.id);
  const wantAnyway = wantedKeys(view);
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [itemOverrides, setItemOverrides] = useState<Record<string, { quantity?: string; unit?: string; category?: string }>>({});

  // Store pricing
  type StoreId = "kroger" | "aldi" | "meijer" | "giant_eagle";
  const STORES: { id: StoreId; label: string }[] = [
    { id: "kroger", label: "Kroger" },
    { id: "aldi", label: "Aldi" },
    { id: "meijer", label: "Meijer" },
    { id: "giant_eagle", label: "Giant Eagle" },
  ];
  const [activeStore, setActiveStore] = useState<StoreId | null>(null);
  const [pricesByStore, setPricesByStore] = useState<Partial<Record<StoreId, Record<string, { price: number | null; productName: string | null; currency: string }>>>>({});
  const [loadingStore, setLoadingStore] = useState<StoreId | null>(null);


  // Load persisted overrides so edits survive refresh / re-login
  useQuery({
    queryKey: ["grocery-overrides", user?.id], staleTime: 0, refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("grocery_overrides")
        .select("item_key, quantity, unit, category");
      if (error) throw error;
      const map: Record<string, { quantity?: string; unit?: string; category?: string }> = {};
      (data || []).forEach((row: any) => {
        map[row.item_key] = {
          quantity: row.quantity ?? undefined,
          unit: row.unit ?? undefined,
          category: row.category ?? undefined,
        };
      });
      setItemOverrides(map);
      return data;
    },
    enabled: !!user,
  });
  const queryClient = useQueryClient();
  const [showAddForm, setShowAddForm] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [newItemQuantity, setNewItemQuantity] = useState("");
  const [newItemUnit, setNewItemUnit] = useState("");
  const [newItemCategory, setNewItemCategory] = useState("auto");

  // How far ahead to shop for. "All upcoming" is the default because it is what
  // the list has always done — narrowing it silently would make a planned meal
  // look like it had gone missing again.
  const RANGES = [
    { id: "7", label: "Next 7 days", days: 7 },
    { id: "14", label: "Next 14 days", days: 14 },
    { id: "30", label: "Next 30 days", days: 30 },
    { id: "all", label: "All upcoming", days: null as number | null },
    { id: "custom", label: "Custom range…", days: null as number | null },
  ];
  const rangeId = view.range_id;
  const customRange: DateRange | undefined = view.from ? { from: parseISO(view.from), to: view.to ? parseISO(view.to) : undefined } : undefined;
  const [customOpen, setCustomOpen] = useState(false);

  const range = RANGES.find(r => r.id === rangeId) ?? RANGES[3];
  const isCustom = rangeId === "custom";

  const rangeStart = isCustom && customRange?.from ? startOfDay(customRange.from) : today;
  const rangeEnd = isCustom
    ? (customRange?.to ? startOfDay(customRange.to) : customRange?.from ? startOfDay(customRange.from) : null)
    : range.days
      ? addDays(today, range.days - 1)
      : null;

  const queryStart = format(rangeStart, "yyyy-MM-dd");
  const queryEnd = rangeEnd ? format(rangeEnd, "yyyy-MM-dd") : null;

  const setRange = (id: string) => {
    if (id === "custom") setCustomOpen(true);
    saveView({ ...view, range_id: id as GroceryRangeId });
  };

  const applyCustomRange = (next: DateRange | undefined) => {
    saveView({ ...view, range_id: "custom", from: next?.from ? format(next.from, "yyyy-MM-dd") : null, to: next?.to ? format(next.to, "yyyy-MM-dd") : null });
    if (next?.from && next?.to) setCustomOpen(false);
  };

  // Fetch meal plans in range, with recipe details, in a single joined query.
  const { data: mealPlans = [] } = useQuery({
    queryKey: ["grocery-meal-plans", user?.id, queryStart, queryEnd],
    queryFn: async () => {
      let q = supabase
        .from("meal_plans")
        .select("*, recipe:recipes(id, title, ingredients)")
        .gte("date", queryStart).order("date").order("id");
      if (queryEnd) q = q.lte("date", queryEnd);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!user,
  });

  // Fetch inventory
  const { data: inventory = [] } = useQuery({
    queryKey: ["grocery-inventory", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("inventory_items")
        .select("id, name, quantity, unit").order("id");
      if (error) throw error;
      return data;
    },
    enabled: !!user,
  });

  // "Need it" used to delete the covering inventory row to force an ingredient
  // onto the buy list — destructive, and wrong now that inventory is advisory.
  // The account preference `wanted` records the user's override without touching inventory.

  // Build grocery list.
  //
  // Entries are keyed on the *cleaned* food name, not the raw ingredient line,
  // so "¼ cup granulated sugar" and "1 cup granulated sugar" collapse into one
  // "Sugar". When an inventory item covers the ingredient the entry takes that
  // item's name, which is what "Already in Inventory" renders — previously it
  // showed the raw line verbatim. See src/lib/ingredient-match.ts.
  const groceryItems = useMemo(() => {
    return buildRecipeGroceryItems(mealPlans, inventory);
  }, [mealPlans, inventory]);

  // Fetch manually added grocery items from database
  const { data: dbManualItems = [] } = useQuery({
    queryKey: ["manual-grocery-items", user?.id], staleTime: 0, refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("grocery_items")
        .select("*")
        .eq("is_checked", false).order("id");
      if (error) throw error;
      return (data || []).map(manualGroceryItem);
    },
    enabled: !!user,
  });

  const { data: dbCheckedManualItems = [] } = useQuery({
    queryKey: ["checked-grocery-items", user?.id], staleTime: 0, refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("grocery_items")
        .select("*")
        .eq("is_checked", true);
      if (error) throw error;
      return (data || []).map(manualGroceryItem);
    },
    enabled: !!user,
  });

  const addManualItemMutation = useMutation({
    mutationFn: async (item: { name: string; quantity: string; unit: string; category: string }) => {
      const { error } = await supabase.from("grocery_items").insert({
        user_id: user!.id,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        category: item.category,
      });
      if (error) throw error;
      // Adding something is an explicit "I want this", so it overrides an earlier
      // removal of the same food — including any recipe amounts that removal hid.
      const key = cleanIngredientName(item.name) || normalizeKey(item.name);
      await supabase.from("grocery_deleted_keys").delete().eq("user_id", user!.id).eq("item_key", key);
      setSessionHidden(prev => {
        if (!prev.has(key)) return prev;
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    },
    onError: () => toast({ title: "Could not update groceries", variant: "destructive" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["manual-grocery-items"] });
      queryClient.invalidateQueries({ queryKey: ["grocery-deleted-keys"] });
    },
  });

  // Persisted checked keys for recipe-derived items (so checks survive logout / refresh)
  const { data: dbCheckedKeys = EMPTY_CHECKED } = useQuery({
    queryKey: ["grocery-checked-keys", user?.id],
    queryFn: async () => {
      // Only recent checks count. These persist so a shopping trip survives a
      // refresh, but they were never cleared, so a tick from a previous trip
      // silently hid that ingredient the next time a recipe called for it —
      // the same disappearing act the deleted-keys blocklist used to cause.
      const cutoff = new Date(Date.now() - CHECK_TTL_DAYS * 86400_000).toISOString();
      const { data, error } = await supabase
        .from("grocery_checked_keys")
        .select("item_key, created_at")
        .gte("created_at", cutoff);
      if (error) throw error;
      return (data || []).map((r: any) => ({ key: r.item_key as string, checkedAt: String(r.created_at) }));
    },
    enabled: !!user,
  });

  const normalizeKey = (s: string) => s.trim().toLowerCase();
  // Removals last for this session only — see `sessionHidden`. The old
  // grocery_deleted_keys table and its "Deleted Items" panel are gone: a
  // permanent blocklist is the wrong model for a list rebuilt from meal plans.
  // Removals are shared, so clearing a row on the laptop clears it on the phone.
  // They are NOT a permanent blocklist: the same recency rule as ticks applies,
  // so planning a new meal brings the ingredient back.
  const { data: dbRemovedKeys = [] } = useQuery({
    queryKey: ["grocery-deleted-keys", user?.id],
    queryFn: async () => {
      const cutoff = new Date(Date.now() - CHECK_TTL_DAYS * 86400_000).toISOString();
      const { data, error } = await supabase
        .from("grocery_deleted_keys")
        .select("item_key, deleted_at")
        .gte("deleted_at", cutoff);
      if (error) throw error;
      return (data || []).map((r: any) => ({ key: r.item_key as string, removedAt: String(r.deleted_at) }));
    },
    enabled: !!user,
  });

  const removedAtByKey = useMemo(() => latestByKey(dbRemovedKeys.map(r => ({ key: r.key, at: r.removedAt }))), [dbRemovedKeys]);
  const isDeleted = (key: string, plannedAt = "") => isGroceryRemoved(key, plannedAt, removedAtByKey, sessionHidden);

  // Replace (not merge) when the database refetches so unchecks on other devices are visible.
  useEffect(() => {
    setCheckedItems(new Set(dbCheckedKeys.map(r => r.key)));
  }, [dbCheckedKeys]);

  const persistCheckKey = async (key: string, checked: boolean) => {
    if (!user) return;
    const { error } = checked
      ? await supabase.from("grocery_checked_keys").upsert({ user_id: user.id, item_key: key }, { onConflict: "user_id,item_key" })
      : await supabase.from("grocery_checked_keys").delete().eq("user_id", user.id).eq("item_key", key);
    if (error) throw error;
  };

  const checkManualItemMutation = useMutation({
    mutationFn: async ({ name, checked }: { name: string; checked: boolean }) => {
      const { error } = await supabase
        .from("grocery_items")
        .update({ is_checked: checked })
        .in("id", (checked ? dbManualItems : dbCheckedManualItems).filter(row => foodKey(row.name) === name).map(row => row.dbId));
      if (error) throw error;
    },
    onError: () => toast({ title: "Could not update groceries", variant: "destructive" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["manual-grocery-items"] });
      queryClient.invalidateQueries({ queryKey: ["checked-grocery-items"] });
    },
  });

  const deleteManualItemMutation = useMutation({
    mutationFn: async (name: string) => {
      const { error } = await supabase
        .from("grocery_items")
        .delete()
        .ilike("name", name);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["manual-grocery-items"] });
      queryClient.invalidateQueries({ queryKey: ["checked-grocery-items"] });
    },
  });

  const clearAllCheckedMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("grocery_items")
        .delete()
        .eq("user_id", user!.id)
        .eq("is_checked", true);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["manual-grocery-items"] });
      queryClient.invalidateQueries({ queryKey: ["checked-grocery-items"] });
    },
  });

  const clearAllChecked = async () => {
    const keysToClear = Array.from(checkedItems);
    setCheckedItems(new Set());
    clearAllCheckedMutation.mutate();
    if (user && keysToClear.length) {
      await supabase
        .from("grocery_checked_keys")
        .delete()
        .eq("user_id", user.id)
        .in("item_key", keysToClear);
      queryClient.invalidateQueries({ queryKey: ["grocery-checked-keys"] });
    }
  };

  // Combine recipe-derived items with manually added items, excluding anything the user deleted
  const allGroceryItems = useMemo(() => {
    return combineGroceryItems(groceryItems, dbManualItems, removedAtByKey, sessionHidden);
  }, [groceryItems, dbManualItems, sessionHidden, removedAtByKey]);

  const addManualItem = () => {
    const name = newItemName.trim();
    if (!name) return;
    addManualItemMutation.mutate({
      name,
      quantity: newItemQuantity || "1",
      unit: newItemUnit,
      category: newItemCategory === "auto" ? "Other" : newItemCategory,
    });
    haptics.light();
    setNewItemName("");
    setNewItemQuantity("");
    setNewItemUnit("");
    setNewItemCategory("auto");
    setShowAddForm(false);
  };

  // Persist both parts of a combined recipe/manual row. A future meal plan
  // after the removal timestamp can request the recipe ingredient again.
  const softDeleteItem = useMutation({
    mutationFn: async (item: GroceryItem) => {
      if (!user) return;
      const { error: checkError } = await supabase.from("grocery_checked_keys").delete().eq("user_id", user.id).eq("item_key", item.key);
      if (checkError) throw checkError;
      if (groceryItems.some(i => i.key === item.key)) {
        const { error } = await supabase.from("grocery_deleted_keys").upsert(
          { user_id: user.id, item_key: item.key, display_name: item.name, source: "recipe" },
          { onConflict: "user_id,item_key" },
        );
        if (error) throw error;
      }
      if (item.recipes.includes("Manual")) {
        const ids = [...dbManualItems, ...dbCheckedManualItems].filter(row => foodKey(row.name) === item.key).map(row => row.dbId).filter(Boolean);
        if (ids.length) {
          const { error } = await supabase.from("grocery_items").delete().eq("user_id", user.id).in("id", ids);
          if (error) throw error;
        }
      }
    },
    onError: () => toast({ title: "Couldn't remove grocery item", description: "Please try again.", variant: "destructive" }),
    onSettled: async (_data, _error, item) => {
      await Promise.all(["grocery-deleted-keys", "manual-grocery-items", "checked-grocery-items", "grocery-checked-keys"].map(key => queryClient.invalidateQueries({ queryKey: [key] })));
      setSessionHidden(prev => { const next = new Set(prev); next.delete(item.key); return next; });
    },
  });

  // Plan-to-Eat style undo: removals and inventory overrides only ever applied
  // to this list, so putting it back is just clearing them.
  const resetList = () => {
    haptics.light();
    setSessionHidden(new Set());
    saveView({ ...view, wanted: [] });
    if (user) {
      void supabase
        .from("grocery_deleted_keys")
        .delete()
        .eq("user_id", user.id)
        .then(() => queryClient.invalidateQueries({ queryKey: ["grocery-deleted-keys"] }));
    }
    toast({ title: "List reset", description: "Removed items are back." });
  };

  const removeItem = (item: GroceryItem) => {
    haptics.light();
    setSessionHidden(prev => new Set(prev).add(item.key));
    softDeleteItem.mutate(item);
    setCheckedItems(prev => {
      const next = new Set(prev);
      next.delete(item.key);
      return next;
    });
  };


  const updateOverride = (key: string, field: "quantity" | "unit" | "category", value: string) => {
    setItemOverrides(prev => {
      const merged = { ...(prev[key] || {}), [field]: value };
      // persist to DB (fire-and-forget)
      if (user) {
        void supabase
          .from("grocery_overrides")
          .upsert(
            {
              user_id: user.id,
              item_key: key,
              quantity: merged.quantity ?? null,
              unit: merged.unit ?? null,
              category: merged.category ?? null,
            },
            { onConflict: "user_id,item_key" }
          )
          .then(() => queryClient.invalidateQueries({ queryKey: ["grocery-overrides"] }));
      }
      return { ...prev, [key]: merged };
    });
  };

  // Apply overrides then group by store category in aisle order
  const aisles = useCategories(allGroceryItems);
  const adjustedItems = useMemo(() => adjustGroceryItems(allGroceryItems, itemOverrides, aisles), [allGroceryItems, itemOverrides, aisles]);

  const groupedItems = useMemo(() => {
    const groups: Record<string, GroceryItem[]> = Object.create(null);
    adjustedItems.forEach(item => {
      const cat = canonicalCategory(item.category);
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });
    return orderGroups(groups);
  }, [adjustedItems]);

  const toggleCheck = (name: string) => {
    const hasManual = dbManualItems.some(i => foodKey(i.name) === name);
    const hasCheckedManual = dbCheckedManualItems.some(i => foodKey(i.name) === name);
    const fromPlan = groceryItems.some(i => i.key === name);
    if (!fromPlan && (hasManual || hasCheckedManual)) {
      checkManualItemMutation.mutate({ name, checked: hasManual });
      return;
    }
    // Decide from what the user SEES, not from raw Set membership. A key can sit in
    // the Set while the row renders unticked (a stored tick older than the plan that
    // needs it), and toggling membership then "unticked" an item that looked unticked —
    // the click appeared to do nothing. This is also idempotent, so a click that reaches
    // both the checkbox and its row can't cancel itself out.
    const shown = adjustedItems.find(i => i.key === name);
    const willBeChecked = shown ? !isChecked(shown) : !checkedItems.has(name);
    setCheckedItems(prev => {
      const next = new Set(prev);
      if (willBeChecked) next.add(name); else next.delete(name);
      return next;
    });
    // Persist for recipe-derived items so checks survive logout / refresh
    if (willBeChecked ? hasManual : hasCheckedManual) {
      checkManualItemMutation.mutate({ name, checked: willBeChecked });
    }
    if (fromPlan) {
      void persistCheckKey(name, willBeChecked).catch(() => {
        toast({ title: "Could not update groceries", variant: "destructive" });
        setCheckedItems(prev => { const next = new Set(prev); if (willBeChecked) next.delete(name); else next.add(name); return next; });
      }).finally(() => queryClient.invalidateQueries({ queryKey: ["grocery-checked-keys"] }));
    }
  };

  // When each key was last ticked, so a tick can be compared against the plan
  // that needs it.
  const checkedAtByKey = useMemo(() => latestByKey(dbCheckedKeys.map(r => ({ key: r.key, at: r.checkedAt }))), [dbCheckedKeys]);
  const isChecked = (i: GroceryItem) => checkedItems.has(i.key) && isGroceryChecked(i, checkedAtByKey.has(i.key) ? checkedAtByKey : new Map([[i.key, ""]]));

  // An owned item the user has explicitly asked for moves onto the buy list at
  // the full recipe amount — we never subtract what's in the pantry.
  const wanted = (i: GroceryItem) => wantAnyway.has(i.key);
  const needToBuy = adjustedItems.filter(i => needsBuying(i, isChecked(i), wantAnyway));
  const alreadyHave = adjustedItems.filter(i => i.inInventory && !wanted(i));
  const allCheckedItems = [
    ...adjustedItems.filter(i => (!i.inInventory || wanted(i)) && isChecked(i)),
    ...dbCheckedManualItems
      .filter(mi => !sessionHidden.has(cleanIngredientName(mi.name) || normalizeKey(mi.name)))
      .filter(mi => {
        const k = cleanIngredientName(mi.name) || normalizeKey(mi.name);
        return !checkedItems.has(k) && !adjustedItems.some(ai => ai.key === k);
      })
      // Give manual rows the same canonical key so the rendered list is uniform.
      .map(mi => ({ ...mi, key: cleanIngredientName(mi.name) || normalizeKey(mi.name) })),
  ];
  const checkedCount = allCheckedItems.length;

  // Nothing removed ever disappears. A removed item is kept here, visible, with a
  // one-tap way back — the list must never hold something the user can't recover.
  // (A food that's also on the list by hand is already visible, so skip it here.)
  const visibleKeys = new Set(adjustedItems.map(i => i.key));
  const removedItems = groceryItems.filter(
    i => isDeleted(i.key, i.plannedAt) && !visibleKeys.has(i.key)
  );

  const restoreItem = (key: string) => {
    haptics.light();
    setSessionHidden(prev => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
    if (user) {
      void supabase
        .from("grocery_deleted_keys")
        .delete()
        .eq("user_id", user.id)
        .eq("item_key", key)
        .then(() => queryClient.invalidateQueries({ queryKey: ["grocery-deleted-keys"] }));
    }
  };
  const totalToBuy = needToBuy.length;

  // Build grouped "need to buy" items for print/share, preserving category headings.
  // Mirror the on-screen grouping: known store categories in aisle order, then any
  // extra categories (alphabetical), then a final "Other" bucket for unknowns.
  const buildShareGroups = () => {
    const groups: Record<string, GroceryItem[]> = Object.create(null);
    needToBuy.forEach(item => {
      const cat = canonicalCategory(item.category);
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push({ ...item, category: cat });
    });
    return orderGroups(groups);
  };

  const formatItemLine = (item: GroceryItem) => {
    const qty = [item.quantity, item.unit].filter(Boolean).join(" ").trim();
    return qty ? `${qty} ${item.name}` : item.name;
  };

  const buildShareText = () => {
    const groups = buildShareGroups();
    const header = `Grocery List (planned from ${format(today, "MMM d, yyyy")})\n`;
    if (groups.length === 0) return `${header}\nNo items to buy.`;
    const body = groups
      .map(([cat, items]) =>
        `\n${cat.toUpperCase()}\n${items.map(i => `  • ${formatItemLine(i)}`).join("\n")}`
      )
      .join("\n");
    return `${header}${body}`;
  };

  // Fetch user's ZIP code (used for store-specific pricing)
  const normalizeKeyLocal = (n: string) => n.trim().toLowerCase().replace(/\s+/g, " ");

  const fetchPricesForStore = async (storeId: StoreId) => {
    if (!user) return;
    // Always read the latest ZIP straight from the DB — avoids stale cache
    const { data: profileRow } = await supabase
      .from("profiles")
      .select("zip_code")
      .eq("user_id", user.id)
      .maybeSingle();
    const zip = ((profileRow as any)?.zip_code ?? "").toString().trim();
    if (!zip || !/^\d{5}$/.test(zip)) {
      toast({
        title: "Add your ZIP code",
        description: "Set a 5-digit ZIP in Account settings to fetch store prices.",
        variant: "destructive",
      });
      return;
    }
    if (needToBuy.length === 0) {
      setActiveStore(storeId);
      return;
    }
    setLoadingStore(storeId);
    setActiveStore(storeId);
    try {
      const items = needToBuy.map(i => ({ key: normalizeKeyLocal(i.name), name: i.name }));
      const { data, error } = await supabase.functions.invoke("fetch-grocery-prices", {
        body: { items, store: storeId, zip },
      });
      if (error) throw error;
      const prices = (data as any)?.prices ?? {};
      setPricesByStore(prev => ({ ...prev, [storeId]: prices }));
    } catch (e: any) {
      toast({
        title: "Couldn't fetch prices",
        description: e?.message ?? "Try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setLoadingStore(null);
    }
  };


  const getItemPrice = (itemName: string) => {
    if (!activeStore) return null;
    const map = pricesByStore[activeStore];
    if (!map) return null;
    return map[normalizeKeyLocal(itemName)] ?? null;
  };

  const handlePrint = () => {
    const groups = buildShareGroups().map(([category, items]) =>
      [category, items.map(formatItemLine)] as const
    );
    const win = window.open("", "_blank", "width=800,height=900");
    if (!win) return;
    win.opener = null;
    renderGroceryPrint(win.document, format(today, "MMM d, yyyy"), groups);
    win.setTimeout(() => {
      win.focus();
      win.print();
    }, 0);
  };

  // OS detection — used to tailor share options
  const detectOS = (): "ios" | "android" | "mac" | "windows" | "other" => {
    if (typeof navigator === "undefined") return "other";
    const ua = navigator.userAgent || "";
    const platform = (navigator as any).platform || "";
    const isIPad = /iPad/.test(ua) || (platform === "MacIntel" && (navigator as any).maxTouchPoints > 1);
    if (/iPhone|iPod/.test(ua) || isIPad) return "ios";
    if (/Android/.test(ua)) return "android";
    if (/Mac/i.test(platform)) return "mac";
    if (/Win/i.test(platform)) return "windows";
    return "other";
  };

  const shareViaEmail = () => {
    const subject = encodeURIComponent("Grocery List");
    const body = encodeURIComponent(buildShareText());
    // Use an anchor click so the OS default mail handler is invoked
    // (window.location.href / window.open can be intercepted by the browser
    // and routed to a web mail client like Gmail instead).
    const a = document.createElement("a");
    a.href = `mailto:?subject=${subject}&body=${body}`;
    a.rel = "noopener noreferrer";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const shareViaSMS = () => {
    const os = detectOS();
    const body = encodeURIComponent(buildShareText());
    // iOS uses `&`, Android uses `?` for the body param
    const sep = os === "ios" ? "&" : "?";
    window.location.href = `sms:${sep}body=${body}`;
  };

  const shareViaCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildShareText());
      toast({ title: "Copied to clipboard", description: "Grocery list ready to paste anywhere." });
    } catch {
      toast({ title: "Copy failed", description: "Could not access clipboard.", variant: "destructive" });
    }
  };

  const shareViaNative = async () => {
    try {
      await (navigator as any).share({ title: "Grocery List", text: buildShareText() });
    } catch {
      // user cancelled
    }
  };

  const os = detectOS();
  const isMobile = os === "ios" || os === "android";
  const hasNativeShare = typeof navigator !== "undefined" && typeof (navigator as any).share === "function";


  const rangeLabel = isCustom && !customRange?.from
    ? "no dates chosen"
    : rangeEnd
      ? `${format(rangeStart, "MMM d")} – ${format(rangeEnd, "MMM d")}`
      : `${format(rangeStart, "MMM d")} onward`;

  return (
    <div className="space-y-4 rounded-2xl bg-slate-100 dark:bg-muted p-3 sm:p-5">
      <ShopMyListDialog
        open={shopOpen}
        onOpenChange={setShopOpen}
        items={buildShareGroups().flatMap(([, items]) => items).map(i => ({
          key: i.key, name: i.name, quantity: i.quantity, unit: i.unit, category: i.category, note: i.note, recipes: i.recipes,
        }))}
        rangeLabel={rangeLabel}
        listText={buildShareText()}
      />
      {/* Header with date range selection */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-2xl font-bold text-foreground">Grocery List</h2>
            {viewError && <p className="text-sm text-destructive">Could not load grocery list settings. Refresh before shopping.</p>}
            {viewSaving && <p className="text-xs text-muted-foreground">Saving list settings…</p>}
            <p className="text-sm text-muted-foreground mt-1">
              {totalToBuy} to buy · From your meal plan and added items
            </p>
            <div className="flex items-center gap-2 mt-3">
              <Select value={rangeId} onValueChange={setRange} disabled={!viewReady}>
                <SelectTrigger className="h-8 w-[160px] text-sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RANGES.map(r => (
                    <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isCustom && (
                <Popover open={customOpen} onOpenChange={setCustomOpen}>
                  <PopoverTrigger asChild>
                    <Button size="sm" variant="outline" className="h-8">
                      <Pencil className="mr-2 h-3.5 w-3.5" />
                      {customRange?.from ? "Edit dates" : "Pick dates"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-3 space-y-2" align="start">
                    <p className="text-sm font-medium text-foreground">Shop for these dates</p>
                    <Calendar
                      mode="range"
                      selected={customRange}
                      onSelect={applyCustomRange}
                      disabled={!viewReady}
                      numberOfMonths={1}
                      defaultMonth={customRange?.from ?? today}
                      className={cn("p-0 pointer-events-auto")}
                    />
                    <p className="text-xs text-muted-foreground">
                      {customRange?.from
                        ? customRange.to
                          ? `${format(customRange.from, "MMM d")} – ${format(customRange.to, "MMM d")}`
                          : "Now pick the last day."
                        : "Pick the first day."}
                    </p>
                  </PopoverContent>
                </Popover>
              )}
              <span className="text-xs text-muted-foreground">
                {isCustom && !customRange?.from
                  ? "No dates chosen yet"
                  : rangeEnd
                    ? `${format(rangeStart, "EEE, MMM d")} – ${format(rangeEnd, "EEE, MMM d")}`
                    : `${format(rangeStart, "EEE, MMM d")} onward`}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            {/* Store price selector */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant={activeStore ? "default" : "outline"} disabled={!!loadingStore || (!activeStore && !needToBuy.length)}>
                  {loadingStore ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <DollarSign className="mr-1 h-4 w-4" />}
                  {STORES.find(store => store.id === activeStore)?.label ?? "Store prices"}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {STORES.map(store => (
                  <DropdownMenuItem key={store.id} disabled={!needToBuy.length} onSelect={() => { void fetchPricesForStore(store.id); }}>
                    {store.label}
                  </DropdownMenuItem>
                ))}
                {activeStore && <DropdownMenuItem onSelect={() => setActiveStore(null)}>Hide prices</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
            {(sessionHidden.size > 0 || wantAnyway.size > 0 || removedItems.length > 0) && (
              <Button
                onClick={resetList}
                disabled={!viewReady}
                size="sm"
                variant="outline"
                title="Bring back everything you removed from this list"
              >
                <Undo2 className="mr-2 h-4 w-4" /> Reset list
              </Button>
            )}
            <Button onClick={() => setShopOpen(true)} size="sm" disabled={!viewReady || (isCustom && !view.from) || needToBuy.length === 0} title="Send this list to your store or let Claude fill your cart">
              <ShoppingCart className="mr-2 h-4 w-4" /> Shop my list
            </Button>
            <Button onClick={handlePrint} size="sm" variant="outline" disabled={needToBuy.length === 0}>
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>

            {isMobile && hasNativeShare ? (
              <Button onClick={shareViaNative} size="sm" variant="outline" disabled={needToBuy.length === 0}>
                <Share2 className="mr-2 h-4 w-4" /> Share
              </Button>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="outline" disabled={needToBuy.length === 0}>
                    <Share2 className="mr-2 h-4 w-4" /> Share
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="bg-popover z-50">
                  {hasNativeShare && (
                    <DropdownMenuItem onClick={shareViaNative}>
                      <Share2 className="mr-2 h-4 w-4" /> System share…
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={shareViaEmail}>Email</DropdownMenuItem>
                  {isMobile && (
                    <DropdownMenuItem onClick={shareViaSMS}>Text message</DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={shareViaCopy}>Copy to clipboard</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button onClick={() => setShowAddForm(true)} size="sm" variant="outline">
              <Plus className="mr-2 h-4 w-4" /> Add Item
            </Button>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">
          {rangeEnd
            ? `Includes ingredients from every recipe planned ${format(rangeStart, "EEE, MMM d")} through ${format(rangeEnd, "EEE, MMM d")}.`
            : "Includes ingredients from every recipe planned for today or later."}
        </p>
      </div>

      {/* Add Item Form */}
      {showAddForm && (
        <Card className="border-border">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">Add Grocery Item</p>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowAddForm(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                placeholder="Item name *"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                className="flex-1 min-w-36"
                onKeyDown={(e) => e.key === "Enter" && addManualItem()}
              />
              <Input
                placeholder="Qty"
                value={newItemQuantity}
                onChange={(e) => setNewItemQuantity(e.target.value)}
                className="w-20"
              />
              <Input
                placeholder="Unit"
                value={newItemUnit}
                onChange={(e) => setNewItemUnit(e.target.value)}
                className="w-24"
              />
              <Select value={newItemCategory} onValueChange={setNewItemCategory}>
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto-detect</SelectItem>
                  {STORE_CATEGORIES.map(cat => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button onClick={addManualItem} disabled={!newItemName.trim()}>Add</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border-border">
          <CardContent className="p-4 flex items-center gap-3">
            <ShoppingCart className="h-5 w-5 text-primary" />
            <div>
              <p className="text-2xl font-bold text-foreground">{totalToBuy}</p>
              <p className="text-xs text-muted-foreground">Items to buy</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-4 flex items-center gap-3">
            <Check className="h-5 w-5 text-primary" />
            <div>
              <p className="text-2xl font-bold text-foreground">{checkedCount}</p>
              <p className="text-xs text-muted-foreground">Checked off</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-4 flex items-center gap-3">
            <Package className="h-5 w-5 text-primary" />
            <div>
              <p className="text-2xl font-bold text-foreground">{alreadyHave.length}</p>
              <p className="text-xs text-muted-foreground">Already have</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-4 flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-warning" />
            <div>
              <p className="text-2xl font-bold text-foreground">{mealPlans.length}</p>
              <p className="text-xs text-muted-foreground">Planned meals</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Only truly empty when nothing is removed either — removed items must stay reachable. */}
      {allGroceryItems.length === 0 && removedItems.length === 0 && checkedCount === 0 ? (
        <Card className="border-border">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <ShoppingCart className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <h3 className="text-lg font-semibold text-foreground mb-2">No items yet</h3>
            <p className="text-sm text-muted-foreground max-w-md">
              Add recipes to your meal plan for today or later and the grocery list will be automatically generated.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main grocery list */}
          <div className="lg:col-span-2 space-y-4">
            {groupedItems.map(([category, items]) => {
              // Ticks are stored by canonical key ("chive"), not display name ("Chives"): filter by
              // the same isChecked() the checked section uses, or plural items never leave To buy.
              const toBuyItems = items.filter(i => needsBuying(i, isChecked(i), wantAnyway));
              if (toBuyItems.length === 0) return null;

              return (
                <Card key={category} className="rounded-2xl border-border shadow-sm">
                  <CardHeader className="pt-3 pb-1 px-4">
                    <CardTitle className="text-sm font-semibold text-foreground flex items-center justify-between">
                      <span className="text-primary uppercase tracking-wider text-xs">{aisleIcons[category] ?? "🛒"} {category}</span>
                      <Badge variant="secondary" className="text-xs">{toBuyItems.length}</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-4 pb-2 divide-y">
                    {toBuyItems.map(item => {
                      const key = item.key;
                      const isEditing = editingItem === key;
                      return (
                        <div
                          key={key}
                          className={cn(
                            "flex items-center gap-3 py-3 px-1 transition-colors",
                            !isEditing && "cursor-pointer hover:bg-muted/50"
                          )}
                          onClick={() => !isEditing && toggleCheck(key)}
                        >
                          <Checkbox
                            aria-label={`Check ${item.name}`}
                            checked={false}
                            onCheckedChange={() => toggleCheck(key)}
                            onClick={e => e.stopPropagation()}
                            className="shrink-0 rounded-full size-5"
                          />
                          {!isEditing && <span aria-hidden className="text-xl">{aisles[key]?.icon || aisleIcons[category] || "🛒"}</span>}
                          <div className="flex-1 min-w-0">
                            {isEditing ? (
                              <div className="flex flex-col gap-2" onClick={e => e.stopPropagation()}>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-medium text-foreground">{item.name}</span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <Input
                                    className="h-7 w-20 text-xs"
                                    placeholder="Qty"
                                    defaultValue={item.quantity}
                                    onBlur={e => updateOverride(key, "quantity", e.target.value)}
                                  />
                                  <Input
                                    className="h-7 w-20 text-xs"
                                    placeholder="Unit"
                                    defaultValue={item.unit}
                                    onBlur={e => updateOverride(key, "unit", e.target.value)}
                                  />
                                  <Select
                                    defaultValue={canonicalCategory(item.category)}
                                    onValueChange={v => updateOverride(key, "category", v)}
                                  >
                                    <SelectTrigger className="h-7 w-32 text-xs">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {(STORE_CATEGORIES.includes(canonicalCategory(item.category))
                                        ? STORE_CATEGORIES
                                        : [...STORE_CATEGORIES, canonicalCategory(item.category)]
                                      ).map(cat => (
                                        <SelectItem key={cat} value={cat} className="text-xs">{cat}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingItem(null)}>
                                    Done
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <p className="text-sm font-medium text-foreground">
                                  {item.name}
                                  {item.quantity && (
                                    <span className="text-muted-foreground font-normal ml-1">
                                      — {item.quantity}{item.unit ? ` ${item.unit}` : ""}
                                    </span>
                                  )}
                                  {activeStore && (() => {
                                    const p = getItemPrice(item.name);
                                    if (loadingStore === activeStore && !p) {
                                      return (
                                        <span className="ml-2 inline-flex items-center text-xs text-muted-foreground">
                                          <Loader2 className="h-3 w-3 animate-spin mr-1" /> {STORES.find(s => s.id === activeStore)?.label}…
                                        </span>
                                      );
                                    }
                                    if (!p) return null;
                                    const storeLabel = STORES.find(s => s.id === activeStore)?.label;
                                    return (
                                      <span className="ml-2 inline-flex items-center text-xs font-semibold text-primary">
                                        {storeLabel} {p.price != null ? `$${Number(p.price).toFixed(2)}` : "—"}
                                      </span>
                                    );
                                  })()}
                                </p>
                                {item.note && (
                                  <p className="text-xs text-muted-foreground/90 truncate">
                                    {item.note}
                                  </p>
                                )}
                                {item.recipes.some(title => title !== "Manual") && (
                                  <p className="text-xs text-muted-foreground truncate">
                                    Used in {item.recipes.filter(title => title !== "Manual").join(", ")}
                                  </p>
                                )}
                              </>
                            )}

                          </div>
                          {!isEditing && (
                            <div className="flex gap-1 flex-shrink-0">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7"
                                onClick={e => { e.stopPropagation(); setEditingItem(key); }}
                              >
                                <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 text-destructive"
                                onClick={e => { e.stopPropagation(); removeItem(item); }}
                                title="Delete item"
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              );
            })}

          </div>

          {/* Sidebar: items already in inventory */}
          <div className="lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto space-y-4 scrollbar-thin">
            <Card className="border-border">
              <CardHeader className="py-3 px-4">
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <Package className="h-4 w-4 text-primary" />
                  Already in Inventory
                  <Badge variant="secondary" className="text-xs ml-auto">{alreadyHave.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                {alreadyHave.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-4">
                    No matching inventory items found.
                  </p>
                ) : (
                  <ScrollArea className="h-[400px] pr-2">
                    <div className="space-y-1">
                      {alreadyHave.map(item => (
                        <div
                          key={item.name.toLowerCase()}
                          className="flex items-center gap-2 p-2 rounded-lg bg-primary/5 border border-primary/10"
                        >
                          <Check className="h-3.5 w-3.5 text-primary flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">{item.name}</p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {item.recipes.join(", ")}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[11px] flex-shrink-0"
                            disabled={!viewReady}
                            onClick={() => {
                              haptics.light();
                              saveView({ ...view, wanted: [...view.wanted.filter(r => r.key !== item.key), { key: item.key, at: new Date().toISOString() }] });
                              toast({ title: "Added to your list" });
                            }}
                          >
                            Need it
                          </Button>
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                )}
              </CardContent>
            </Card>

            {checkedCount > 0 && (
              <Card className="border-border">
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <ShoppingCart className="h-4 w-4 text-primary" />
                    All Bought Items
                    <Badge variant="secondary" className="text-xs ml-auto">{checkedCount}</Badge>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-destructive hover:text-destructive"
                      onClick={clearAllChecked}
                    >
                      Clear
                    </Button>
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  <div className="max-h-[400px] overflow-y-auto pr-1">
                    <div className="space-y-1">
                      {allCheckedItems.map(item => {
                          const key = item.key;
                          return (
                            <div
                              key={key}
                              className="flex items-center gap-2 p-2 rounded-lg bg-muted/30 border border-border cursor-pointer hover:bg-muted/50 transition-colors"
                              onClick={() => toggleCheck(key)}
                            >
                              <Checkbox
                                aria-label={`Uncheck ${item.name}`}
                                checked={true}
                                onCheckedChange={() => toggleCheck(key)}
                                onClick={e => e.stopPropagation()}
                                className="flex-shrink-0 h-3.5 w-3.5"
                              />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium text-muted-foreground line-through truncate">
                                  {item.name}
                                  {item.quantity && (
                                    <span className="font-normal ml-1">
                                      — {item.quantity}{item.unit ? ` ${item.unit}` : ""}
                                    </span>
                                  )}
                                </p>
                                <p className="text-[10px] text-muted-foreground/70 truncate">
                                  {item.recipes.join(", ")}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {removedItems.length > 0 && (
              <Card className="border-border">
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <Undo2 className="h-4 w-4 text-muted-foreground" />
                    Removed
                    <Badge variant="secondary" className="text-xs ml-auto">{removedItems.length}</Badge>
                    <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={resetList}>
                      Add all back
                    </Button>
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4">
                  <div className="max-h-[400px] overflow-y-auto pr-1">
                    <div className="space-y-1">
                      {removedItems.map(item => (
                        <div
                          key={item.key}
                          className="flex items-center gap-2 p-2 rounded-lg bg-muted/30 border border-border"
                        >
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-muted-foreground truncate">
                              {item.name}
                              {item.quantity && (
                                <span className="font-normal ml-1">
                                  — {item.quantity}{item.unit ? ` ${item.unit}` : ""}
                                </span>
                              )}
                            </p>
                            <p className="text-[10px] text-muted-foreground/70 truncate">
                              {item.recipes.join(", ")}
                            </p>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs flex-shrink-0"
                            onClick={() => restoreItem(item.key)}
                          >
                            Add back
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

          </div>
        </div>
      )}
    </div>
  );
};

export default function GroceryList() {
  const { user } = useAuth();
  return user ? <GroceryLists key={user.id} userId={user.id}><MainList /></GroceryLists> : null;
}
