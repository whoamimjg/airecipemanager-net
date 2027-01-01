import { describe, expect, it } from "vitest";
import { safeAppPath, safeHttpUrl } from "./safe-url";

describe("safeHttpUrl", () => {
  it("accepts http and https URLs", () => {
    expect(safeHttpUrl("https://example.com/recipe")).toBe("https://example.com/recipe");
    expect(safeHttpUrl("http://example.com/a")).toBe("http://example.com/a");
  });

  it("rejects javascript, data, and credentialed URLs", () => {
    expect(safeHttpUrl("javascript:alert(1)")).toBeNull();
    expect(safeHttpUrl("data:text/html,hi")).toBeNull();
    expect(safeHttpUrl("https://user:pass@example.com/")).toBeNull();
    expect(safeHttpUrl("")).toBeNull();
  });
});

describe("safeAppPath", () => {
  it("allows same-origin paths and rejects protocol-relative URLs", () => {
    expect(safeAppPath("/dashboard")).toBe("/dashboard");
    expect(safeAppPath("/oauth/consent?x=1")).toBe("/oauth/consent?x=1");
    expect(safeAppPath("//evil.example")).toBeNull();
    expect(safeAppPath("https://evil.example")).toBeNull();
  });
});
