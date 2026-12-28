import { Prisma } from "@prisma/client";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { logger } from "@/lib/logger";
import { fromMinor } from "@/lib/currency";
import { getQueue, queueAvailable, QUEUES } from "@/lib/queue";
import { AdminError } from "@/lib/http/admin-error";
import { sign, unsubscribeToken, verify } from "@/lib/security/sign";
import { deliver } from "../email/transport";
import { getRates } from "../catalog/service";
import { PAID_STATUSES } from "../orders/state";
import { audit } from "../staff/audit";
import { blocksSchema, renderCampaign, type Block, type ProductCard } from "./blocks";
import { rulesSchema, segmentWhere } from "./rules";
import { usdMinor } from "./rfm";

type Actor = { id: string; ip: string | null };

/** Orders placed within this window after a click count towards the campaign's attributed GMV. */
export const ATTRIBUTION_DAYS = 7;

export const campaignInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  subject: z.string().trim().min(2).max(140),
  preheader: z.string().trim().max(200).nullish(),
  blocks: blocksSchema,
  segmentId: z.uuid().nullish(),
});
export type CampaignInput = z.infer<typeof campaignInputSchema>;

const site = () => BRAND.siteUrl.replace(/\/$/, "");
const EDITABLE = ["draft", "scheduled"];

/** Looks up the products that product blocks name (active ones only). */
export async function resolveProducts(blocks: Block[]): Promise<Map<string, ProductCard>> {
  const slugs = [...new Set(blocks.flatMap((b) => (b.type === "product" ? [b.slug] : [])))];
  if (!slugs.length) return new Map();
  const rows = await db.product.findMany({
    where: { slug: { in: slugs }, status: "active" },
    select: { slug: true, title: true, subtitle: true, variants: { select: { price: true, currency: true }, orderBy: { price: "asc" }, take: 1 }, media: { where: { role: "primary" }, take: 1, select: { media: { select: { url: true } } } } },
  });
  return new Map(rows.map((p) => [p.slug, { slug: p.slug, title: p.title, subtitle: p.subtitle, price: p.variants[0]?.price.toFixed(2) ?? "0.00", currency: p.variants[0]?.currency ?? "USD", imageUrl: p.media[0]?.media.url ?? null }]));
}

async function assertProducts(blocks: Block[]) {
  const found = await resolveProducts(blocks);
  const missing = blocks.flatMap((b) => (b.type === "product" && !found.has(b.slug) ? [b.slug] : []));
  if (missing.length) throw new AdminError("unknown_product", `No active product with the slug ${missing[0]}.`, 422);
}

export async function previewCampaign(input: Pick<CampaignInput, "subject" | "preheader" | "blocks">) {
  return renderCampaign({ ...input, products: await resolveProducts(input.blocks), firstName: "Clara", unsubscribeUrl: `${site()}/en/unsubscribe` });
}

export async function listCampaigns() {
  const rows = await db.campaign.findMany({ orderBy: [{ updatedAt: "desc" }], include: { segment: { select: { id: true, name: true } }, _count: { select: { recipients: true } } } });
  return rows;
}

export async function getCampaign(id: string) {
  const c = await db.campaign.findUniqueOrThrow({ where: { id }, include: { segment: { select: { id: true, name: true, memberCount: true } } } });
  return { ...c, blocks: blocksSchema.catch([]).parse(c.blocks) };
}

export async function createCampaign(input: CampaignInput, actor: Actor) {
  await assertProducts(input.blocks);
  return db.$transaction(async (tx) => {
    const c = await tx.campaign.create({ data: { name: input.name, subject: input.subject, preheader: input.preheader ?? null, blocks: input.blocks as Prisma.InputJsonValue, bodyHtml: "", segmentId: input.segmentId ?? null, stats: {} } });
    await audit({ actorId: actor.id, action: "campaign.created", entity: "campaign", entityId: c.id, diff: { name: c.name, subject: c.subject }, ip: actor.ip }, tx);
    return c;
  });
}

export async function updateCampaign(id: string, input: CampaignInput, actor: Actor) {
  await assertProducts(input.blocks);
  return db.$transaction(async (tx) => {
    const before = await tx.campaign.findUniqueOrThrow({ where: { id } });
    if (!EDITABLE.includes(before.status)) throw new AdminError("locked", "A campaign that has been sent cannot be edited.", 409);
    const c = await tx.campaign.update({ where: { id }, data: { name: input.name, subject: input.subject, preheader: input.preheader ?? null, blocks: input.blocks as Prisma.InputJsonValue, segmentId: input.segmentId ?? null } });
    await audit({ actorId: actor.id, action: "campaign.updated", entity: "campaign", entityId: id, diff: { name: c.name, subject: { from: before.subject, to: c.subject }, blocks: input.blocks.length }, ip: actor.ip }, tx);
    return c;
  });
}

export const testSendSchema = z.object({ emails: z.array(z.email().toLowerCase()).min(1).max(5) });

/** Sends the campaign as it stands to up to five addresses, marked [Test], without tracking. */
export async function testSendCampaign(id: string, emails: string[], actor: Actor) {
  const c = await getCampaign(id);
  const products = await resolveProducts(c.blocks);
  for (const to of emails) {
    const msg = renderCampaign({ subject: c.subject, preheader: c.preheader, blocks: c.blocks, products, firstName: null, unsubscribeUrl: `${site()}/en/unsubscribe?t=${unsubscribeToken(to)}` });
    await deliver(to, { ...msg, subject: `[Test] ${msg.subject}` });
  }
  await audit({ actorId: actor.id, action: "campaign.test_sent", entity: "campaign", entityId: id, diff: { to: emails }, ip: actor.ip });
  return emails.length;
}

export const scheduleSchema = z.object({ at: z.iso.datetime({ offset: true }).nullish() });

/** Schedules the send (now when `at` is empty). The audience is fixed at the moment of sending. */
export async function scheduleCampaign(id: string, at: Date | null, actor: Actor) {
  return db.$transaction(async (tx) => {
    const c = await tx.campaign.findUniqueOrThrow({ where: { id } });
    if (c.status !== "draft" && c.status !== "scheduled") throw new AdminError("locked", "This campaign has already been sent.", 409);
    if (!c.segmentId) throw new AdminError("no_segment", "Choose a segment before scheduling.", 422);
    blocksSchema.parse(c.blocks);
    const when = at ?? new Date();
    if (when.getTime() < Date.now() - 60_000) throw new AdminError("in_past", "Choose a time in the future.", 422);
    const u = await tx.campaign.update({ where: { id }, data: { status: "scheduled", scheduledAt: when } });
    await audit({ actorId: actor.id, action: "campaign.scheduled", entity: "campaign", entityId: id, diff: { at: when.toISOString() }, ip: actor.ip }, tx);
    return u;
  });
}

export async function unscheduleCampaign(id: string, actor: Actor) {
  const r = await db.campaign.updateMany({ where: { id, status: "scheduled" }, data: { status: "draft", scheduledAt: null } });
  if (!r.count) throw new AdminError("locked", "Only a scheduled campaign can be unscheduled.", 409);
  await audit({ actorId: actor.id, action: "campaign.unscheduled", entity: "campaign", entityId: id, ip: actor.ip });
}

/** Clients a campaign may go to: in the segment now, not deleted, and still opted in to marketing. */
async function audience(segmentId: string) {
  const s = await db.segment.findUniqueOrThrow({ where: { id: segmentId } });
  const base: Prisma.CustomerWhereInput = s.isDynamic ? segmentWhere(rulesSchema.parse(s.rules)) : { segmentMembers: { some: { segmentId } }, deletedAt: null };
  return db.customer.findMany({ where: { AND: [base, { acceptsMarketing: true, deletedAt: null }] }, select: { id: true, email: true } });
}

/**
 * Worker job (every minute): starts campaigns whose time has come. Each client gets one recipient row
 * with its own token, then one email job; both are idempotent, so a crash mid-way can resume.
 */
/** Recipients sent per campaign per run when there is no job queue (keeps a run well inside a function's time limit). */
const INLINE_BATCH = 100;

export async function dispatchDueCampaigns(now = new Date()) {
  const due = await db.campaign.findMany({ where: { status: { in: ["scheduled", "sending"] }, scheduledAt: { lte: now } }, select: { id: true, status: true, segmentId: true } });
  let queued = 0;
  for (const c of due) {
    if (c.status === "scheduled") {
      const claimed = await db.campaign.updateMany({ where: { id: c.id, status: "scheduled" }, data: { status: "sending" } });
      if (!claimed.count) continue;
      const full = await getCampaign(c.id);
      const products = await resolveProducts(full.blocks);
      await db.campaign.update({ where: { id: c.id }, data: { bodyHtml: renderCampaign({ subject: full.subject, preheader: full.preheader, blocks: full.blocks, products }).html } });
      const people = c.segmentId ? await audience(c.segmentId) : [];
      await db.campaignRecipient.createMany({ data: people.map((p) => ({ campaignId: c.id, customerId: p.id, email: p.email, token: randomBytes(16).toString("base64url") })), skipDuplicates: true });
    }
    if (!queueAvailable()) {
      // No job queue (Vercel-only beta): send a batch now; the campaign stays "sending" until every
      // recipient is done, and the next run (every minute) carries on.
      const batch = await db.campaignRecipient.findMany({ where: { campaignId: c.id, status: "queued" }, select: { id: true }, take: INLINE_BATCH });
      for (const r of batch) {
        try {
          await sendCampaignEmail(r.id);
        } catch (err) {
          logger.warn("crm.campaign_email_failed", { recipientId: r.id, err: String(err) });
          await markRecipientFailed(r.id);
        }
      }
      queued += batch.length;
      if (await db.campaignRecipient.count({ where: { campaignId: c.id, status: "queued" } })) continue;
    } else {
      const pending = await db.campaignRecipient.findMany({ where: { campaignId: c.id, status: "queued" }, select: { id: true } });
      const q = getQueue(QUEUES.notify);
      await q.addBulk(pending.map((r) => ({ name: "campaign-email", data: { recipientId: r.id }, opts: { jobId: `campaign_${r.id}`, attempts: 3, backoff: { type: "exponential", delay: 30_000 }, removeOnComplete: 5000 } })));
      queued += pending.length;
    }
    const total = await db.campaignRecipient.count({ where: { campaignId: c.id } });
    await db.campaign.update({ where: { id: c.id }, data: { status: "sent", sentAt: new Date(), stats: { recipients: total } } });
    logger.info("crm.campaign_dispatched", { campaignId: c.id, recipients: total });
  }
  return queued;
}

export const openPixelUrl = (token: string) => `${site()}/api/v1/t/o/${token}`;
export const clickUrl = (token: string, url: string) => `${site()}/api/v1/t/c/${token}?u=${encodeURIComponent(url)}&s=${sign("click", `${token}|${url}`, 16)}`;
export const unsubscribeUrls = (email: string, token: string | null, locale = "en") => {
  const q = `t=${unsubscribeToken(email)}${token ? `&r=${token}` : ""}`;
  return { page: `${site()}/${locale}/unsubscribe?${q}`, oneClick: `${site()}/api/v1/unsubscribe?${q}` };
};

/** Worker: sends one campaign email. Consent is checked again at send time, so an unsubscribe is honoured at once. */
export async function sendCampaignEmail(recipientId: string) {
  const r = await db.campaignRecipient.findUnique({ where: { id: recipientId }, include: { campaign: true } });
  if (!r || r.status !== "queued") return "skipped";
  const customer = r.customerId ? await db.customer.findUnique({ where: { id: r.customerId }, select: { firstName: true, locale: true, acceptsMarketing: true, deletedAt: true } }) : null;
  if (!customer || !customer.acceptsMarketing || customer.deletedAt) {
    await db.campaignRecipient.update({ where: { id: r.id }, data: { status: "skipped" } });
    return "skipped";
  }
  const blocks = blocksSchema.parse(r.campaign.blocks);
  const urls = unsubscribeUrls(r.email, r.token, customer.locale);
  const msg = renderCampaign({
    subject: r.campaign.subject, preheader: r.campaign.preheader, blocks, products: await resolveProducts(blocks), firstName: customer.firstName, locale: customer.locale,
    link: (u) => clickUrl(r.token, u), openPixelUrl: openPixelUrl(r.token), unsubscribeUrl: urls.page, oneClickUrl: urls.oneClick,
  });
  try {
    const { providerId, transport } = await deliver(r.email, msg);
    await db.$transaction([
      db.campaignRecipient.update({ where: { id: r.id }, data: { status: "sent", sentAt: new Date() } }),
      db.emailLog.create({ data: { to: r.email, template: "campaign", dedupeKey: `campaign:${r.campaignId}:${r.email}`, subject: msg.subject, providerId, status: `sent:${transport}` } }),
    ]);
    return "sent";
  } catch (err) {
    logger.warn("crm.campaign_email_failed", { recipientId, err: String(err) });
    throw err;
  }
}

/** Marks recipients whose email jobs gave up as failed (called by the worker's failed handler). */
export const markRecipientFailed = (recipientId: string) => db.campaignRecipient.updateMany({ where: { id: recipientId, status: "queued" }, data: { status: "failed" } });

export async function trackOpen(token: string) {
  await db.campaignRecipient.updateMany({ where: { token, openedAt: null }, data: { openedAt: new Date() } });
}

/** Returns where to send the client, or null if the link was not one we signed. A click also counts as an open. */
export async function trackClick(token: string, url: string | null, sig: string | null) {
  if (!url || !verify("click", `${token}|${url}`, sig, 16) || !/^https?:\/\//i.test(url)) return null;
  const now = new Date();
  await db.campaignRecipient.updateMany({ where: { token, clickedAt: null }, data: { clickedAt: now } });
  await db.campaignRecipient.updateMany({ where: { token, openedAt: null }, data: { openedAt: now } });
  return url;
}

/** Unsubscribe from marketing (link, one-click or mailto handled by Client Care): writes the consent at once. */
export async function unsubscribe(email: string, recipientToken: string | null, ip: string | null | undefined) {
  const addr = email.toLowerCase();
  await db.$transaction([
    db.customer.updateMany({ where: { email: addr }, data: { acceptsMarketing: false } }),
    db.consent.create({ data: { email: addr, customerId: (await db.customer.findUnique({ where: { email: addr }, select: { id: true } }))?.id ?? null, type: "newsletter", granted: false, ip: ip ?? null } }),
    ...(recipientToken ? [db.campaignRecipient.updateMany({ where: { token: recipientToken, email: addr, unsubscribedAt: null }, data: { unsubscribedAt: new Date() } })] : []),
    db.auditLog.create({ data: { action: "newsletter.unsubscribed", entity: "consent", entityId: addr, ip: ip ?? null } }),
  ]);
}

/** Delivery, engagement and attributed GMV (USD at today's rates; paid orders within 7 days of a click). */
export async function campaignStats(id: string) {
  const [counts, clicked] = await Promise.all([
    db.campaignRecipient.groupBy({ by: ["status"], where: { campaignId: id }, _count: true }),
    db.campaignRecipient.findMany({ where: { campaignId: id, clickedAt: { not: null } }, select: { email: true, clickedAt: true } }),
  ]);
  const [opened, unsubscribed] = await Promise.all([
    db.campaignRecipient.count({ where: { campaignId: id, openedAt: { not: null } } }),
    db.campaignRecipient.count({ where: { campaignId: id, unsubscribedAt: { not: null } } }),
  ]);
  const by = Object.fromEntries(counts.map((c) => [c.status, c._count]));
  let gmv = 0n;
  const orderIds = new Set<string>();
  if (clicked.length) {
    const rates = (await getRates().catch(() => ({}))) as Record<string, string>;
    const orders = await db.order.findMany({
      where: { status: { in: [...PAID_STATUSES] }, OR: clicked.map((c) => ({ email: c.email, createdAt: { gte: c.clickedAt!, lte: new Date(c.clickedAt!.getTime() + ATTRIBUTION_DAYS * 86_400_000) } })) },
      select: { id: true, grandTotal: true, currency: true },
    });
    for (const o of orders) {
      orderIds.add(o.id);
      gmv += usdMinor(o.grandTotal, o.currency, rates);
    }
  }
  const total = Object.values(by).reduce((a, b) => a + b, 0);
  return { recipients: total, sent: by.sent ?? 0, queued: by.queued ?? 0, failed: by.failed ?? 0, skipped: by.skipped ?? 0, opened, clicked: clicked.length, unsubscribed, orders: orderIds.size, attributedGmvUsd: fromMinor(gmv) };
}
