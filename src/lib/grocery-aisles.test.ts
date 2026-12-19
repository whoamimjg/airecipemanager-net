import { describe, it, expect } from "vitest";
import { resolveAisle } from "./grocery-aisles";

describe("grocery aisle assignment", () => {
  it.each([["Apples","Produce"],["Ground beef","Meat & Seafood"],["milk","Dairy"],["garlic powder","Condiments & Spices"],
    ["frozen peas","Frozen"],["eggplant","Produce"],["Apple juice","Beverages"],["Potato chips","Snacks"],
    ["peanut butter","Dry Goods"],["Chicken broth","Dry Goods"],["Canned corn","Canned Goods"],["Thing","Other"]])(
    "assigns %s locally even with a legacy Other category", (name, aisle) => expect(resolveAisle(name,"Other")).toBe(aisle));
  it("respects user choices ahead of learned categories and local matches", () => {
    expect(resolveAisle("Milk", "Frozen", "Dairy")).toBe("Frozen");
    expect(resolveAisle("Milk", null, "Beverages")).toBe("Beverages");
    expect(resolveAisle("Steak", null, "Meats")).toBe("Meat & Seafood");
  });
});
