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

  it("accepts whole-minute decimals from Plan to Eat CSVs without rounding fractional values", () => {
    const recipe = parseRecipeCsv("Title,Ingredients,Directions,Prep Time,Cook Time\nSoup,carrot,Cook,10.0,0.00").recipes[0];
    expect(recipeIssues(recipe)).toEqual([]);
    expect(toRecipeInsert(recipe, "owner")).toMatchObject({ prep_time: 10, cook_time: 0 });
    recipe.cook_time = "1.5";
    expect(recipeIssues(recipe)).toContain("Enter valid cook time");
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

describe("Plan to Eat import", () => {
  const headings = ["Title", "Course", "Cuisine", "Description", "Source", "Url", "Url Host", "Prep Time", "Cook Time", "Servings", "Yield", "Ingredients", "Directions", "Tags", "Rating", "Public Url", "Photo Url", "Private", "Calories"];
  const values = ["Sample curry", "Main Course", "Indian", "A test recipe", "https://example.com/curry", "https://example.com/curry", "example.com", "5", "15", "4", "4 bowls", "1 cup rice\n2 cloves garlic, minced", 'Stir in the rice.\nCover with a "lid".', "easy, dinner", "5", "https://app.plantoeat.com/recipes/123", "https://example.com/photo.jpg", "no", "100"];
  const encode = (v: string, delimiter: string) => v.includes(delimiter) || /["\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  const table = (delimiter: string, row = values) => headings.join(delimiter) + "\r\n" + row.map(v => encode(v, delimiter)).join(delimiter) + "\r\n";
  it.each([",", "\t"])("reads the full exporter column layout with %j delimiter", delimiter => {
    const result = parseRecipeCsv(table(delimiter));
    expect(result.warnings[0]).toContain("Plan to Eat export detected");
    expect(result.recipes).toHaveLength(1);
    expect(recipeIssues(result.recipes[0])).toEqual([]);
    expect(toRecipeInsert(result.recipes[0], "owner")).toMatchObject({
      title: "Sample curry", category: "Dinner", description: "A test recipe\n\nYield: 4 bowls",
      prep_time: 5, cook_time: 15, servings: 4, rating: 5, source_url: "https://example.com/curry",
      image_url: "https://example.com/photo.jpg", tags: ["easy", "dinner"],
      ingredients: [expect.objectContaining({ quantity: "1", name: "rice" }), expect.objectContaining({ name: "garlic, minced" })],
      instructions: [{ text: "Stir in the rice.", image_url: "" }, { text: 'Cover with a "lid".', image_url: "" }],
    });
  });
  it("automatically recognizes a pasted TSV even in text mode", () => {
    expect(parseRecipeText(table("\t")).recipes[0].title).toBe("Sample curry");
  });
  it("preserves source names while preferring URL and uses numeric yield only as a fallback", () => {
    const row = [...values];
    row[4] = "My cookbook"; row[9] = ""; row[10] = "6 servings";
    const recipe = parseRecipeCsv(table("\t", row)).recipes[0];
    expect(toRecipeInsert(recipe, "owner")).toMatchObject({ servings: 6, source_url: "https://example.com/curry", description: "A test recipe\n\nSource: My cookbook" });
  });
  it("keeps recipes with missing directions for review without inventing them", () => {
    const row = [...values]; row[12] = "";
    const result = parseRecipeCsv(table("\t", row));
    expect(result.recipes).toHaveLength(1);
    expect(recipeIssues(result.recipes[0])).toContain("Instructions are required");
    expect(result.warnings.some(warning => warning.includes("missing ingredients or directions"))).toBe(true);
  });
  it("does not let tabs within quoted CSV fields trigger TSV parsing", () => {
    const rows = parseRecipeCsv('Title,Ingredients,Directions\nSoup,"1 carrot\tchopped",Cook').recipes;
    expect(rows[0].ingredients).toBe("1 carrot\tchopped");
  });
});
