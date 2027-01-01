import { describe, expect, it } from "vitest";
import { CSV_TEMPLATE, TEXT_TEMPLATE, csvRows, parseRecipeCsv, parseRecipeText, recipeIssues, toRecipeInsert, parseFileIngredient, MAX_IMPORT_RECIPES } from "./recipe-file-import";

describe("recipe file import", () => {
  it("reads its own CSV and text templates", () => {
    const csv = parseRecipeCsv(CSV_TEMPLATE).recipes;
    const txt = parseRecipeText(TEXT_TEMPLATE).recipes;
    expect(csv).toHaveLength(1);
    expect(txt).toHaveLength(2);
    expect([...csv, ...txt].map(recipeIssues)).toEqual([[], [], []]);
  });

  it("parses export aliases, escaped quotes, comma fields, BOM and embedded CRLF", () => {
    const { recipes } = parseRecipeCsv('\uFEFFRecipe Name,Ingredient List,Directions,Yield,Prep Time,Source URL\r\n"Soup, ""special""","1 carrot, diced\r\n2 cups broth","Simmer.\r\nServe.",Serves 4,PT15M,https://example.com/soup\r\n');
    const row = toRecipeInsert(recipes[0], "owner");
    expect(row).toMatchObject({
      title: 'Soup, "special"', user_id: "owner", servings: 4, prep_time: 15,
      source_url: "https://example.com/soup",
      ingredients: [{ quantity: "1", unit: "", name: "carrot, diced", notes: "" }, { quantity: "2", unit: "cups", name: "broth", notes: "" }],
      instructions: [{ text: "Simmer.", image_url: "" }, { text: "Serve.", image_url: "" }],
    });
  });

  it("reads JSON string arrays inside CSV cells", () => {
    const cell = (value: string) => '"' + value.replace(/"/g, '""') + '"';
    const { recipes } = parseRecipeCsv("Name,Ingredients,Directions\nSoup," + cell('["1 carrot","2 cups broth"]') + "," + cell('["Chop","Cook"]'));
    expect(recipes[0].ingredients).toBe("1 carrot\n2 cups broth");
    expect(recipes[0].instructions).toBe("Chop\nCook");
  });

  it("rejects malformed exports instead of shifting columns", () => {
    expect(() => csvRows('a,"b')).toThrow("unclosed");
    expect(() => parseRecipeCsv("Title,Ingredients,Instructions\nSoup,carrot")).toThrow("wrong number");
    expect(() => parseRecipeCsv("Title,Description\nSoup,desc")).toThrow("columns");
    expect(() => parseRecipeCsv("Title,Name,Ingredients,Instructions\nSoup,other,carrot,Cook")).toThrow("Multiple");
    expect(() => parseRecipeCsv("Title,Ingredients,Instructions\n" + "Soup,carrot,Cook\n".repeat(MAX_IMPORT_RECIPES + 1))).toThrow("1");
  });

  it("preserves text section boundaries, parses quantities, and warns about incomplete recipes", () => {
    const result = parseRecipeText("Pasta\nServes: 4\nIngredients\n- 1 1/2 cups pasta\nInstructions\n1. Cook it.\n---\nIncomplete recipe");
    expect(result.recipes).toHaveLength(2);
    expect(result.warnings).toHaveLength(1);
    expect(toRecipeInsert(result.recipes[0], "owner")).toMatchObject({
      title: "Pasta", servings: 4,
      ingredients: [{ quantity: "1 1/2", unit: "cups", name: "pasta", notes: "" }],
      instructions: [{ text: "Cook it.", image_url: "" }],
    });
    expect(recipeIssues(result.recipes[1])).not.toHaveLength(0);
    expect(parseFileIngredient("½ tsp salt")).toMatchObject({ quantity: "½", unit: "tsp", name: "salt" });
  });

  it("recognizes Markdown headings and metadata without appending a description to the title", () => {
    const { recipes } = parseRecipeText("Title: Soup\nA comforting soup.\n## Ingredients\n1 carrot\n## Directions\nCook.\nNotes: Serve hot.\nPrep Time: 10");
    expect(recipes[0]).toMatchObject({
      title: "Soup", description: "A comforting soup.\nServe hot.", ingredients: "1 carrot", instructions: "Cook.", prep_time: "10",
    });
  });

  it("does not accept unsafe URLs or invalid numeric metadata", () => {
    const recipe = parseRecipeCsv(CSV_TEMPLATE).recipes[0];
    recipe.source_url = "javascript:alert(1)";
    recipe.servings = "2-4";
    recipe.cook_time = "-1";
    expect(recipeIssues(recipe)).toHaveLength(3);
    expect(() => toRecipeInsert(recipe, "owner")).toThrow("Review");
  });

  it("warns about unknown fields without importing them", () => {
    const result = parseRecipeCsv("Title,Ingredients,Directions,user_id\nSoup,carrot,Cook,other-user");
    expect(result.warnings).toHaveLength(1);
    expect(toRecipeInsert(result.recipes[0], "owner").user_id).toBe("owner");
  });
});
