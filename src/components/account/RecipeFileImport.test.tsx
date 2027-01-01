import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import RecipeFileImport from "./RecipeFileImport";

const { insert, store } = vi.hoisted(() => ({
  insert: vi.fn(),
  store: { remaining: 10, titles: [] as {title: string}[] },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "owner" } }) }));
vi.mock("@/hooks/useRecipeLimit", () => ({ useRecipeLimit: () => ({ remaining: store.remaining, isUnlimited: false }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({
    select: () => ({ order: () => ({ range: async () => ({ data: store.titles, error: null }) }) }),
    insert,
  }) },
}));
const text = "Title: Soup\nIngredients: 1 carrot\nInstructions: Cook.\n---\nTitle: Salad\nIngredients: 1 cucumber\nInstructions: Slice.";

async function open() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RecipeFileImport /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByLabelText("Upload a CSV, TSV, or TXT file")).toBeEnabled());
}

function paste(value: string) {
  fireEvent.change(screen.getByLabelText("Or paste recipes"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Preview recipes" }));
}

describe("RecipeFileImport", () => {
  beforeEach(() => {
    store.remaining = 10; store.titles = [];
    insert.mockReset().mockResolvedValue({ error: null });
  });
  it("previews multiple recipes and saves only the explicitly selected rows", async () => {
    await open();
    paste(text);
    expect(screen.getByText("Review 2 recipes")).toBeInTheDocument();
    expect(insert).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Import Salad (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Import 1 selected recipe" }));
    await waitFor(() => expect(insert).toHaveBeenCalledWith([expect.objectContaining({ title: "Soup", user_id: "owner" })]));
    expect(await screen.findByText("1 recipe imported into your collection.")).toBeInTheDocument();
  });
  it("deselects existing titles and duplicate rows by default", async () => {
    store.titles = [{ title: " soup " }];
    await open();
    paste(text + "\n---\nTitle: Salad\nIngredients: lettuce\nInstructions: Chop.");
    expect(screen.getByRole("checkbox", { name: "Import Soup (1)" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Import Salad (2)" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Import Salad (3)" })).not.toBeChecked();
  });
  it("blocks imports beyond the plan allowance and lets the user select valid recipes", async () => {
    store.remaining = 1;
    await open();
    paste(text);
    expect(screen.getByRole("button", { name: "Import 2 selected recipes" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Select valid recipes" }));
    expect(screen.getByRole("button", { name: "Import 1 selected recipe" })).toBeEnabled();
  });
  it("uploads CSV files and keeps incomplete rows unselected", async () => {
    await open();
    const file = new File([""], "recipes.csv", { type: "text/csv" });
    Object.defineProperty(file, "text", { value: async () => "Title,Ingredients,Instructions\nSoup,1 carrot,Cook\nIncomplete,,Cook" });
    fireEvent.change(screen.getByLabelText("Upload a CSV, TSV, or TXT file"), { target: { files: [file] } });
    expect(await screen.findByRole("checkbox", { name: "Import Soup (1)" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Import Incomplete (2)" })).toBeDisabled();
    expect(insert).not.toHaveBeenCalled();
  });
  it.each(["recipes.tsv", "recipes.txt", "recipes.csv"])("detects a tab-separated export uploaded as %s", async name => {
    await open();
    const header = "Title\tCourse\tSource\tUrl\tUrl Host\tServings\tYield\tIngredients\tDirections\tPublic Url\tPhoto Url\tPrivate";
    const row = "Soup\tMain Course\thttps://example.com/soup\thttps://example.com/soup\texample.com\t4\t4 bowls\t1 carrot\tCook\t\t\tno";
    const file = new File([""], name, { type: "text/plain" });
    Object.defineProperty(file, "text", { value: async () => header + "\n" + row });
    fireEvent.change(screen.getByLabelText("Upload a CSV, TSV, or TXT file"), { target: { files: [file] } });
    expect(await screen.findByRole("checkbox", { name: "Import Soup (1)" })).toBeChecked();
    expect(screen.getByText(/Plan to Eat export detected/)).toBeInTheDocument();
    expect(insert).not.toHaveBeenCalled();
  });
  it("automatically detects a pasted tab-separated table and only saves selected rows", async () => {
    await open();
    paste("Title\tIngredients\tDirections\nSoup\tcarrot\tCook\nSalad\tcucumber\tSlice");
    fireEvent.click(screen.getByRole("checkbox", { name: "Import Salad (2)" }));
    fireEvent.click(screen.getByRole("button", { name: "Import 1 selected recipe" }));
    await waitFor(() => expect(insert).toHaveBeenCalledWith([expect.objectContaining({ title: "Soup" })]));
  });
  it("lets a user edit an incomplete recipe before selecting it", async () => {
    await open();
    paste("Title: Soup\nInstructions: Cook.");
    const checkbox = screen.getByRole("checkbox", { name: "Import Soup (1)" });
    expect(checkbox).toBeDisabled();
    const details = screen.getByText("Soup", { exact: true }).closest("details")!;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    const ingredients = await screen.findByLabelText("Ingredients (one per line)");
    fireEvent.change(ingredients, { target: { value: "1 carrot" } });
    expect(checkbox).toBeEnabled();
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Import 1 selected recipe" }));
    await waitFor(() => expect(insert).toHaveBeenCalledWith([expect.objectContaining({ title: "Soup", ingredients: [expect.objectContaining({ name: "carrot" })] })]));
  });
  it("keeps the preview on failed save", async () => {
    insert.mockResolvedValue({ error: { message: "You have reached the 25-recipe limit for your plan." } });
    await open();
    paste(text);
    fireEvent.click(screen.getByRole("button", { name: "Import 2 selected recipes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Upgrade your plan");
    expect(screen.getByText("Review 2 recipes")).toBeInTheDocument();
  });
});
