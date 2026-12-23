export type ShoppingPreferences = {
  zip_code: string | null;
  preferred_store: string | null;
  monthly_grocery_budget: number | null;
  household_size: number | null;
  grocery_goal: string | null;
};

export const EMPTY_SHOPPING_PREFERENCES: ShoppingPreferences = {
  zip_code: null, preferred_store: null, monthly_grocery_budget: null,
  household_size: null, grocery_goal: null,
};

export function parseShoppingPreferences(value: unknown): ShoppingPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid shopping preferences");
  const v = value as Record<string, unknown>;
  const text = (key: string): string | null => {
    const field = v[key];
    if (field === null || typeof field === "string") return field as string | null;
    throw new Error("Invalid shopping preferences");
  };
  const number = (key: string): number | null => {
    const field = v[key];
    if (field === null || (typeof field === "number" && Number.isFinite(field))) return field as number | null;
    throw new Error("Invalid shopping preferences");
  };
  // Explicit projection; never forward private profile columns even if present.
  return {
    zip_code: text("zip_code"),
    preferred_store: text("preferred_store"),
    monthly_grocery_budget: number("monthly_grocery_budget"),
    household_size: number("household_size"),
    grocery_goal: text("grocery_goal"),
  };
}

export function validBudgetInput(budget: string, household: string): boolean {
  return /^\d+(\.\d{1,2})?$/.test(budget) &&
    Number(budget) <= 1_000_000 &&
    /^\d+$/.test(household) && Number(household) >= 1 && Number(household) <= 1000;
}

export function validShoppingZip(zip: string): boolean {
  return zip === "" || /^\d{5}$/.test(zip);
}
