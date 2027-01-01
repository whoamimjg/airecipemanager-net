import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import InventoryManager from "./InventoryManager";

const { inventory, deleteIn, insert } = vi.hoisted(() => ({
  inventory: { rows: [] as Record<string, unknown>[] },
  deleteIn: vi.fn(async () => ({ error: null })),
  insert: vi.fn(async () => ({ error: null })),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "test-user" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ order: async () => ({ data: inventory.rows, error: null }) }),
      delete: () => ({ in: deleteIn }),
      insert,
    }),
  },
}));
vi.mock("@/lib/native", () => ({ haptics: { light: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock("./InventoryFormDialog", () => ({ default: () => null }));
vi.mock("./BarcodeScanner", () => ({ default: () => null }));
vi.mock("./ReceiptScanner", () => ({ default: () => null }));

function row(id: string | undefined, name: string, location = "pantry") {
  return {
    id, name, category: null, quantity: 1, unit: null, storage_location: location,
    barcode: null, price_per_unit: null, expiration_date: null, notes: null,
    created_at: "2026-01-01",
  };
}

async function openInventory() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><InventoryManager /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Select Items" }));
}

function rowCheckbox(name: string) {
  return screen.getByRole("checkbox", { name: `Select ${name}` });
}

describe("inventory selection", () => {
  beforeEach(() => {
    inventory.rows = [row("a", "Apples"), row("b", "Beans"), row("c", "Carrots", "fridge")];
    deleteIn.mockClear();
    insert.mockClear();
  });

  it("selects and deselects individual rows without changing other rows", async () => {
    await openInventory();
    fireEvent.click(screen.getByText("Apples"));
    const apples = rowCheckbox("Apples");
    const beans = rowCheckbox("Beans");
    const carrots = rowCheckbox("Carrots");
    expect(apples).toBeChecked();
    expect(beans).not.toBeChecked();
    expect(carrots).not.toBeChecked();
    fireEvent.click(beans);
    expect(apples).toBeChecked();
    expect(beans).toBeChecked();
    fireEvent.click(apples);
    expect(apples).not.toBeChecked();
    expect(beans).toBeChecked();
  });

  it("does not report all visible rows selected when the selection belongs to a different row", async () => {
    await openInventory();
    fireEvent.click(screen.getByText("Apples"));
    fireEvent.change(screen.getByPlaceholderText("Search items..."), { target: { value: "Beans" } });
    const [selectAll, beans] = screen.getAllByRole("checkbox");
    expect(selectAll).not.toBeChecked();
    fireEvent.click(selectAll);
    expect(beans).toBeChecked();
  });

  it("never selects every row when some inventory records have no unique identity", async () => {
    inventory.rows = [row(undefined, "Apples"), row(undefined, "Beans"), row("c", "Carrots")];
    await openInventory();
    fireEvent.click(screen.getByText("Apples"));
    const [, apples, beans, carrots] = screen.getAllByRole("checkbox");
    expect(apples).not.toBeChecked();
    expect(beans).not.toBeChecked();
    expect(carrots).not.toBeChecked();
    expect(apples).toBeDisabled();
    expect(beans).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all visible items" }));
    expect(carrots).toBeChecked();
    expect(apples).not.toBeChecked();
    expect(beans).not.toBeChecked();
  });

  it("blocks duplicate IDs even when only one duplicate matches the filter", async () => {
    inventory.rows = [row("duplicate", "Apples"), row("duplicate", "Beans"), row("c", "Carrots")];
    await openInventory();
    fireEvent.change(screen.getByPlaceholderText("Search items..."), { target: { value: "Apples" } });
    expect(rowCheckbox("Apples")).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Select all visible items" })).toBeDisabled();
  });

  it("clears hidden selections on search and limits bulk deletion to the visible selections", async () => {
    await openInventory();
    fireEvent.click(rowCheckbox("Apples"));
    fireEvent.change(screen.getByPlaceholderText("Search items..."), { target: { value: "Beans" } });
    fireEvent.click(rowCheckbox("Beans"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Remove 1 item?")).toBeInTheDocument();
    expect(within(dialog).getByText("Beans (1 pcs)")).toBeInTheDocument();
    expect(within(dialog).queryByText("Apples (1 pcs)")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Just Delete (no tracking)" }));
    await waitFor(() => expect(deleteIn).toHaveBeenCalledWith("id", ["b"]));
    expect(insert).not.toHaveBeenCalled();
  });

  it("tracks and deletes only explicitly selected IDs", async () => {
    await openInventory();
    fireEvent.click(rowCheckbox("Apples"));
    fireEvent.click(rowCheckbox("Carrots"));
    fireEvent.click(screen.getByRole("button", { name: "Mark Used" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Remove 2 items?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove & Track 2 Items" }));
    await waitFor(() => expect(deleteIn).toHaveBeenCalledWith("id", ["a", "c"]));
    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({ item_name: "Apples", reason: "Used / Consumed" }),
      expect.objectContaining({ item_name: "Carrots", reason: "Used / Consumed" }),
    ]);
  });

  it("selects all only on request and supports clearing the selection", async () => {
    await openInventory();
    const [selectAll, ...rows] = screen.getAllByRole("checkbox");
    fireEvent.click(selectAll);
    rows.forEach((checkbox) => expect(checkbox).toBeChecked());
    fireEvent.click(rowCheckbox("Beans"));
    expect(selectAll).not.toBeChecked();
    fireEvent.click(selectAll);
    rows.forEach((checkbox) => expect(checkbox).toBeChecked());
    fireEvent.click(selectAll);
    rows.forEach((checkbox) => expect(checkbox).not.toBeChecked());
  });
});
