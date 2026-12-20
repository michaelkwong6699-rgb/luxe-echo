/**
 * A deliberately small Markdown renderer for our own long-form content (legal pages, journal):
 * headings (#, ##, ###), paragraphs, unordered and ordered lists, **bold**, *italic* and links.
 * All text is HTML-escaped first; links are kept only for https://, mailto: and site paths, so
 * the output is safe to render even if a journal post was written in the admin.
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const safeHref = (href: string) => /^(https:\/\/|mailto:|\/(?!\/))/.test(href);

function inline(text: string): string {
  let out = esc(text);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label: string, href: string) => {
    const raw = href.replace(/&amp;/g, "&");
    return safeHref(raw) ? `<a href="${esc(raw)}">${label}</a>` : label;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  return out;
}

export interface Heading {
  level: 2 | 3;
  text: string;
  id: string;
}

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

/** Renders Markdown to HTML. A leading "# Title" line is returned separately, not rendered. */
export function renderMarkdown(md: string): { title: string | null; html: string; headings: Heading[] } {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const html: string[] = [];
  const headings: Heading[] = [];
  let title: string | null = null;
  let para: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | null = null;

  const flushPara = () => {
    if (para.length) html.push(`<p>${inline(para.join(" "))}</p>`);
    para = [];
  };
  const flushList = () => {
    if (list) html.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`);
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = /^(#{1,3})\s+(.+)$/.exec(line);
    const ul = /^\s*[-*]\s+(.+)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.+)$/.exec(line);
    if (h) {
      flushPara();
      flushList();
      const level = h[1]!.length;
      const text = h[2]!.trim();
      if (level === 1) {
        if (title === null && !html.length) title = text;
        else html.push(`<h2>${inline(text)}</h2>`);
        continue;
      }
      let id = slugify(text) || `section-${headings.length + 1}`;
      if (headings.some((x) => x.id === id)) id = `${id}-${headings.length + 1}`;
      headings.push({ level: level as 2 | 3, text, id });
      html.push(`<h${level} id="${id}">${inline(text)}</h${level}>`);
    } else if (ul || ol) {
      flushPara();
      const tag = ul ? "ul" : "ol";
      if (list && list.tag !== tag) flushList();
      if (!list) list = { tag, items: [] };
      list.items.push((ul ?? ol)![1]!);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushPara();
  flushList();
  return { title, html: html.join("\n"), headings };
}

/** Fills {{key}} placeholders; unknown keys are left visible so a missing value is noticed. */
export function fillPlaceholders(md: string, values: Record<string, string>): string {
  return md.replace(/\{\{\s*([a-z_.]+)\s*\}\}/gi, (m, key: string) => values[key] ?? m);
}
