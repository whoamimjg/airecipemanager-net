import { renderNewsletterMarkdown, safeNewsletterUrl } from "./email-html.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

Deno.test("newsletter retains formatting and safe image/link URLs", () => {
  const html = renderNewsletterMarkdown("## Dinner\n\n**Fresh** [recipe](/blog/dinner)\n\n![dish](https://example.com/dish.jpg)");
  assert(html.includes("<h2>Dinner</h2>"), "heading lost");
  assert(html.includes("<strong>Fresh</strong>"), "bold lost");
  assert(html.includes('href="https://airecipemanager.com/blog/dinner"'), "link lost");
  assert(html.includes('src="https://example.com/dish.jpg"'), "image lost");
});

Deno.test("newsletter removes active HTML, unsafe URLs and supplied image styles", () => {
  const html = renderNewsletterMarkdown(
    '<script>alert(1)</script><iframe src="https://example.com"></iframe>' +
    '<img src="https://example.com/a.jpg" onerror="alert(1)" style="position:fixed">' +
    '<a href="javascript&#58;alert(1)">bad</a><img src="data:image/svg+xml,abc">'
  );
  assert(!/<script|<iframe|onerror|javascript:|data:image|position:fixed/i.test(html), "unsafe markup retained");
  assert(html.includes('src="https://example.com/a.jpg"'), "safe image lost");
});

Deno.test("newsletter cover URLs require safe schemes", () => {
  assert(safeNewsletterUrl("javascript:alert(1)") === null, "unsafe scheme allowed");
  assert(safeNewsletterUrl("data:text/html,hello") === null, "data URL allowed");
  assert(safeNewsletterUrl("https://user:pass@example.com") === null, "credentials allowed");
  assert(safeNewsletterUrl("/images/cover.png") === "https://airecipemanager.com/images/cover.png", "relative cover lost");
});
