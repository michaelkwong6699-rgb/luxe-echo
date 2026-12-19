import { z } from "zod";
import { BRAND } from "@/lib/brand";
import { formatMoney } from "@/lib/currency";
import { esc } from "../email/layout";
import type { Rendered } from "../email/templates";

/**
 * Campaign content as blocks (DESIGN.md §8: block editor with product cards), rendered to a quiet,
 * table-based email. Rendering is pure: products are resolved first and links are rewritten by a
 * callback, so the same function serves the editor preview, test sends and the real send.
 */
const httpUrl = z.string().trim().max(500).refine((u) => /^https?:\/\//i.test(u) || u.startsWith("/"), "Use a full https:// address or a path such as /en/collections/bags");

export const blockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), text: z.string().trim().min(1).max(140) }),
  z.object({ type: z.literal("text"), text: z.string().trim().min(1).max(4000) }),
  z.object({ type: z.literal("image"), url: httpUrl, alt: z.string().trim().max(140).default(""), href: httpUrl.nullish() }),
  z.object({ type: z.literal("product"), slug: z.string().trim().min(1).max(120) }),
  z.object({ type: z.literal("button"), label: z.string().trim().min(1).max(40), url: httpUrl }),
  z.object({ type: z.literal("divider") }),
]);
export type Block = z.infer<typeof blockSchema>;
export const blocksSchema = z.array(blockSchema).min(1, "Add at least one block").max(40);

export interface ProductCard {
  slug: string;
  title: string;
  subtitle: string | null;
  price: string;
  currency: string;
  imageUrl: string | null;
}

export interface RenderOptions {
  subject: string;
  preheader?: string | null;
  blocks: Block[];
  products: Map<string, ProductCard>;
  firstName?: string | null;
  locale?: string;
  /** Rewrites every link (click tracking). Defaults to the absolute URL. */
  link?: (absoluteUrl: string) => string;
  openPixelUrl?: string | null;
  unsubscribeUrl?: string | null;
  /** One-click unsubscribe endpoint for the List-Unsubscribe-Post header (RFC 8058). */
  oneClickUrl?: string | null;
}

export const absolute = (url: string) => (url.startsWith("/") ? `${BRAND.siteUrl.replace(/\/$/, "")}${url}` : url);

/** {{first_name}} or {{first_name|fallback}}. */
export function personalise(text: string, firstName?: string | null) {
  return text.replace(/\{\{\s*first_name\s*(?:\|\s*([^}]*?)\s*)?\}\}/g, (_, fallback: string | undefined) => firstName?.trim() || fallback || "");
}

/** Paragraphs split on blank lines; [label](url) becomes a link; everything else is escaped. */
function richText(text: string, link: (u: string) => string) {
  return text
    .split(/\n{2,}/)
    .map((para) => {
      const parts: string[] = [];
      let last = 0;
      for (const m of para.matchAll(/\[([^\]]{1,120})\]\(((?:https?:\/\/|\/)[^)\s]{1,500})\)/g)) {
        parts.push(esc(para.slice(last, m.index)));
        parts.push(`<a href="${esc(link(absolute(m[2]!)))}" style="color:#121110">${esc(m[1]!)}</a>`);
        last = m.index! + m[0].length;
      }
      parts.push(esc(para.slice(last)));
      return `<p style="margin:0 0 16px">${parts.join("").replace(/\n/g, "<br>")}</p>`;
    })
    .join("");
}

const plain = (text: string) => text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, l, u) => `${l} (${absolute(u)})`);

export function renderCampaign(o: RenderOptions): Rendered {
  const link = o.link ?? ((u: string) => u);
  const locale = o.locale ?? "en";
  const html: string[] = [];
  const text: string[] = [];
  for (const b of o.blocks) {
    switch (b.type) {
      case "heading": {
        const t = personalise(b.text, o.firstName);
        html.push(`<tr><td style="padding:24px 0 8px;font:400 30px/1.2 Georgia,'Times New Roman',serif;color:#121110">${esc(t)}</td></tr>`);
        text.push(t.toUpperCase(), "");
        break;
      }
      case "text": {
        const t = personalise(b.text, o.firstName);
        html.push(`<tr><td style="padding:8px 0;font:400 15px/1.65 Helvetica,Arial,sans-serif;color:#3A3733">${richText(t, link)}</td></tr>`);
        text.push(plain(t), "");
        break;
      }
      case "image": {
        const img = `<img src="${esc(absolute(b.url))}" alt="${esc(b.alt)}" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0">`;
        html.push(`<tr><td style="padding:16px 0">${b.href ? `<a href="${esc(link(absolute(b.href)))}">${img}</a>` : img}</td></tr>`);
        break;
      }
      case "product": {
        const p = o.products.get(b.slug);
        if (!p) break;
        const url = link(absolute(`/${locale}/products/${p.slug}`));
        const price = formatMoney(p.price, p.currency, locale);
        html.push(`<tr><td style="padding:16px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${p.imageUrl ? `<td width="200" style="padding-right:24px;vertical-align:top"><a href="${esc(url)}"><img src="${esc(absolute(p.imageUrl))}" alt="${esc(p.title)}" width="200" style="display:block;width:200px;height:auto;border:0;background:#F3EFE7"></a></td>` : ""}
<td style="vertical-align:middle;font:400 15px/1.5 Helvetica,Arial,sans-serif;color:#121110"><p style="margin:0;font:400 22px/1.2 Georgia,'Times New Roman',serif">${esc(p.title)}</p>${p.subtitle ? `<p style="margin:6px 0 0;color:#7A746B">${esc(p.subtitle)}</p>` : ""}<p style="margin:12px 0 0">${esc(price)}</p><p style="margin:16px 0 0"><a href="${esc(url)}" style="color:#121110;font:500 11px/1 Helvetica,Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase">Discover</a></p></td>
</tr></table></td></tr>`);
        text.push(`${p.title} — ${price}`, absolute(`/${locale}/products/${p.slug}`), "");
        break;
      }
      case "button":
        html.push(`<tr><td style="padding:24px 0"><a href="${esc(link(absolute(b.url)))}" style="display:inline-block;background:#121110;color:#FBF9F4;text-decoration:none;font:500 12px/1 Helvetica,Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase;padding:18px 32px">${esc(b.label)}</a></td></tr>`);
        text.push(`${b.label}: ${absolute(b.url)}`, "");
        break;
      case "divider":
        html.push(`<tr><td style="padding:24px 0"><div style="border-top:1px solid #E4DED3;height:1px;line-height:1px;font-size:0">&nbsp;</div></td></tr>`);
        text.push("—", "");
        break;
    }
  }
  const unsub = o.unsubscribeUrl
    ? `<p style="margin:8px 0 0">You receive Letters from the Atelier because you asked to. <a href="${esc(o.unsubscribeUrl)}" style="color:#7A746B">Unsubscribe</a></p>`
    : "";
  const pixel = o.openPixelUrl ? `<img src="${esc(o.openPixelUrl)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">` : "";
  const doc = `<!doctype html><html lang="${esc(locale)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(o.subject)}</title></head>
<body style="margin:0;background:#FBF9F4;color:#121110">
<span style="display:none!important;opacity:0;height:0;overflow:hidden">${esc(o.preheader ?? "")}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF9F4"><tr><td align="center" style="padding:48px 24px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
<tr><td style="font:400 20px/1 Georgia,'Times New Roman',serif;letter-spacing:.32em;text-align:center;padding-bottom:40px;border-bottom:1px solid #E4DED3">${BRAND.wordmark}</td></tr>
<tr><td style="height:24px;line-height:24px;font-size:0">&nbsp;</td></tr>
${html.join("\n")}
<tr><td style="height:48px;line-height:48px;font-size:0">&nbsp;</td></tr>
<tr><td style="border-top:1px solid #E4DED3;font:400 12px/1.6 Helvetica,Arial,sans-serif;color:#7A746B">
<p style="margin:24px 0 0">Client Care · <a href="mailto:${BRAND.careEmail}" style="color:#7A746B">${BRAND.careEmail}</a></p>
<p style="margin:8px 0 0">${BRAND.name} — ${BRAND.tagline}</p>${unsub}${pixel}</td></tr>
</table></td></tr></table></body></html>`;
  if (o.unsubscribeUrl) text.push("", `Unsubscribe: ${o.unsubscribeUrl}`);
  const headers: Record<string, string> = {};
  if (o.unsubscribeUrl) {
    headers["List-Unsubscribe"] = `<${o.oneClickUrl ?? o.unsubscribeUrl}>, <mailto:${BRAND.careEmail}?subject=unsubscribe>`;
    if (o.oneClickUrl) headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  return { subject: personalise(o.subject, o.firstName), html: doc, text: text.join("\n").trim(), ...(Object.keys(headers).length && { headers }) };
}
