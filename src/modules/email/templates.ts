import { BRAND } from "@/lib/brand";
import { formatMoney } from "@/lib/currency";
import { esc, layout } from "./layout";

export interface Rendered {
  subject: string;
  html: string;
  text: string;
}

export interface OrderEmailData {
  number: string;
  currency: string;
  items: { title: string; variant: string | null; quantity: number; lineTotal: string }[];
  subtotal: string;
  discountTotal: string;
  taxTotal: string;
  grandTotal: string;
  shippingName: string;
  url: string;
}

const money = (amount: string, currency: string) => formatMoney(amount, currency, "en");

function itemsTable(o: OrderEmailData) {
  const rows = o.items
    .map((i) => `<tr><td style="padding:12px 0;border-bottom:1px solid #E4DED3">${esc(i.title)}${i.variant ? `<br><span style="color:#7A746B;font-size:13px">${esc(i.variant)}</span>` : ""}${i.quantity > 1 ? ` × ${i.quantity}` : ""}</td><td align="right" style="padding:12px 0;border-bottom:1px solid #E4DED3">${money(i.lineTotal, o.currency)}</td></tr>`)
    .join("");
  const line = (label: string, v: string) => `<tr><td style="padding:6px 0">${label}</td><td align="right" style="padding:6px 0">${v}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;font:400 14px/1.5 Helvetica,Arial,sans-serif">${rows}
${line("Subtotal", money(o.subtotal, o.currency))}
${o.discountTotal !== "0.00" ? line("Invitation", `−${money(o.discountTotal, o.currency)}`) : ""}
${line("Express delivery", "Complimentary")}
${o.taxTotal !== "0.00" ? line("Duties and taxes", money(o.taxTotal, o.currency)) : ""}
<tr><td style="padding:12px 0;font-weight:600">Total</td><td align="right" style="padding:12px 0;font-weight:600">${money(o.grandTotal, o.currency)}</td></tr></table>`;
}

export const templates = {
  orderConfirmation(o: OrderEmailData): Rendered {
    const body = `<p style="margin:0">Dear ${esc(o.shippingName)},</p>
<p>Thank you. Your order <strong>${esc(o.number)}</strong> is confirmed and has gone to the atelier.</p>
<p>Before anything leaves us, your exact piece is inspected and photographed. You will receive those photographs to approve, and then we dispatch by express delivery.</p>
${itemsTable(o)}`;
    return {
      subject: `Your order ${o.number} is confirmed`,
      html: layout({ preheader: "Your piece is now with the atelier.", heading: "Thank you.", body, cta: { label: "View your order", url: o.url } }),
      text: `Your order ${o.number} is confirmed.\n\nBefore anything leaves us, your exact piece is inspected and photographed.\n\nTotal: ${money(o.grandTotal, o.currency)}\n\nView your order: ${o.url}\n\nClient Care: ${BRAND.careEmail}`,
    };
  },

  orderShipped(o: { number: string; carrier: string; tracking: string; url: string; name: string }): Rendered {
    const body = `<p style="margin:0">Dear ${esc(o.name)},</p><p>Your order <strong>${esc(o.number)}</strong> has left the atelier with ${esc(o.carrier)}.</p><p>Tracking number: <strong>${esc(o.tracking)}</strong></p><p>A signature will be requested on delivery.</p>`;
    return {
      subject: `Your order ${o.number} is on its way`,
      html: layout({ preheader: "Your piece has left the atelier.", heading: "On its way.", body, cta: { label: "Follow your delivery", url: o.url } }),
      text: `Your order ${o.number} has left the atelier with ${o.carrier}. Tracking: ${o.tracking}\n\n${o.url}`,
    };
  },

  qcPhotos(o: { number: string; name: string; url: string; items: { title: string; variant: string | null; photos: string[] }[] }): Rendered {
    const items = o.items
      .map((i) => `<p style="margin:24px 0 8px"><strong>${esc(i.title)}</strong>${i.variant ? ` <span style="color:#7A746B">${esc(i.variant)}</span>` : ""}</p>
<p style="margin:0">${i.photos.slice(0, 6).map((p) => `<a href="${esc(o.url)}"><img src="${esc(p)}" width="160" alt="Inspection photograph of ${esc(i.title)}" style="display:inline-block;width:160px;height:auto;margin:0 8px 8px 0;border:1px solid #E4DED3"></a>`).join("")}</p>`)
      .join("");
    const body = `<p style="margin:0">Dear ${esc(o.name)},</p>
<p>Your piece has passed the atelier's 27-point inspection. These photographs show the exact piece that will be sent to you, not a catalogue image.</p>
<p>Please look them over and approve them on your order page. We dispatch as soon as you do. If anything is not as you expected, reply to this email and Client Care will help.</p>
${items}`;
    return {
      subject: `Photographs of your piece, order ${o.number}`,
      html: layout({ preheader: "Your exact piece, photographed after inspection.", heading: "Your piece, inspected.", body, cta: { label: "Review and approve", url: o.url } }),
      text: `Your piece for order ${o.number} has passed inspection. Review and approve the photographs of your exact piece:\n${o.url}\n\nClient Care: ${BRAND.careEmail}`,
    };
  },

  magicLink(o: { url: string }): Rendered {
    const body = `<p style="margin:0">Use the link below to sign in to your Luxe Echo account. It works once and expires in 20 minutes.</p><p style="color:#7A746B;font-size:13px">If you didn't ask for this, you can ignore this email.</p>`;
    return {
      subject: "Your sign-in link",
      html: layout({ preheader: "Your sign-in link for Luxe Echo.", heading: "Sign in.", body, cta: { label: "Sign in", url: o.url } }),
      text: `Sign in to Luxe Echo (expires in 20 minutes):\n${o.url}`,
    };
  },

  newsletterConfirm(o: { url: string }): Rendered {
    const body = `<p style="margin:0">Please confirm that you would like to receive Letters from the Atelier: new pieces and the occasional story from the workshop, never more than twice a month.</p>`;
    return {
      subject: "Please confirm your subscription",
      html: layout({ preheader: "One click to confirm.", heading: "Letters from the Atelier.", body, cta: { label: "Confirm subscription", url: o.url } }),
      text: `Confirm your subscription to Letters from the Atelier:\n${o.url}`,
    };
  },

  restockAvailable(o: { title: string; variant: string; url: string }): Rendered {
    const body = `<p style="margin:0">The piece you asked about is available again: <strong>${esc(o.title)}</strong> (${esc(o.variant)}).</p><p>Runs are small, so we can't hold it, but it is yours to choose now.</p>`;
    return {
      subject: `${o.title} is available again`,
      html: layout({ preheader: "Back from the atelier.", heading: "Available again.", body, cta: { label: "View the piece", url: o.url } }),
      text: `${o.title} (${o.variant}) is available again: ${o.url}`,
    };
  },
};

export type TemplateName = keyof typeof templates;
