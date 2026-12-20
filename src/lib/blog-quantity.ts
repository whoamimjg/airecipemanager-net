const units: Record<string, [number, string]> = {
  cup: [236.588, "ml"],
  tbsp: [14.787, "ml"],
  tablespoon: [14.787, "ml"],
  tsp: [4.929, "ml"],
  teaspoon: [4.929, "ml"],
  oz: [28.35, "g"],
  ounce: [28.35, "g"],
  lb: [453.592, "g"],
  pound: [453.592, "g"],
  "fl oz": [29.574, "ml"],
};
const fractions: Record<string, string> = {
  "½": "1/2",
  "¼": "1/4",
  "¾": "3/4",
  "⅓": "1/3",
  "⅔": "2/3",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};
export function portion(line: string, scale: number, metric: boolean) {
  if (!metric && scale === 1) return line;
  const normalized = line.replace(
    /(\d)?([½¼¾⅓⅔⅛⅜⅝⅞])/g,
    (_, n, f) => (n ? n + " " : "") + fractions[f],
  );
  const amount = "(?:(?:\\d+ )?\\d+/\\d+|\\d*\\.\\d+|\\d+)";
  const m = normalized.match(
    new RegExp(
      "^(" +
        amount +
        ")(?:\\s*(?:-|–|to)\\s*(" +
        amount +
        "))?(?=\\s|$)\\s*(.*)$",
      "i",
    ),
  );
  if (!m) return line;
  let rest = m[3],
    factor = scale;
  const u = rest.match(
    /^(fl oz|cups?|tbsps?|tablespoons?|tsps?|teaspoons?|oz|ounces?|lbs?|pounds?)\b\.?/i,
  );
  if (metric && u) {
    const [ratio, label] = units[u[1].toLowerCase().replace(/s$/, "")];
    factor *= ratio;
    rest = label + rest.slice(u[0].length);
  }
  const values = [m[1], m[2]].filter(Boolean).map(
    (v) =>
      v.split(" ").reduce((sum, x) => {
        const [a, b = "1"] = x.split("/");
        return sum + Number(a) / Number(b);
      }, 0) * factor,
  );
  if (values.some((n) => !Number.isFinite(n))) return line;
  if (!metric && values[values.length - 1] > 1) {
    rest = rest.replace(/^(cup|teaspoon|tablespoon|pound|ounce)\b/i, "$1s");
  }
  return [
    values
      .map((n) => Number(n.toFixed(metric && u && n >= 10 ? 0 : 3)))
      .join("–"),
    rest,
  ]
    .filter(Boolean)
    .join(" ");
}
