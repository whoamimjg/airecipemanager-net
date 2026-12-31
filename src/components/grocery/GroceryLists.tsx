import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, MoreHorizontal, Pencil, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { STORE_CATEGORIES, aisleIcons, resolveAisle } from "@/lib/grocery-aisles";
import { covers } from "@/lib/ingredient-match";
import { foodKey, useCategories } from "./useAisles";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Item = Tables<"grocery_list_items">;
type List = Tables<"grocery_lists">;
type Action = "create" | "rename" | "delete" | "add" | "edit" | "remove";
const titles = { create: "New list", rename: "Rename list", delete: "Delete list", add: "Add item", edit: "Edit item", remove: "Remove item" };
const fresh = { staleTime: 0, refetchOnWindowFocus: true };
const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export default function GroceryLists({ userId, scopeKey, children }: { userId: string; scopeKey: string; children: ReactNode }) {
  const cache = useQueryClient();
  const [selected, select] = useState("");
  const [dialog, open] = useState<{action: Action; item?: Item}>();
  const listsKey = ["grocery-lists", scopeKey];
  const itemsKey = ["named-list-items", scopeKey];
  const lists = useQuery({
    ...fresh, queryKey: listsKey, queryFn: async () => {
      const { data, error } = await supabase.from("grocery_lists").select("*")
        .eq("user_id", userId).order("position").order("name");
      if (error) throw error;
      return data;
    },
  });
  const items = useQuery({
    ...fresh, queryKey: itemsKey, enabled: !!lists.data?.length, queryFn: async () => {
      const rows: Item[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from("grocery_list_items").select("*")
          .eq("user_id", userId).order("name").order("id").range(offset, offset + 499);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 500) return rows;
      }
    },
  });
  const current = lists.data?.find(l => l.id === selected);
  const action = dialog?.action;
  const item = dialog?.item;
  const deleting = action === "delete" || action === "remove";
  const isList = action === "create" || action === "rename" || action === "delete";

  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const value = (key: string) => String(form.get(key) ?? "").trim();
      const name = value("name");
      if (!deleting && !name) throw new Error("Enter a name.");
      if (isList && !deleting && (name.toLowerCase() === "grocery list" || lists.data?.some(l =>
        (action !== "rename" || l.id !== selected) && l.name.toLowerCase() === name.toLowerCase()))) {
        throw new Error("Choose a different list name.");
      }
      if (action === "create") {
        const position = Math.max(-1, ...(lists.data ?? []).map(l => l.position)) + 1;
        const { data, error } = await supabase.from("grocery_lists")
          .insert({ user_id: userId, name, position }).select().single();
        if (error) throw error;
        return data.id;
      }
      if (!current) throw new Error("This list is no longer available.");
      if (action === "rename" || action === "delete") {
        const table = supabase.from("grocery_lists");
        await (action === "delete" ? table.delete() : table.update({ name }))
          .eq("user_id", userId).eq("id", selected).select("id").single().throwOnError();
        return action === "delete" ? "" : selected;
      }
      const table = supabase.from("grocery_list_items");
      const fields = { name, list_id: value("list") || selected, quantity: value("quantity") || null,
        unit: value("unit") || null, category: value("category") || null,
        notes: value("notes") || null, price: value("price") ? Number(value("price")) : null };
      if (item) {
        await (action === "remove" ? table.delete() : table.update(fields))
          .eq("user_id", userId).eq("list_id", selected).eq("id", item.id).select("id").single().throwOnError();
      } else {
        await table.insert({ ...fields, user_id: userId }).throwOnError();
      }
      return fields.list_id;
    },
    onSuccess: async id => {
      await Promise.all([cache.invalidateQueries({queryKey: listsKey}), cache.invalidateQueries({queryKey: itemsKey})]);
      select(id);
      open(undefined);
    },
  });

  return <div className="space-y-4">
    <nav aria-label="Grocery lists" className="flex flex-wrap items-center gap-2 border-b pb-3">
      {[{ id: "", name: "Grocery List" }, ...(lists.data ?? [])].map(list =>
        <Button key={list.id} aria-pressed={(current?.id ?? "") === list.id}
          variant={(current?.id ?? "") === list.id ? "default" : "outline"}
          className="rounded-full max-w-full gap-2" onClick={() => select(list.id)}>
          {list.id ? <ClipboardList className="size-4"/> : <ShoppingCart className="size-4"/>}
          <span className="truncate">{list.name}</span>
          {list.id && items.data && <span className="rounded-full bg-muted text-foreground px-2 text-xs">
            {items.data.filter(row => row.list_id === list.id && !row.is_checked).length}
          </span>}
        </Button>)}
      <Button variant="ghost" className="rounded-full text-primary" onClick={() => open({action:"create"})}>
        <Plus className="size-4 mr-1"/>New list
      </Button>
    </nav>
    {(lists.isError || items.isError) && <p role="alert">Unable to load saved lists. <Button variant="link" onClick={() => {
      void lists.refetch(); if (lists.data?.length) void items.refetch();
    }}>Retry</Button></p>}
    {current ? <NamedList key={current.id} list={current} scopeKey={scopeKey} items={(items.data ?? []).filter(r => r.list_id === selected)}
      loading={items.isPending || items.isError} open={open}/> : children}
    <Dialog open={!!dialog} onOpenChange={visible => { if (!visible && !save.isPending) { open(undefined); save.reset(); } }}>
      {action && <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl w-[94vw] sm:max-w-md">
        <DialogTitle>{titles[action]}</DialogTitle>
        <DialogDescription className="break-words">
          {action === "delete" ? 'Delete “' + current?.name + '” and all its items? This cannot be undone.' :
            action === "remove" ? 'Remove “' + item?.name + '” from this list?' :
            isList ? "Name your list for a store, occasion or shopping trip." : "Choose an aisle or leave it on auto-detect."}
        </DialogDescription>
        <form className="space-y-4" onSubmit={event => {
          event.preventDefault();
          if (!save.isPending) save.mutate(new FormData(event.currentTarget));
        }}>
          {!deleting && <label className="block text-sm">{isList ? "List name" : "Item name"}
            <Input autoFocus required name="name" defaultValue={action === "rename" ? current?.name : item?.name}
              placeholder={isList ? "Weekend shopping" : "Apples"}/></label>}
          {!isList && !deleting && <>
            <div className="grid grid-cols-3 gap-2 text-sm">
              <label>Quantity<Input name="quantity" defaultValue={item?.quantity ?? ""}/></label>
              <label>Unit<Input name="unit" defaultValue={item?.unit ?? ""}/></label>
              <label>Price ($)<Input name="price" type="number" step="0.01" min="0" defaultValue={item?.price ?? ""}/></label>
            </div>
            <label className="block text-sm">Aisle
              <select name="category" className="block w-full border rounded-md h-10 px-2 bg-background"
                defaultValue={item?.category ?? ""}>
                <option value="">Auto-detect</option>
                {[...new Set([...STORE_CATEGORIES, ...(item?.category ? [item.category] : [])])].map(c =>
                  <option value={c} key={c}>{c}</option>)}
              </select>
            </label>
            <label className="block text-sm">List
              <select name="list" className="block w-full border rounded-md h-10 px-2 bg-background" defaultValue={selected}>
                {lists.data?.map(l => <option value={l.id} key={l.id}>{l.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">Notes<Input name="notes" defaultValue={item?.notes ?? ""}/></label>
          </>}
          {save.isError && <p role="alert" className="text-destructive text-sm">{save.error.message}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" disabled={save.isPending} variant="outline" onClick={() => {open(undefined);save.reset();}}>Cancel</Button>
            <Button disabled={save.isPending} variant={deleting ? "destructive" : "default"}>
              {save.isPending ? "Saving…" : action === "edit" || action === "rename" ? "Save" : titles[action]}
            </Button>
          </div>
        </form>
      </DialogContent>}
    </Dialog>
  </div>;
}

function NamedList({list, items, loading, open, scopeKey}: {
  list: List; scopeKey: string; items: Item[]; loading: boolean; open: (dialog: {action: Action; item?: Item}) => void
}) {
  const cache = useQueryClient();
  const aisles = useCategories(items);
  const pantry = useQuery({
    ...fresh, queryKey: ["named-list-pantry", scopeKey], queryFn: async () => {
      const {data, error} = await supabase.from("inventory_items").select("name").eq("user_id", list.user_id);
      if (error) throw error;
      return data;
    },
  });
  const toggle = useMutation({
    mutationFn: async (row: Item) => {
      await supabase.from("grocery_list_items").update({is_checked: !row.is_checked})
        .eq("user_id", list.user_id).eq("list_id", list.id).eq("id", row.id).select("id").single().throwOnError();
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: ["named-list-items", scopeKey] }),
    onError: () => toast({title:"Could not update item", variant:"destructive"}),
  });
  const sections = new Map<string, Item[]>(STORE_CATEGORIES.map(name => [name, []]));
  const bought: Item[] = [];
  for (const item of items) {
    if (item.is_checked) { bought.push(item); continue; }
    const aisle = resolveAisle(item.name, item.category, aisles[foodKey(item.name)]?.aisle);
    if (!sections.has(aisle)) sections.set(aisle, []);
    sections.get(aisle)!.push(item);
  }
  const priced = items.filter(i => !i.is_checked && i.price != null);
  const row = (item: Item, aisle: string) => <div key={item.id} className="flex items-center gap-3 py-2">
    <Checkbox className="size-5 rounded-full" aria-label={(item.is_checked ? "Uncheck " : "Check ") + item.name}
      checked={item.is_checked} disabled={toggle.isPending && toggle.variables?.id === item.id}
      onCheckedChange={() => toggle.mutate(item)}/>
    <span aria-hidden className="text-xl">{aisles[foodKey(item.name)]?.icon || aisleIcons[aisle] || "🛒"}</span>
    <button onClick={() => open({action:"edit",item})} className="min-w-0 flex-1 text-left break-words">
      <span className={cn("font-medium",item.is_checked && "line-through text-muted-foreground")}>{item.name}</span>
      <span className="text-muted-foreground text-sm"> {[item.quantity, item.unit].filter(Boolean).join(" ")}</span>
      {item.notes && <span className="block text-sm text-muted-foreground">{item.notes}</span>}
      {!item.is_checked && pantry.data?.some(i => covers(i.name,item.name)) &&
        <span className="block text-xs text-emerald-700">Already in inventory</span>}
    </button>
    {item.price != null && <span className="text-sm tabular-nums">{money.format(item.price)}</span>}
    <Button variant="ghost" size="icon" aria-label={"Remove " + item.name} onClick={() => open({action:"remove",item})}><Trash2 className="size-4"/></Button>
  </div>;
  return <section className="rounded-2xl bg-slate-100 dark:bg-muted p-3 sm:p-5 space-y-3">
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <h2 className="font-bold text-2xl truncate">{list.name}</h2>
        {!loading && <p className="text-sm text-muted-foreground">{items.length - bought.length} to buy
          {priced.length > 0 && " · " + money.format(priced.reduce((sum,i) => sum + Number(i.price),0)) + " subtotal"}</p>}
      </div>
      <Button className="rounded-full" onClick={() => open({action:"add"})}><Plus className="size-4 mr-1"/>Add item</Button>
      <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="List options"><MoreHorizontal/></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => open({action:"rename"})}><Pencil className="mr-2 size-4"/>Rename list</DropdownMenuItem>
          <DropdownMenuItem className="text-destructive" onSelect={() => open({action:"delete"})}><Trash2 className="mr-2 size-4"/>Delete list</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    {loading ? <p>Loading items…</p> : !items.length && <p className="text-center py-10 text-muted-foreground">Your list is empty. Add an item to get started.</p>}
    {[...sections].map(([name, rows]) => rows.length > 0 && <section key={name} className="rounded-2xl bg-card shadow-sm px-4 py-2">
      <h3 className="text-xs tracking-wider uppercase font-bold text-primary py-1">{aisleIcons[name] || "🛒"} {name}</h3>
      <div className="divide-y">{rows.map(i => row(i,name))}</div>
    </section>)}
    {bought.length > 0 && <details className="bg-card shadow-sm px-4 py-3 rounded-2xl">
      <summary className="cursor-pointer font-medium">{bought.length} checked</summary>
      <div className="divide-y">{bought.map(i => row(i,"Other"))}</div>
    </details>}
  </section>;
}
