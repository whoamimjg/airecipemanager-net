import { normalizeRecipeCategory } from "./recipe-categories";
import type { Database } from "@/integrations/supabase/types";

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_RECIPES = 1000;

export interface FileRecipe {
  title: string;
  description: string;
  ingredients: string;
  instructions: string;
  prep_time: string;
  cook_time: string;
  servings: string;
  category: string;
  source_url: string;
  image_url: string;
  tags: string;
  rating: string;
}

const emptyRecipe = (): FileRecipe => ({
  title: "", description: "", ingredients: "", instructions: "", prep_time: "",
  cook_time: "", servings: "", category: "", source_url: "", image_url: "", tags: "", rating: "",
});

const aliases: Record<keyof FileRecipe, string[]> = {
  title: ["title", "name", "recipe", "recipename", "recipetitle"],
  description: ["description", "summary", "notes"],
  ingredients: ["ingredients", "ingredient", "ingredientlist"],
  instructions: ["instructions", "directions", "method", "steps", "preparation", "procedure"],
  prep_time: ["preptime", "preparationtime", "preptimeminutes", "prepminutes"],
  cook_time: ["cooktime", "cookingtime", "cooktimeminutes", "cookminutes"],
  servings: ["servings", "yield", "serves", "portions"],
  category: ["category", "mealtype", "recipecategory", "course"],
  source_url: ["sourceurl", "source", "url", "recipeurl", "link"],
  image_url: ["imageurl", "photourl", "image", "photo"],
  tags: ["tags", "keywords"],
  rating: ["rating", "stars"],
};

const headerKey = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");
const keyFor = (header: string) => {
  const normalized = headerKey(header);
  return (Object.keys(aliases) as (keyof FileRecipe)[]).find(key => aliases[key].includes(normalized));
};

// CSV/TSV with quoted delimiters, embedded newlines and doubled quotation marks.
// Reject malformed quoting rather than silently shifting recipe fields.
export function csvRows(input: string, delimiter: "," | "\t" = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = "", quoted = false, closed = false;
  const finishField = () => { row.push(field); field = ""; closed = false; };
  const finishRow = () => { finishField(); if (row.some(cell => cell.trim())) rows.push(row); row = []; };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else field += ch;
    } else if (ch === delimiter) finishField();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      finishRow();
    } else if (ch === '"' && !field && !closed) quoted = true;
    else if (closed && (ch === " " || ch === "\t")) continue;
    else if (closed || ch === '"') throw new Error("Invalid table quoting. Check the export or use the template.");
    else field += ch;
  }
  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  finishRow();
  return rows;
}

function listText(value: string, field: "ingredients" | "instructions"): string {
  const clean = value.trim();
  if (!clean.startsWith("[")) return clean;
  try {
    const rows: unknown = JSON.parse(clean);
    if (!Array.isArray(rows)) return clean;
    return rows.map(item => {
      if (typeof item === "string") return item;
      if (!item || typeof item !== "object") throw new Error("Unsupported item");
      if (typeof item.heading === "string") return item.heading + ":";
      if (field === "instructions" && typeof item.text === "string") return item.text;
      if (field === "ingredients" && typeof item.name === "string") {
        return [item.quantity ?? item.amount, item.unit, item.name, item.notes ? "(" + item.notes + ")" : ""]
          .filter(v => v != null && v !== "").join(" ");
      }
      throw new Error("Unsupported item");
    }).join("\n");
  } catch { return clean; }
}

export interface ImportResult { recipes: FileRecipe[]; warnings: string[] }

// Inspect only the header so tabs within a quoted ingredient or description
// never change the delimiter of an ordinary comma-separated CSV.
function tableDelimiter(input: string): "," | "\t" {
  let quoted = false;
  for (const ch of input.replace(/^\uFEFF/, "")) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === "\t") return "\t";
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
  }
  return ",";
}

export function looksLikeRecipeTable(input: string): boolean {
  const header = input.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0];
  try {
    const keys = csvRows(header, tableDelimiter(header))[0]?.map(keyFor) ?? [];
    return keys.includes("title") && (keys.includes("ingredients") || keys.includes("instructions"));
  } catch { return false; }
}

export function parseRecipeCsv(input: string): ImportResult {
  const rows = csvRows(input.replace(/^\uFEFF/, ""), tableDelimiter(input));
  if (rows.length < 2) throw new Error("The table must contain a header and at least one recipe.");
  const raw = rows.shift()!;
  const normalized = raw.map(headerKey);
  const headers = raw.map(keyFor);
  if (!headers.includes("title") || !headers.includes("ingredients") || !headers.includes("instructions")) {
    throw new Error("CSV or TSV columns must include Title (or Name), Ingredients, and Instructions (or Directions).");
  }

  // Plan to Eat exports both Source/Url and Servings/Yield. Those are
  // different concepts, not duplicate columns. Detect its header signature
  // and explicitly map the primary fields; no guessing for other exports.
  const planToEat = ["course", "urlhost", "publicurl", "photourl", "private"].every(key => normalized.includes(key));
  const sourceIndex = normalized.indexOf("source");
  const urlIndex = normalized.indexOf("url");
  const servingsIndex = normalized.indexOf("servings");
  const yieldIndex = normalized.indexOf("yield");
  const specialSource = planToEat && sourceIndex >= 0 && urlIndex >= 0;
  const specialYield = planToEat && servingsIndex >= 0 && yieldIndex >= 0;
  if (specialSource) headers[sourceIndex] = undefined;
  if (specialYield) headers[yieldIndex] = undefined;
  const used = headers.filter(Boolean);
  if (new Set(normalized.filter(Boolean)).size !== normalized.filter(Boolean).length || new Set(used).size !== used.length) {
    throw new Error("Multiple CSV columns map to the same recipe field.");
  }
  if (rows.length > MAX_IMPORT_RECIPES) throw new Error(`Import up to ${MAX_IMPORT_RECIPES} recipes per file.`);
  const recipes = rows.map((row, i) => {
    if (row.length !== headers.length) throw new Error(`Recipe row ${i + 2} has the wrong number of columns.`);
    const recipe = emptyRecipe();
    headers.forEach((key, index) => {
      if (key) recipe[key] = row[index].trim();
    });
    const appendNote = (label: string, value: string) => {
      recipe.description += (recipe.description ? "\n\n" : "") + label + ": " + value;
    };
    if (specialSource) {
      const source = row[sourceIndex].trim();
      if (!recipe.source_url && safeUrl(source)) recipe.source_url = source;
      else if (source && source !== recipe.source_url) appendNote("Source", source);
    }
    if (specialYield) {
      const yieldText = row[yieldIndex].trim();
      if (!recipe.servings && servingCount(yieldText) !== null) recipe.servings = yieldText;
      else if (yieldText && (servingCount(yieldText) === null || servingCount(yieldText) !== servingCount(recipe.servings))) appendNote("Yield", yieldText);
    }
    recipe.ingredients = listText(recipe.ingredients, "ingredients");
    recipe.instructions = listText(recipe.instructions, "instructions");
    return recipe;
  });
  const warnings: string[] = [];
  if (planToEat) warnings.push("Plan to Eat export detected. Course, source links, photo links, servings, tags, and ratings are supported. Nutrition, privacy, and export timestamps are not imported.");
  else if (headers.some(key => !key)) warnings.push("Unrecognized CSV columns were not imported. Review the recipes before saving.");
  if (recipes.some(recipe => !recipe.ingredients || !recipe.instructions)) warnings.push("Some recipes are missing ingredients or directions. Complete them in the preview before selecting them.");
  if (/[‚Ä][Äìîôúù]|¬[ΩÆ]|√±/.test(input)) warnings.push("Some characters in the export appear to have been corrupted before import. Review the text before saving.");
  return { recipes, warnings };
}

export function parseRecipeText(input: string): ImportResult {
  if (looksLikeRecipeTable(input)) return parseRecipeCsv(input);
  const blocks = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
    .split(/^\s*(?:-{3,}|={3,})\s*$/m).map(block => block.trim()).filter(Boolean);
  if (!blocks.length) throw new Error("Enter at least one recipe.");
  if (blocks.length > MAX_IMPORT_RECIPES) throw new Error(`Import up to ${MAX_IMPORT_RECIPES} recipes per file.`);
  const recipes = blocks.map(block => {
    const recipe = emptyRecipe();
    let section: keyof FileRecipe = "description";
    for (const raw of block.split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const plain = line.replace(/^#{1,6}\s+/, "").replace(/^\*\*(.+)\*\*:?$/, "$1");
      const heading = plain.match(/^([\w ]+):\s*(.*)$/);
      const bareKey = /^(ingredients|instructions|directions|method|steps)$/i.test(plain) ? keyFor(plain) : undefined;
      const key = heading ? keyFor(heading[1]) : bareKey;
      if (key && (key === "ingredients" || key === "instructions" || heading)) {
        const value = heading?.[2] ?? "";
        recipe[key] += (recipe[key] && value ? "\n" : "") + value;
        section = key === "ingredients" || key === "instructions" || key === "description" ? key : "description";
      } else if (!recipe.title && section === "description") {
        recipe.title = plain;
      } else {
        recipe[section] += (recipe[section] ? "\n" : "") + line;
      }
    }
    return recipe;
  });
  const warnings = recipes.some(recipe => !recipe.ingredients || !recipe.instructions)
    ? ["Some text recipes lack recognizable Ingredients or Instructions sections. Review and complete them before importing."] : [];
  return { recipes, warnings };
}

const lines = (value: string) => value.split(/\r?\n/).map(line => line.trim().replace(/^[-•*]\s+/, "")).filter(Boolean);

function minutes(raw: string): number | null {
  if (!raw.trim()) return null;
  const iso = raw.trim().match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i);
  // Some CSV exports serialize whole minutes as decimal numbers (e.g. 10.0).
  const plain = raw.trim().match(/^(\d+)(?:\.0+)?\s*(?:min(?:ute)?s?\.?)*$/i);
  const hours = raw.trim().match(/^(\d+)\s*(?:h|hr|hrs|hours?)(?:\s*(\d+)\s*(?:m|min|minutes?))?$/i);
  const value = iso ? Number(iso[1] || 0) * 60 + Number(iso[2] || 0)
    : hours ? Number(hours[1]) * 60 + Number(hours[2] || 0)
    : plain ? Number(plain[1]) : NaN;
  return Number.isSafeInteger(value) && value >= 0 && value <= 2147483647 ? value : null;
}

function safeUrl(value: string): string | null {
  if (!value.trim()) return null;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

const servingCount = (raw: string) => {
  const match = raw.trim().match(/^(?:serves\s+)?(\d+)\s*(?:servings?|portions?)?$/i);
  const value = match ? Number(match[1]) : NaN;
  return Number.isSafeInteger(value) && value > 0 && value <= 2147483647 ? value : null;
};

export function recipeIssues(recipe: FileRecipe): string[] {
  const issues: string[] = [];
  if (!recipe.title.trim()) issues.push("Title is required");
  if (!lines(recipe.ingredients).length) issues.push("Ingredients are required");
  if (!lines(recipe.instructions).length) issues.push("Instructions are required");
  if (recipe.prep_time.trim() && minutes(recipe.prep_time) === null) issues.push("Enter valid prep time");
  if (recipe.cook_time.trim() && minutes(recipe.cook_time) === null) issues.push("Enter valid cook time");
  if (recipe.servings.trim() && servingCount(recipe.servings) === null) issues.push("Enter a whole number of servings");
  if (recipe.rating.trim() && !/^[1-5]$/.test(recipe.rating.trim())) issues.push("Rating must be a whole number from 1 to 5");
  if (recipe.source_url.trim() && safeUrl(recipe.source_url) === null) issues.push("Source must be an HTTP or HTTPS URL");
  if (recipe.image_url.trim() && safeUrl(recipe.image_url) === null) issues.push("Image must be an HTTP or HTTPS URL");
  return issues;
}

const ingredientUnits = /^(fl oz|cups?|tsp|tbsp|teaspoons?|tablespoons?|oz|lbs?|g|kg|mg|ml|l|liters?|pinch|dash|cloves?|slices?|cans?|packages?|sticks?|bunch|heads?|pieces?|quarts?|pints?|gallons?)\b\s*/i;
export function parseFileIngredient(line: string) {
  if (line.endsWith(":")) return { heading: line.slice(0, -1).trim() };
  const amount = line.match(/^((?:\d+(?:[./]\d+)?(?:\s+\d+\/\d+)?\s*[¼½¾⅓⅔⅛⅜⅝⅞]?|[¼½¾⅓⅔⅛⅜⅝⅞])(?:\s*[-–]\s*\d+(?:[./]\d+)?)?)\s+(.*)$/);
  if (!amount) return { quantity: "", unit: "", name: line, notes: "" };
  const remainder = amount[2].trim();
  const unit = remainder.match(ingredientUnits);
  return { quantity: amount[1].trim(), unit: unit?.[1] ?? "", name: (unit ? remainder.slice(unit[0].length) : remainder).trim() || remainder, notes: "" };
}

export function toRecipeInsert(recipe: FileRecipe, userId: string): Database["public"]["Tables"]["recipes"]["Insert"] {
  if (recipeIssues(recipe).length) throw new Error("Review invalid recipes before importing.");
  return {
    user_id: userId,
    title: recipe.title.trim(),
    description: recipe.description.trim() || null,
    ingredients: lines(recipe.ingredients).map(parseFileIngredient),
    instructions: lines(recipe.instructions).map(line => line.endsWith(":") ? { heading: line.slice(0, -1).trim() } : { text: line.replace(/^\d+[.)]\s+/, ""), image_url: "" }),
    category: normalizeRecipeCategory(recipe.category),
    prep_time: minutes(recipe.prep_time),
    cook_time: minutes(recipe.cook_time),
    servings: servingCount(recipe.servings),
    source_url: safeUrl(recipe.source_url),
    image_url: safeUrl(recipe.image_url),
    tags: recipe.tags.split(/[,;\n]/).map(tag => tag.trim()).filter(Boolean),
    rating: recipe.rating.trim() ? Number(recipe.rating.trim()) : null,
    is_ai_generated: false,
  };
}

export const recipeTitleKey = (title: string) => title.trim().replace(/\s+/g, " ").toLowerCase();
export const CSV_TEMPLATE = 'Title,Description,Ingredients,Instructions,Prep Time,Cook Time,Servings,Category,Source URL,Image URL,Tags\r\n"Example soup","A simple soup","2 cups broth\n1 carrot","1. Heat broth.\n2. Add carrot and simmer.",5,20,2,Dinner,,,"soup, easy"\r\n';
export const TEXT_TEMPLATE = "Title: Example soup\nIngredients:\n2 cups broth\n1 carrot\nInstructions:\n1. Heat broth.\n2. Add carrot and simmer.\n\n---\n\nTitle: Example salad\nIngredients:\n1 cucumber\nInstructions:\nSlice and serve.";
