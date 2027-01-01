import type { ListItem, ShoppingList } from "./types";

export const flattenLiveList = (list: ShoppingList): ListItem[] => Object.values(list.items_by_aisle).flat();

/** Reject legacy saved snapshots, incomplete or malformed responses. Fail closed. */
export function validateLiveList(value: unknown): ShoppingList {
  if (!value || typeof value !== "object") throw new Error("The live list could not be verified. No items were added.");
  const list = value as ShoppingList;
  if (list.live !== true || typeof list.revision !== "string" || !list.revision ||
      !list.items_by_aisle || typeof list.items_by_aisle !== "object" || Array.isArray(list.items_by_aisle) ||
      !Object.values(list.items_by_aisle).every(Array.isArray)) {
    throw new Error("The live grocery list could not be verified. Update the shopping service and try again.");
  }
  const items = flattenLiveList(list);
  if (items.length !== list.item_count || items.some(item => !item || typeof item.key !== "string" || !item.key || typeof item.name !== "string" || !item.name) || new Set(items.map(item => item.key)).size !== items.length) {
    throw new Error("The live grocery list was incomplete. Try again before shopping.");
  }
  return list;
}

export function requirePreparedList(list: ShoppingList, expectedRevision: string): ListItem[] {
  if (list.revision !== expectedRevision || list.changed) throw new Error("Your grocery list changed. Review the refreshed list, then press Start shopping again. No items were added.");
  const items = flattenLiveList(list);
  if (!items.length) throw new Error("Your live grocery list is empty. Nothing to shop.");
  if (!list.list_id) throw new Error("Couldn't prepare your live list. No items were added.");
  return items;
}
