import { BRAND } from "@/lib/brand";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export { esc };

/** Quiet, typographic email shell: paper ground, ink text, wordmark, no imagery required. */
export function layout(opts: { preheader: string; heading: string; body: string; cta?: { label: string; url: string } }) {
  const cta = opts.cta
    ? `<tr><td style="padding:32px 0 0"><a href="${esc(opts.cta.url)}" style="display:inline-block;background:#121110;color:#FBF9F4;text-decoration:none;font:500 12px/1 Helvetica,Arial,sans-serif;letter-spacing:.18em;text-transform:uppercase;padding:18px 32px">${esc(opts.cta.label)}</a></td></tr>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(opts.heading)}</title></head>
<body style="margin:0;background:#FBF9F4;color:#121110">
<span style="display:none!important;opacity:0;height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FBF9F4"><tr><td align="center" style="padding:48px 24px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">
<tr><td style="font:400 20px/1 Georgia,'Times New Roman',serif;letter-spacing:.32em;text-align:center;padding-bottom:48px;border-bottom:1px solid #E4DED3">${BRAND.wordmark}</td></tr>
<tr><td style="padding:48px 0 16px;font:400 34px/1.15 Georgia,'Times New Roman',serif">${esc(opts.heading)}</td></tr>
<tr><td style="font:400 15px/1.65 Helvetica,Arial,sans-serif;color:#3A3733">${opts.body}</td></tr>
${cta}
<tr><td style="height:64px;line-height:64px;font-size:0">&nbsp;</td></tr>
<tr><td style="border-top:1px solid #E4DED3;font:400 12px/1.6 Helvetica,Arial,sans-serif;color:#7A746B">
<p style="margin:24px 0 0">Client Care · <a href="mailto:${BRAND.careEmail}" style="color:#7A746B">${BRAND.careEmail}</a></p>
<p style="margin:8px 0 0">${BRAND.name} — ${BRAND.tagline}</p></td></tr>
</table></td></tr></table></body></html>`;
}
