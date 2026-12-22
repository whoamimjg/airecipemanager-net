import { describe, expect, it } from "vitest";
import { renderGroceryPrint } from "./grocery-print";

describe("renderGroceryPrint", () => {
  it("preserves category and item text without creating HTML elements", () => {
    const doc = document.implementation.createHTMLDocument();
    const category = '<img src=x onerror="alert(1)">';
    const item = '2 cups & <b>herbs</b>';
    renderGroceryPrint(doc, "Dec 22, 2026", [[category, [item]]]);
    expect(doc.querySelector("h2")?.textContent).toBe(category);
    expect(doc.querySelector("li span:last-child")?.textContent).toBe(item);
    expect(doc.body.querySelector("img, script, b, [onerror]")).toBeNull();
    expect(doc.querySelector(".tick")).not.toBeNull();
  });

  it("renders an empty list", () => {
    const doc = document.implementation.createHTMLDocument();
    renderGroceryPrint(doc, "Dec 22, 2026", []);
    expect(doc.body.textContent).toContain("No items to buy.");
  });
});
