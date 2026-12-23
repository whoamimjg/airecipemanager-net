import { describe, expect, it } from "vitest";
import { EMPTY_SHOPPING_PREFERENCES, parseShoppingPreferences, validBudgetInput, validShoppingZip } from "./shopping-preferences";

describe("shopping preferences", () => {
  it("projects only the five allowed fields", () => {
    const result = parseShoppingPreferences({ ...EMPTY_SHOPPING_PREFERENCES, zip_code: "01234", email: "private@example.test", calendar_token: "private" });
    expect(result).toEqual({ ...EMPTY_SHOPPING_PREFERENCES, zip_code: "01234" });
  });
  it("rejects incomplete or invalid API responses", () => {
    expect(() => parseShoppingPreferences(null)).toThrow();
    expect(() => parseShoppingPreferences({ zip_code: "01234" })).toThrow();
    expect(() => parseShoppingPreferences({ ...EMPTY_SHOPPING_PREFERENCES, household_size: "2" })).toThrow();
  });
  it("supports clearing a ZIP without losing leading zeroes", () => {
    expect(validShoppingZip("")).toBe(true);
    expect(validShoppingZip("01234")).toBe(true);
    expect(validShoppingZip("1234")).toBe(false);
  });
  it("rejects invalid budget or household counts", () => {
    expect(validBudgetInput("800.50", "2")).toBe(true);
    for (const [b,h] of [["1.2.3","2"],["1.001","2"],["-1","2"],["1000001","2"],["200","0"],["200","1.5"],["","2"]]) {
      expect(validBudgetInput(b,h)).toBe(false);
    }
  });
});
