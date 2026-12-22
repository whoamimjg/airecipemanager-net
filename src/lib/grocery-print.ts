/** Render a printable grocery list without interpreting any user-provided text as HTML. */
export function renderGroceryPrint(
  doc: Document,
  plannedFrom: string,
  groups: ReadonlyArray<readonly [string, ReadonlyArray<string>]>,
): void {
  doc.title = "Grocery List";
  const style = doc.createElement("style");
  style.textContent = `
    body{font-family:Inter,system-ui,sans-serif;color:#1B2A3A;max-width:680px;margin:24px auto;padding:0 16px;}
    h1{font-size:22px;margin:0 0 4px;}
    .range{color:#666;font-size:13px;margin-bottom:20px;}
    section{margin-bottom:18px;break-inside:avoid;}
    h2{font-size:14px;text-transform:uppercase;letter-spacing:0.06em;border-bottom:2px solid #1B2A3A;padding-bottom:4px;margin:0 0 8px;color:#1B2A3A;}
    ul{list-style:none;padding:0;margin:0;}
    li{padding:4px 0;border-bottom:1px solid #eee;display:flex;align-items:center;gap:8px;}
    .tick{display:inline-block;width:14px;height:14px;border:1.5px solid #4B6981;border-radius:3px;flex-shrink:0;}
    @media print { @page { margin: 0.5in; } }
  `;
  doc.head.appendChild(style);
  const heading = doc.createElement("h1");
  heading.textContent = "Grocery List";
  const range = doc.createElement("div");
  range.className = "range";
  range.textContent = `Planned from ${plannedFrom}`;
  doc.body.replaceChildren(heading, range);

  if (groups.length === 0) {
    const empty = doc.createElement("p");
    empty.textContent = "No items to buy.";
    doc.body.appendChild(empty);
    return;
  }
  for (const [category, items] of groups) {
    const section = doc.createElement("section");
    const title = doc.createElement("h2");
    title.textContent = category;
    const list = doc.createElement("ul");
    for (const item of items) {
      const row = doc.createElement("li");
      const tick = doc.createElement("span");
      tick.className = "tick";
      const label = doc.createElement("span");
      label.textContent = item;
      row.append(tick, label);
      list.appendChild(row);
    }
    section.append(title, list);
    doc.body.appendChild(section);
  }
}
