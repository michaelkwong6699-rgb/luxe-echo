/**
 * Seed entrypoint. `SEED_PROFILE=dev` (default) adds sample clients and reviews for local
 * development. `SEED_PROFILE=staging` seeds the catalogue only. Never seed `dev` into
 * staging or production (DECISIONS.md, M1 technical choices).
 *
 * Idempotent. Products that already exist are left alone, because the admin (M4) now owns catalogue
 * edits; `SEED_RESET=true` rewrites them from the seed data (local development only).
 */
import { PrismaClient, Prisma } from "@prisma/client";
import { placeholderUrl, pickGround } from "../../modules/cms/placeholder";
import {
  SEED_CATEGORIES,
  SEED_COLLECTIONS,
  SEED_PRODUCTS,
  measurementsFor,
  qcChecklist,
  type SeedProduct,
} from "./catalog";
import { SAMPLE_REVIEWS } from "./reviews";
import { hashPassword } from "../../modules/auth/crypto";
import { DEV_STAFF_PASSWORD, DEV_STAFF_ROLES, devTotpSecret } from "./staff";
import { isPublicSite } from "../../lib/release-guard";
import { DEV_LEADS, DEV_TICKETS, SEED_AUTOMATIONS, SEED_MACROS, SEED_SEGMENTS } from "./crm";
import { AVAILABILITY_KEY, DEFAULT_AVAILABILITY, slaDue } from "../../modules/crm/defaults";

const db = new PrismaClient();
const profile = (process.env.SEED_PROFILE ?? "dev") as "dev" | "staging";

/** Deterministic pseudo-random stock so reseeding is stable. */
function stockFor(sku: string): number {
  let h = 0;
  for (const ch of sku) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const n = h % 9;
  return n === 0 ? 0 : n; // ~1 in 9 variants sold out, to exercise "Notify me"
}

function skuFor(p: SeedProduct, colourIdx: number, size: string | null): string {
  const base = p.slug.split("-").map((w) => w.slice(0, 3).toUpperCase()).join("");
  const col = p.colours[colourIdx]!.name.slice(0, 3).toUpperCase();
  return ["LE", base, col, size?.replace("/", "") ?? "OS"].join("-");
}

async function seedCatalogue() {
  const categories = new Map<string, string>();
  for (const [position, c] of SEED_CATEGORIES.entries()) {
    const row = await db.category.upsert({
      where: { slug: c.slug },
      create: { ...c, position },
      update: { name: c.name, description: c.description, position },
    });
    categories.set(c.slug, row.id);
  }

  const collections = new Map<string, string>();
  for (const [position, c] of SEED_COLLECTIONS.entries()) {
    const row = await db.collection.upsert({
      where: { slug: c.slug },
      create: { ...c, position },
      update: { title: c.title, description: c.description, position },
    });
    collections.set(c.slug, row.id);
  }

  const publishedBase = Date.UTC(2026, 10, 1);
  const reset = process.env.SEED_RESET === "true";
  for (const [i, p] of SEED_PRODUCTS.entries()) {
    if (!reset && (await db.product.findUnique({ where: { slug: p.slug }, select: { id: true } }))) continue;
    const product = await db.product.upsert({
      where: { slug: p.slug },
      create: {
        slug: p.slug,
        status: "active",
        title: p.title,
        subtitle: p.subtitle,
        description: p.description,
        categoryId: categories.get(p.category)!,
        collectionLine: p.line,
        material: p.material,
        origin: null, // must come from real supplier documentation (DECISIONS.md)
        atelier: null,
        craftHours: p.craftHours,
        editionSize: p.editionSize,
        careInstructions: "Store in the dust bag away from direct light. Condition leather twice a year; our Client Care team can advise.",
        qcChecklist: qcChecklist(p.category),
        seoTitle: `${p.title} — ${p.subtitle} | Luxe Echo`,
        seoDescription: p.description.slice(0, 155),
        publishedAt: new Date(publishedBase + (SEED_PRODUCTS.length - i) * 86_400_000),
      },
      update: {
        title: p.title,
        subtitle: p.subtitle,
        description: p.description,
        categoryId: categories.get(p.category)!,
        collectionLine: p.line,
        material: p.material,
        craftHours: p.craftHours,
        editionSize: p.editionSize,
        qcChecklist: qcChecklist(p.category),
        status: "active",
      },
    });

    // Replace children so reseeding reflects catalogue edits.
    await db.variant.deleteMany({ where: { productId: product.id, cartItems: { none: {} }, orderItems: { none: {} } } });
    await db.productMedia.deleteMany({ where: { productId: product.id } });
    await db.collectionProduct.deleteMany({ where: { productId: product.id } });

    const sizes = p.sizes ?? [null];
    let position = 0;
    const variants: Prisma.VariantCreateManyInput[] = [];
    for (const [ci, colour] of p.colours.entries()) {
      for (const size of sizes) {
        const sku = skuFor(p, ci, size);
        variants.push({
          productId: product.id,
          sku,
          size,
          color: colour.name,
          colorHex: `#${colour.hex}`,
          price: new Prisma.Decimal(p.price),
          currency: "USD",
          stock: stockFor(sku),
          measurements: measurementsFor(p, size),
          position: position++,
        });
      }
    }
    await db.variant.createMany({ data: variants, skipDuplicates: true });

    // Media: per colour a main 4:5 image, plus a second angle and a square detail for the first colour.
    const shots: { key: string; url: string; role: string; color: string; w: number; h: number; alt: string }[] = [];
    for (const [ci, colour] of p.colours.entries()) {
      const ground = pickGround(colour.hex, i + ci);
      shots.push({
        key: `seed/${p.slug}/${colour.hex}/main`,
        url: placeholderUrl({ kind: p.kind, color: colour.hex, ground }),
        role: ci === 0 ? "primary" : "colour",
        color: colour.name,
        w: 1600, h: 2000,
        alt: `${p.title} in ${colour.name.toLowerCase()}`,
      });
      if (ci === 0) {
        shots.push({
          key: `seed/${p.slug}/${colour.hex}/angle`,
          url: placeholderUrl({ kind: p.kind, color: colour.hex, ground: pickGround(colour.hex, i + 1), flip: true }),
          role: "secondary",
          color: colour.name,
          w: 1600, h: 2000,
          alt: `${p.title} in ${colour.name.toLowerCase()}, second view`,
        });
        shots.push({
          key: `seed/${p.slug}/${colour.hex}/detail`,
          url: placeholderUrl({ kind: p.kind, color: colour.hex, ground, detail: true }),
          role: "detail",
          color: colour.name,
          w: 1600, h: 1600,
          alt: `${p.title}, detail of the finish`,
        });
      }
    }
    for (const [pos, s] of shots.entries()) {
      const asset = await db.mediaAsset.upsert({
        where: { key: s.key },
        create: { key: s.key, url: s.url, width: s.w, height: s.h, alt: { en: s.alt }, mimeType: "image/svg+xml", sizeBytes: 0 },
        update: { url: s.url, width: s.w, height: s.h, alt: { en: s.alt } },
      });
      await db.productMedia.create({ data: { productId: product.id, mediaId: asset.id, role: s.role, color: s.color, position: pos } });
    }

    for (const [pos, slug] of p.collections.entries()) {
      await db.collectionProduct.create({
        data: { collectionId: collections.get(slug)!, productId: product.id, position: i * 10 + pos },
      });
    }
  }
}

async function seedSettings() {
  const settings: Record<string, Prisma.InputJsonValue> = {
    "store.name": "Luxe Echo",
    "store.currency": "USD",
    "store.locales": ["en", "de", "fr", "es", "it", "nl"],
    "shipping.complimentaryExpress": true,
    "payments.statementDescriptor": "LUXEECHO",
    "payments.failover": { onTechnicalErrorOnly: true, maxHops: 1 },
    "risk.manualReviewThreshold": 50,
  };
  for (const [key, value] of Object.entries(settings)) {
    await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
}

/**
 * Reference FX rates (USD base) so prices can be displayed in EUR/GBP/CHF before the
 * hourly fx-refresh job is connected to a provider (DECISIONS.md, M2).
 */
async function seedCurrencyRates() {
  const rates: Record<string, string> = { USD: "1", EUR: "0.92", GBP: "0.79", CHF: "0.88" };
  for (const [quote, rate] of Object.entries(rates)) {
    await db.currencyRate.upsert({
      where: { base_quote: { base: "USD", quote } },
      create: { base: "USD", quote, rate: new Prisma.Decimal(rate), fetchedAt: new Date() },
      update: {},
    });
  }
}

async function seedDevSamples() {
  // Private-client invite code for testing the bag's code field (dev only).
  await db.discount.upsert({
    where: { code: "ATELIER-PREVIEW" },
    create: { code: "ATELIER-PREVIEW", type: "percent", value: new Prisma.Decimal("10.00"), active: true },
    update: {},
  });

  for (const r of SAMPLE_REVIEWS) {
    const product = await db.product.findUniqueOrThrow({ where: { slug: r.productSlug } });
    const customer = await db.customer.upsert({
      where: { email: r.email },
      create: { email: r.email, firstName: r.firstName, lastName: r.lastName, locale: "en", tags: ["sample"] },
      update: {},
    });
    await db.review.deleteMany({ where: { productId: product.id, customerId: customer.id } });
    await db.review.create({
      data: {
        productId: product.id,
        customerId: customer.id,
        authorName: `${r.firstName} ${r.lastName.charAt(0)}.`,
        rating: r.rating,
        title: r.title,
        body: r.body,
        photos: r.photos,
        status: "approved",
        verified: true,
      },
    });
  }
}

/** CRM defaults (every profile). Rows the team has since edited are left alone: only missing ones are created. */
async function seedCrm() {
  for (const m of SEED_MACROS) await db.ticketMacro.upsert({ where: { name: m.name }, create: m, update: {} });
  for (const s of SEED_SEGMENTS) {
    if (await db.segment.findFirst({ where: { name: s.name }, select: { id: true } })) continue;
    await db.segment.create({ data: { name: s.name, description: s.description, isDynamic: s.isDynamic, rules: s.rules as unknown as Prisma.InputJsonValue } });
  }
  for (const a of SEED_AUTOMATIONS) {
    if (await db.automation.findFirst({ where: { name: a.name }, select: { id: true } })) continue;
    await db.automation.create({ data: { name: a.name, trigger: a.trigger, conditions: a.conditions as unknown as Prisma.InputJsonValue, actions: a.actions as unknown as Prisma.InputJsonValue, delayMinutes: a.delayMinutes, enabled: false } });
  }
  await db.setting.upsert({ where: { key: AVAILABILITY_KEY }, create: { key: AVAILABILITY_KEY, value: DEFAULT_AVAILABILITY as unknown as Prisma.InputJsonValue }, update: {} });
}

/** Dev-only sample leads and tickets on the sample clients. */
async function seedDevCrm() {
  const owner = await db.staffUser.findUnique({ where: { email: "manager@luxeecho.test" }, select: { id: true } });
  for (const [i, l] of DEV_LEADS.entries()) {
    if (await db.lead.findFirst({ where: { email: l.email }, select: { id: true } })) continue;
    const customer = await db.customer.findUnique({ where: { email: l.email }, select: { id: true } });
    await db.lead.create({ data: { ...l, value: new Prisma.Decimal(l.value), customerId: customer?.id ?? null, ownerId: owner?.id ?? null, position: i, stageAt: new Date(Date.now() - (i + 1) * 2 * 86_400_000) } });
  }
  for (const t of DEV_TICKETS) {
    if (await db.ticket.findFirst({ where: { email: t.email, subject: t.subject }, select: { id: true } })) continue;
    const customer = await db.customer.findUnique({ where: { email: t.email }, select: { id: true } });
    await db.ticket.create({ data: { email: t.email, name: t.name, subject: t.subject, channel: t.channel, priority: t.priority, status: "open", slaDueAt: slaDue(t.priority), customerId: customer?.id ?? null, messages: { create: { authorType: "customer", body: t.body } } } });
  }
}

/** Dev-only staff accounts, one per role (see ./staff.ts). */
async function seedDevStaff() {
  const passwordHash = await hashPassword(DEV_STAFF_PASSWORD);
  for (const role of DEV_STAFF_ROLES) {
    const email = `${role}@luxeecho.test`;
    const data = { name: `${role[0]!.toUpperCase()}${role.slice(1)} (dev)`, role, passwordHash, twoFactorSecret: devTotpSecret(role), twoFactorEnabledAt: new Date(), twoFactorLastStep: null, active: true };
    await db.staffUser.upsert({ where: { email }, create: { email, ...data }, update: data });
  }
}

async function main() {
  const t0 = Date.now();
  // Sample clients and the dev staff accounts (known password) must never reach a public site.
  if (profile === "dev" && isPublicSite(process.env.SITE_URL)) throw new Error("SEED_PROFILE=dev on a public site. Use SEED_PROFILE=staging.");
  await seedCatalogue();
  await seedSettings();
  await seedCurrencyRates();
  await seedCrm();
  if (profile === "dev") {
    await seedDevSamples();
    await seedDevStaff();
    await seedDevCrm();
  }
  const [products, variants, media] = await Promise.all([db.product.count(), db.variant.count(), db.mediaAsset.count()]);
  console.log(JSON.stringify({ msg: "seed complete", profile, products, variants, media, ms: Date.now() - t0 }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
