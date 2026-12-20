import { BRAND } from "@/lib/brand";
import { formatMoney } from "@/lib/currency";
import { esc, layout } from "./layout";

export interface Rendered {
  subject: string;
  html: string;
  text: string;
  /** Extra headers, e.g. List-Unsubscribe on marketing mail. */
  headers?: Record<string, string>;
  /** Small attachments, e.g. a calendar invitation (content base64). */
  attachments?: { filename: string; contentType: string; content: string }[];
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
const SIGN_OFF = `— Client Care, Luxe Echo · ${BRAND.careEmail}`;
const greet = (name: string | null | undefined) => (name?.trim() ? `Dear ${esc(name.trim())},` : "Dear client,");
/** Plain text from Client Care as paragraphs, escaped. */
const paragraphs = (text: string) => text.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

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

/**
 * RFC 8058 headers for marketing mail. The page link (/<locale>/unsubscribe?t=…) becomes the one-click
 * endpoint (/api/v1/unsubscribe?t=…), which mail providers POST to.
 */
function unsubscribeHeaders(pageUrl: string): Record<string, string> {
  const u = new URL(pageUrl);
  u.pathname = "/api/v1/unsubscribe";
  return { "List-Unsubscribe": `<${u.toString()}>, <mailto:${BRAND.careEmail}?subject=unsubscribe>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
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
  /* ── Client Care (M5) ─────────────────────────────────────────── */

  ticketReceived(o: { ref: string; name: string | null; subject: string; url: string }): Rendered {
    const body = `<p style="margin:0">${greet(o.name)}</p><p>Thank you for writing to us. Your message, “${esc(o.subject)}”, is with Client Care as <strong>${esc(o.ref)}</strong>, and a member of the team will answer personally.</p><p>You can follow the conversation and add to it at any time.</p>`;
    return {
      subject: `[${o.ref}] We have your message`,
      html: layout({ preheader: "Client Care will answer personally.", heading: "We have your message.", body, cta: { label: "View the conversation", url: o.url } }),
      text: `${o.ref}: we have your message and Client Care will answer personally.\n\n${o.url}\n\n${SIGN_OFF}`,
    };
  },

  ticketReply(o: { ref: string; subject: string; name: string | null; body: string; url: string }): Rendered {
    const body = `<p style="margin:0">${greet(o.name)}</p>${paragraphs(o.body)}<p style="color:#7A746B;font-size:13px;margin-top:32px">Reply to this email or use the link below to answer.</p>`;
    return {
      subject: `[${o.ref}] ${o.subject}`,
      html: layout({ preheader: o.body.slice(0, 90), heading: "From Client Care.", body, cta: { label: "View the conversation", url: o.url } }),
      text: `${o.body}\n\n${o.url}\n\n${SIGN_OFF}`,
    };
  },

  ticketEscalated(o: { ref: string; subject: string; overdueMinutes: number; url: string }): Rendered {
    const body = `<p style="margin:0"><strong>${esc(o.ref)}</strong>, “${esc(o.subject)}”, has waited ${o.overdueMinutes} minutes past its response time and has been escalated.</p>`;
    return {
      subject: `Escalated: ${o.ref} ${o.subject}`,
      html: layout({ preheader: "A client is waiting.", heading: "A client is waiting.", body, cta: { label: "Open the ticket", url: o.url } }),
      text: `${o.ref} (${o.subject}) is ${o.overdueMinutes} minutes past its response time.\n${o.url}`,
    };
  },

  paymentAlert(o: { failed: number; total: number; ratePct: number; windowMinutes: number; byProvider: string; url: string }): Rendered {
    const body = `<p style="margin:0">${o.failed} of ${o.total} payment attempts failed in the last ${o.windowMinutes} minutes (${o.ratePct}%).</p><p>By provider: ${esc(o.byProvider)}.</p><p>Check the providers' status pages and the error log. Issuer and risk declines are normal in small numbers; a sudden rise usually means a technical fault.</p>`;
    return {
      subject: `Payment alert: ${o.ratePct}% of payments failing`,
      html: layout({ preheader: "Payments are failing more often than usual.", heading: "Payments are failing more often than usual.", body, cta: { label: "Open orders", url: o.url } }),
      text: `${o.failed} of ${o.total} payment attempts failed in the last ${o.windowMinutes} minutes (${o.ratePct}%). By provider: ${o.byProvider}.\n${o.url}`,
    };
  },

  appointmentRequested(o: { name: string; when: string; topic: string; url: string }): Rendered {
    const body = `<p style="margin:0">${greet(o.name)}</p><p>Thank you for asking for an appointment with Client Care on <strong>${esc(o.when)}</strong> (${esc(o.topic)}).</p><p>A member of the team will confirm it shortly and send you a calendar invitation with the link for the video call.</p>`;
    return {
      subject: "Your appointment request",
      html: layout({ preheader: "We will confirm it shortly.", heading: "Your appointment request.", body, cta: { label: "View or change", url: o.url } }),
      text: `We have your request for ${o.when} (${o.topic}). We will confirm it shortly.\n${o.url}\n\n${SIGN_OFF}`,
    };
  },

  appointmentConfirmed(o: { name: string; when: string; topic: string; with: string | null; meetingUrl: string | null; url: string; ics: string; updated: boolean }): Rendered {
    const body = `<p style="margin:0">${greet(o.name)}</p><p>${o.updated ? "Your appointment has a new time" : "Your appointment is confirmed"}: <strong>${esc(o.when)}</strong>${o.with ? `, with ${esc(o.with)}` : ""}.</p><p>Topic: ${esc(o.topic)}</p>${o.meetingUrl ? `<p>Video call: <a href="${esc(o.meetingUrl)}" style="color:#121110">${esc(o.meetingUrl)}</a></p>` : ""}<p>The calendar invitation is attached.</p>`;
    return {
      subject: o.updated ? "Your appointment has a new time" : "Your appointment is confirmed",
      html: layout({ preheader: o.when, heading: o.updated ? "A new time." : "We look forward to it.", body, cta: { label: "View or change", url: o.url } }),
      text: `${o.updated ? "New time" : "Confirmed"}: ${o.when}${o.with ? ` with ${o.with}` : ""}.\nTopic: ${o.topic}\n${o.meetingUrl ? `Video call: ${o.meetingUrl}\n` : ""}${o.url}\n\n${SIGN_OFF}`,
      attachments: [{ filename: "invite.ics", contentType: "text/calendar; method=REQUEST; charset=UTF-8", content: Buffer.from(o.ics).toString("base64") }],
    };
  },

  appointmentCancelled(o: { name: string; when: string; url: string; ics: string }): Rendered {
    const body = `<p style="margin:0">${greet(o.name)}</p><p>Your appointment on <strong>${esc(o.when)}</strong> is cancelled. If you would like another time, you are welcome to choose one.</p>`;
    return {
      subject: "Your appointment is cancelled",
      html: layout({ preheader: o.when, heading: "Appointment cancelled.", body, cta: { label: "Choose another time", url: o.url } }),
      text: `Your appointment on ${o.when} is cancelled.\n${o.url}\n\n${SIGN_OFF}`,
      attachments: [{ filename: "cancel.ics", contentType: "text/calendar; method=CANCEL; charset=UTF-8", content: Buffer.from(o.ics).toString("base64") }],
    };
  },

  appointmentReminder(o: { name: string; when: string; meetingUrl: string | null; url: string }): Rendered {
    const body = `<p style="margin:0">${greet(o.name)}</p><p>A reminder of your appointment with Client Care: <strong>${esc(o.when)}</strong>.</p>${o.meetingUrl ? `<p>Video call: <a href="${esc(o.meetingUrl)}" style="color:#121110">${esc(o.meetingUrl)}</a></p>` : ""}`;
    return {
      subject: "Your appointment tomorrow",
      html: layout({ preheader: o.when, heading: "Until tomorrow.", body, cta: { label: "View or change", url: o.url } }),
      text: `A reminder of your appointment: ${o.when}.\n${o.meetingUrl ?? ""}\n${o.url}\n\n${SIGN_OFF}`,
    };
  },

  abandonedBag(o: { name: string | null; second: boolean; items: { title: string; variant: string | null }[]; url: string; unsubscribeUrl: string }): Rendered {
    const list = o.items.slice(0, 4).map((i) => `<li style="margin:4px 0">${esc(i.title)}${i.variant ? ` <span style="color:#7A746B">${esc(i.variant)}</span>` : ""}</li>`).join("");
    const body = `<p style="margin:0">${greet(o.name)}</p><p>${o.second ? "We are still keeping your selection for you." : "We have kept your selection for you, just as you left it."}</p><ul style="padding-left:18px;margin:16px 0">${list}</ul><p>Runs are small, so we can't hold pieces indefinitely. If you have a question about size, material or delivery, Client Care is happy to help.</p><p style="color:#7A746B;font-size:12px;margin-top:32px"><a href="${esc(o.unsubscribeUrl)}" style="color:#7A746B">Stop these reminders</a></p>`;
    return {
      subject: o.second ? "Still keeping your selection" : "We kept your selection for you",
      html: layout({ preheader: "Your selection, as you left it.", heading: "Kept for you.", body, cta: { label: "Return to your bag", url: o.url } }),
      text: `We have kept your selection for you:\n${o.items.map((i) => `- ${i.title}${i.variant ? ` (${i.variant})` : ""}`).join("\n")}\n\n${o.url}\n\nStop these reminders: ${o.unsubscribeUrl}\n\n${SIGN_OFF}`,
      headers: unsubscribeHeaders(o.unsubscribeUrl),
    };
  },

  reviewRequest(o: { name: string | null; number: string; items: string[]; url: string }): Rendered {
    const body = `<p style="margin:0">${greet(o.name)}</p><p>Your order ${esc(o.number)} arrived two weeks ago. Now that you have lived with ${o.items.length > 1 ? "your pieces" : `your ${esc(o.items[0] ?? "piece")}`} a little, we would value a few words on how it wears, for us and for other clients.</p>`;
    return {
      subject: "How is it wearing?",
      html: layout({ preheader: "A few words, if you have a moment.", heading: "How is it wearing?", body, cta: { label: "Write a review", url: o.url } }),
      text: `How is your order ${o.number} wearing? We would value a few words:\n${o.url}\n\n${SIGN_OFF}`,
    };
  },

  aftercareReminder(o: { name: string | null; items: string[]; url: string }): Rendered {
    const body = `<p style="margin:0">${greet(o.name)}</p><p>Six months with ${o.items.length > 1 ? "your pieces" : `your ${esc(o.items[0] ?? "piece")}`}. A little care now keeps it for years: condition full-grain leather lightly with a neutral balm, store bags stuffed and in their dust bag, and rest shoes on cedar trees between wears.</p><p>Edges, stitching or soles that need attention can come back to the atelier. Aftercare is for as long as you own the piece.</p>`;
    return {
      subject: "Six months on: caring for your piece",
      html: layout({ preheader: "A little care keeps it for years.", heading: "Made to be kept.", body, cta: { label: "Read the aftercare guide", url: o.url } }),
      text: `Six months on: a little care keeps your piece for years.\n${o.url}\n\n${SIGN_OFF}`,
    };
  },

  automationMessage(o: { subject: string; heading: string; body: string; name: string | null; cta: { label: string; url: string } | null; unsubscribeUrl: string | null }): Rendered {
    const foot = o.unsubscribeUrl ? `<p style="color:#7A746B;font-size:12px;margin-top:32px"><a href="${esc(o.unsubscribeUrl)}" style="color:#7A746B">Unsubscribe</a></p>` : "";
    return {
      subject: o.subject,
      html: layout({ preheader: o.body.slice(0, 90), heading: o.heading, body: `${paragraphs(o.body)}${foot}`, cta: o.cta ?? undefined }),
      text: `${o.body}${o.cta ? `\n\n${o.cta.label}: ${o.cta.url}` : ""}${o.unsubscribeUrl ? `\n\nUnsubscribe: ${o.unsubscribeUrl}` : ""}\n\n${SIGN_OFF}`,
      ...(o.unsubscribeUrl && { headers: unsubscribeHeaders(o.unsubscribeUrl) }),
    };
  },
};

export type TemplateName = keyof typeof templates;
