import { marked } from "npm:marked@14.1.4";
import sanitizeHtml from "npm:sanitize-html@2.19.0";

const SITE = "https://airecipemanager.com";

/** Resolve relative links for email clients; only allow web URLs or optional mailto links. */
export function safeNewsletterUrl(value: string | null | undefined, allowMailto = false): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value, SITE);
    if (url.protocol === "https:" || url.protocol === "http:") {
      if (url.username || url.password) return null;
      return url.href;
    }
    if (allowMailto && url.protocol === "mailto:") return url.href;
  } catch {
    // Invalid URLs should not be emitted into an email.
  }
  return null;
}

/** Preserve ordinary Markdown formatting, but discard scripts, event handlers and unsafe URLs. */
export function renderNewsletterMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false }) as string;
  return sanitizeHtml(html, {
    allowedTags: [
      "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6",
      "strong", "b", "em", "i", "s", "del", "blockquote", "ul", "ol", "li",
      "pre", "code", "a", "img", "table", "thead", "tbody", "tr", "th", "td",
    ],
    allowedAttributes: {
      a: ["href", "title"],
      img: ["src", "alt", "title", "style"],
      ol: ["start"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName: string, attrs: Record<string, string>) => {
        const href = safeNewsletterUrl(attrs.href, true);
        return { tagName, attribs: { ...(href ? { href } : {}), ...(attrs.title ? { title: attrs.title } : {}) } };
      },
      img: (tagName: string, attrs: Record<string, string>) => {
        const src = safeNewsletterUrl(attrs.src);
        return {
          tagName,
          attribs: {
            ...(src ? { src } : {}),
            alt: attrs.alt ?? "",
            ...(attrs.title ? { title: attrs.title } : {}),
            style: "max-width:100%;height:auto;border-radius:8px",
          },
        };
      },
    },
    exclusiveFilter: (frame: { tag: string; attribs: Record<string, string> }) =>
      frame.tag === "img" && !frame.attribs.src,
  });
}
