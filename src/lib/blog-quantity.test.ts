import { expect, it } from "vitest";
import { portion } from "./blog-quantity";
it.each([
  ["1 1/2 cups water", 2, false, "3 cups water"],
  ["½ cup oil", 2, true, "237 ml oil"],
  ["1–2 cloves garlic", 3, false, "3–6 cloves garlic"],
  ["2 oz flour", 2, true, "113 g flour"],
  ["Salt to taste", 3, true, "Salt to taste"],
  ["2 eggs", 2, true, "4 eggs"],
  ["1/0 tsp", 2, true, "1/0 tsp"],
  ["1½ cups milk", 1, false, "1½ cups milk"],
] as const)("adjusts %s", (line, n, m, result) =>
  expect(portion(line, n, m)).toBe(result),
);
