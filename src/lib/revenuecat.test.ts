import { beforeEach, describe, expect, it, vi } from "vitest";
import { purchasePlan, type PaidPlan } from "./revenuecat";

const { getOfferings, purchase } = vi.hoisted(() => ({
  getOfferings: vi.fn(),
  purchase: vi.fn(),
}));

vi.mock("@revenuecat/purchases-js", () => ({
  ErrorCode: { UserCancelledError: "cancelled" },
  PurchasesError: class extends Error {},
  Purchases: {
    isConfigured: () => false,
    configure: () => ({ getOfferings, purchase }),
  },
}));

function pkg(identifier: string, title = "") {
  return { identifier, webBillingProduct: { identifier, title } };
}

describe("web plan matching", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    purchase.mockResolvedValue(undefined);
  });

  it.each([
    ["basic", "app.basic.monthly", ""],
    ["pro", "app.PRO.monthly", ""],
    ["unlimited", "prod_test", "Unlimited Monthly"],
  ] as [PaidPlan, string, string][])("selects the %s plan without billing another plan", async (plan, id, title) => {
    const expected = pkg(id, title);
    getOfferings.mockResolvedValue({
      current: { availablePackages: [pkg("product"), pkg("unrelated"), expected] },
    });
    await expect(purchasePlan("synthetic-user", undefined, plan)).resolves.toBe("purchased");
    expect(purchase).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ rcPackage: expected }));
  });

  it("does not treat product or premium as the pro plan", async () => {
    getOfferings.mockResolvedValue({ current: { availablePackages: [pkg("product"), pkg("premium")] } });
    await expect(purchasePlan("synthetic-user", undefined, "pro")).rejects.toThrow("isn't available");
    expect(purchase).not.toHaveBeenCalled();
  });
});
