export const STORE_CATEGORIES = [
    "Produce", "Meat & Seafood", "Dairy", "Beverages", "Bread", "Cereal",
    "Dry Goods", "Canned Goods", "Condiments & Spices", "Snacks", "Frozen", "Other",
];

const CATEGORY_ALIASES: Record<string, string> = {
  "meat & seafood": "Meat & Seafood",
  "meat": "Meat & Seafood",
  "meats": "Meat & Seafood",
  "seafood": "Meat & Seafood",
  "poultry": "Meat & Seafood",
  "deli": "Meat & Seafood",
  "grains & pasta": "Dry Goods",
  "grains": "Dry Goods",
  "pasta": "Dry Goods",
  "rice": "Dry Goods",
  "baking": "Dry Goods",
  "spices & seasonings": "Condiments & Spices",
  "spices": "Condiments & Spices",
  "condiments": "Condiments & Spices",
  "oils & vinegars": "Condiments & Spices",
  "bakery": "Bread",
  "fruits": "Produce",
  "vegetables": "Produce",
  "fruits & vegetables": "Produce",
  "drinks": "Beverages",
  "frozen foods": "Frozen",
  "household": "Other",
  "misc": "Other",
  "uncategorized": "Other",
};

export const canonicalCategory = (raw: string | null | undefined): string => {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "Other";
  const exact = STORE_CATEGORIES.find(name => name.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  const key = trimmed.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(CATEGORY_ALIASES, key)) return CATEGORY_ALIASES[key];
  if (/dairy|eggs/.test(key)) return "Dairy";
  if (/poultry|seafood|meat/.test(key)) return "Meat & Seafood";
  if (/spices|condiments|seasonings/.test(key)) return "Condiments & Spices";
  return trimmed;
};

export const aisleIcons: Record<string,string> = Object.fromEntries(STORE_CATEGORIES.map((name,i) =>
  [name, ["🥬","🥩","🧀","🥤","🍞","🥣","🌾","🥫","🧂","🍿","🧊","🛒"][i]]));

// Match specific compound names before looking for broader mobile keywords.
const rules: [string, string[]][] = [
  ["Frozen", ["frozen", "ice cream", "popsicle"]],
  ["Canned Goods", ["canned", "can of", "tomato paste", "diced tomatoes", "crushed tomatoes"]],
  ["Condiments & Spices", ["garlic powder", "onion powder", "celery salt", "soy sauce"]],
  ["Dry Goods", ["broth", " stock ", "peanut butter", "breadcrumbs", "baking soda", "egg noodles"]],
  ["Snacks", ["granola bar", "potato chips", "tortilla chips"]],
  ["Beverages", ["juice", "lemonade"]],
  ["Produce", ["eggplant", "grape", "pear", "peach", "berries", "pineapple"]],
  ["Meat & Seafood", ["chicken", "beef", "pork", "turkey", "bacon", "sausage", " ham ", "steak", "ground meat",
            "ground beef", "ground turkey", "lamb", "veal", "salmon", "tuna", "shrimp", "crab", "lobster",
            "tilapia", " cod ", "seafood", " ribs", "brisket", "prosciutto", "pepperoni", "bratwurst",
            "chorizo", "fish fillet", "ground chicken"]],
  ["Dairy", ["milk", "cheese", "butter", "yogurt", "yoghurt", "heavy cream", "sour cream", " egg",
            "mozzarella", "cheddar", "parmesan", "feta", "ricotta", "margarine", "half and half"]],
  ["Produce", ["lettuce", "tomato", "onion", "garlic", "potato", "carrot", " apple", "banana", "berry",
            "strawberr", "blueberr", "raspberr", "spinach", " kale", "cucumber", "celery", "broccoli",
            "cauliflower", "mushroom", " lemon", " lime", "orange", "avocado", "cilantro", "parsley",
            "fresh basil", "ginger", "cabbage", "zucchini", "scallion", "shallot", " leek", "radish",
            "asparagus", "brussels", "eggplant", "jalapeno", " kiwi", "pineapple", "bell pepper",
            "green onion", "sweet potato", " yam ", "grapes", "cantaloupe", " mango", " peach", " pear "]],
  ["Bread", [" bread", " buns", " bun ", "bagel", "tortilla", "dinner roll", "baguette", " pita",
            "croissant", " naan", "biscuit", "english muffin"]],
  ["Cereal", ["cereal", "oatmeal", " oats ", "granola", "cornflake", "muesli"]],
  ["Beverages", [" water", "juice", " soda", "coffee", " tea ", " wine", " beer", "lemonade", " cola",
            "sparkling water", "kombucha", "seltzer", "soft drink"]],
  ["Condiments & Spices", ["ketchup", "mustard", "mayo", "soy sauce", "hot sauce", "salsa", "relish", "sriracha",
            "worcestershire", " bbq", "dressing", "vinegar", " salt", "black pepper", " cumin", "paprika",
            "cinnamon", "oregano", " thyme", "garlic powder", "onion powder", "chili powder", "seasoning",
            "vanilla", "nutmeg", " curry", " spice", " syrup", " honey", " jam ", " jelly"]],
  ["Snacks", [" chips", "cracker", "pretzel", "popcorn", "cookie", " candy", "granola bar", "trail mix"]],
  ["Dry Goods", ["flour", " sugar", " rice", " pasta", "noodle", "spaghetti", "macaroni", "lentil", "quinoa",
            "baking soda", "baking powder", " yeast", "cornstarch", "breadcrumb", " broth", " stock ",
            "olive oil", "vegetable oil", "canola oil", "peanut butter", " almond", "walnut", "cashew",
            "chocolate chip", " cocoa", " oil "]],
 ];

export function localAisle(name: string) {
  const value = " " + name.trim().toLowerCase() + " ";
  return rules.find(([, keywords]) => keywords.some(word => value.includes(word)))?.[0] ?? "Other";
}

export function resolveAisle(name: string, category?: string | null, learned?: string) {
  for (const value of [category, learned]) {
    const aisle = canonicalCategory(value);
    if (aisle !== "Other") return aisle;
  }
  return localAisle(name);
}
