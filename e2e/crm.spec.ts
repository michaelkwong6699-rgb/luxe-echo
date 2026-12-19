import { PrismaClient } from "@prisma/client";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { DEV_STAFF_PASSWORD, devTotpSecret } from "../src/db/seed/staff";
import { timeStep, totpAt } from "../src/modules/staff/totp";

/**
 * CRM (M5) end to end: segment → campaign (test send, real send, open, click, unsubscribe); Client Care form →
 * staff reply with a saved reply → client reply; appointment booking → confirmation with calendar invite →
 * client move and cancel; lead kanban; an automation firing on registration. Desktop only, in order.
 */
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL ?? "postgresql://luxe:luxe@localhost:5432/luxe_echo" });
const ts = Date.now();
const clientEmail = `crm-${ts}@example.com`;
const tag = `e2e-${ts}`;

test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "The admin is a desktop tool; the client pages are covered on desktop here.");
test.setTimeout(180_000);

const contexts = new Map<string, BrowserContext>();
test.afterAll(async () => {
  for (const c of contexts.values()) await c.close();
  await db.automation.deleteMany({ where: { name: { startsWith: "E2E " } } });
  await db.$disconnect();
});

const settled = (page: Page) => expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const usedSteps = new Map<string, number>();
async function code(secret: string) {
  for (;;) {
    const step = timeStep();
    if (step > (usedSteps.get(secret) ?? -1)) {
      usedSteps.set(secret, step);
      return totpAt(secret, step);
    }
    await sleep(31_000 - (Date.now() % 30_000));
  }
}

async function as(browser: Browser, role: string): Promise<Page> {
  const existing = contexts.get(role);
  if (existing) return existing.newPage();
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  contexts.set(role, ctx);
  const page = await ctx.newPage();
  await page.goto("/admin/login");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(`${role}@luxeecho.test`);
  await page.getByLabel("Password").fill(DEV_STAFF_PASSWORD);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByTestId("admin-verify")).toBeVisible();
  await page.getByLabel("Authentication code").fill(await code(devTotpSecret(role)));
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/admin$/);
  return page;
}

async function open(page: Page, url: string) {
  await page.goto(url);
  await settled(page);
}

type Mail = { ID: string; Subject: string; Text: string; HTML: string; Attachments: { FileName: string; ContentType: string }[] };
async function mail(to: string, subject: RegExp, tries = 60): Promise<Mail> {
  for (let i = 0; i < tries; i++) {
    const list = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as { messages: { ID: string; Subject: string }[] };
    const hit = list.messages?.find((m) => subject.test(m.Subject));
    if (hit) return (await (await fetch(`${MAILPIT}/api/v1/message/${hit.ID}`)).json()) as Mail;
    await sleep(1000);
  }
  throw new Error(`no "${subject}" email for ${to}`);
}

/** Links in emails use SITE_URL; point them at the server under test. */
const local = (url: string) => {
  const u = new URL(url.replace(/&amp;/g, "&"));
  return `${u.pathname}${u.search}`;
};
const linkIn = (text: string, path: RegExp) => {
  const m = text.match(new RegExp(`https?://[^\\s"'<>]*${path.source}[^\\s"'<>]*`));
  if (!m) throw new Error(`no link matching ${path} in email`);
  return local(m[0]);
};

test("CRM pages open for the manager", async ({ browser }) => {
  const page = await as(browser, "manager");
  for (const [url, title] of [
    ["/admin/crm/leads", "Leads"], ["/admin/crm/segments", "Segments"], ["/admin/crm/campaigns", "Campaigns"], ["/admin/crm/automations", "Automations"],
    ["/admin/tickets", "Tickets"], ["/admin/tickets/macros", "Saved replies"], ["/admin/appointments", "Appointments"], ["/admin/appointments/availability", "Opening hours"],
  ] as const) {
    await open(page, url);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  }
  // Seeded defaults are there.
  await open(page, "/admin/crm/segments");
  await expect(page.getByTestId("segment-row").filter({ hasText: "Champions" })).toBeVisible();
  await open(page, "/admin/crm/automations");
  await expect(page.getByTestId("automation-row").filter({ hasText: "Welcome a new client" })).toContainText("off");
  // Support has Client Care and appointments, not marketing.
  const support = await as(browser, "support");
  await open(support, "/admin");
  await expect(support.getByRole("link", { name: "Client Care" })).toBeVisible();
  await expect(support.getByRole("link", { name: "Campaigns" })).toHaveCount(0);
  const res = await support.goto("/admin/crm/campaigns");
  expect(res?.status()).toBe(403);
});

test("segment → campaign: test send, send, open, click and unsubscribe", async ({ browser }) => {
  await db.customer.create({ data: { email: clientEmail, firstName: "Clara", lastName: "Test", acceptsMarketing: true, tags: [tag], locale: "en" } });
  const page = await as(browser, "manager");

  // A static segment of clients carrying the tag.
  await open(page, "/admin/crm/segments/new");
  await page.getByTestId("segment-name").fill(`E2E ${tag}`);
  await page.getByTestId("segment-static").check();
  await page.getByTestId("rule-add").click();
  await page.getByTestId("rule-field").selectOption("tag");
  await page.getByTestId("rule-value").fill(tag);
  await expect(page.getByTestId("segment-preview-count")).toHaveText("1");
  await page.getByTestId("segment-save").click();
  await expect(page).toHaveURL(/\/admin\/crm\/segments\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("segment-member")).toContainText(clientEmail);

  // The campaign, with a product card.
  await open(page, "/admin/crm/campaigns/new");
  await page.getByTestId("campaign-name").fill(`E2E campaign ${ts}`);
  await page.getByTestId("campaign-segment").selectOption({ label: `E2E ${tag} (1)` });
  const subject = `A private preview ${ts}`;
  await page.getByTestId("campaign-subject").fill(subject);
  await page.getByTestId("add-block-product").click();
  await expect(page.frameLocator('[data-testid="campaign-preview"]').getByText("Dear Clara")).toBeVisible();
  await page.getByTestId("campaign-save").click();
  await expect(page).toHaveURL(/\/admin\/crm\/campaigns\/[0-9a-f-]{36}$/);
  const campaignId = page.url().split("/").pop()!;

  // Test send: marked [Test], no tracking.
  const tester = `crm-test-${ts}@example.com`;
  await page.getByTestId("campaign-test-to").fill(tester);
  await page.getByTestId("campaign-test-send").click();
  await expect(page.getByTestId("campaign-send-msg")).toContainText("Test sent");
  const test1 = await mail(tester, new RegExp(`^\\[Test\\] ${subject}`));
  expect(test1.HTML).not.toContain("/api/v1/t/o/");

  // Send now. The worker picks the campaign up within a minute.
  page.once("dialog", (d) => void d.accept());
  await page.getByTestId("campaign-schedule").click();
  await expect(page.getByTestId("campaign-send-msg")).toContainText("Sending");
  await expect.poll(async () => (await db.campaign.findUniqueOrThrow({ where: { id: campaignId } })).status, { timeout: 120_000, intervals: [2000] }).toBe("sent");
  const sent = await mail(clientEmail, new RegExp(`^${subject}$`), 90);
  const headers = (await (await fetch(`${MAILPIT}/api/v1/message/${sent.ID}/headers`)).json()) as Record<string, string[]>;
  expect(headers["List-Unsubscribe"]?.[0]).toMatch(/^<https?:\/\/.+\/api\/v1\/unsubscribe\?t=.+>, <mailto:/);
  expect(headers["List-Unsubscribe-Post"]?.[0]).toBe("List-Unsubscribe=One-Click");
  expect(sent.HTML).toContain("Dear Clara");

  // Open and click are tracked; the click lands on the signed target.
  expect((await page.request.get(linkIn(sent.HTML, /\/api\/v1\/t\/o\//))).headers()["content-type"]).toContain("image/gif");
  const click = await page.request.get(linkIn(sent.HTML, /\/api\/v1\/t\/c\//), { maxRedirects: 0 });
  expect(click.status()).toBe(302);
  expect(click.headers().location).not.toMatch(/\/api\/v1\/t\//);
  await open(page, `/admin/crm/campaigns/${campaignId}`);
  await expect(page.getByTestId("campaign-status")).toHaveText("sent");
  await expect(page.getByTestId("stat-delivered")).toHaveText("1");
  await expect(page.getByTestId("stat-opened")).toHaveText("1");
  await expect(page.getByTestId("stat-clicked")).toHaveText("1");

  // Unsubscribe from the email's link: a page with a button (never on GET), consent written at once.
  const client = await browser.newPage();
  await client.goto(linkIn(sent.HTML, /\/en\/unsubscribe\?/));
  expect((await db.customer.findUniqueOrThrow({ where: { email: clientEmail } })).acceptsMarketing).toBe(true);
  await client.getByTestId("unsubscribe-confirm").click();
  await expect(client.getByTestId("unsubscribe-done")).toBeVisible();
  expect((await db.customer.findUniqueOrThrow({ where: { email: clientEmail } })).acceptsMarketing).toBe(false);
  expect(await db.consent.count({ where: { email: clientEmail, type: "newsletter", granted: false } })).toBe(1);
  expect(await db.campaignRecipient.count({ where: { campaignId, unsubscribedAt: { not: null } } })).toBe(1);
  await open(page, `/admin/crm/campaigns/${campaignId}`);
  await expect(page.getByTestId("stat-unsubscribed")).toHaveText("1");
  await client.close();
});

test("Client Care: form → saved reply → client answers in the conversation", async ({ browser, page }) => {
  const email = `care-${ts}@example.com`;
  await page.goto("/en/client-care");
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Ines Test");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await page.getByRole("textbox", { name: "Subject", exact: true }).fill(`Sizing for the loafer ${ts}`);
  await page.getByRole("textbox", { name: "Message", exact: true }).fill("Hello, I am usually a 38. Which size should I take?");
  await page.getByTestId("care-submit").click();
  await expect(page.getByTestId("care-sent")).toContainText(/T-\d+/);
  const ref = (await page.getByTestId("care-sent").textContent())!.match(/T-\d+/)![0];
  const ack = await mail(email, new RegExp(`^\\[${ref}\\] We have your message`));

  const staff = await as(browser, "support");
  await open(staff, `/admin/tickets?filter=all&q=${ref}`);
  await staff.getByTestId("ticket-row").first().getByRole("link").click();
  await settled(staff);
  await expect(staff.getByTestId("msg-customer")).toContainText("usually a 38");
  await staff.getByTestId("ticket-macro").selectOption({ label: "Sizing advice" });
  await expect(staff.getByTestId("ticket-reply-body")).toHaveValue(/Dear Ines,/);
  await staff.getByTestId("ticket-reply-send").click();
  await expect(staff.getByTestId("ticket-reply-msg")).toHaveText("Reply sent.");
  await expect(staff.getByTestId("ticket-status")).toHaveText("pending");
  // An internal note is never shown to the client.
  await staff.getByTestId("ticket-note-toggle").click();
  await staff.getByTestId("ticket-reply-body").fill("Internal: check stock of 38.5");
  await staff.getByTestId("ticket-reply-send").click();
  await expect(staff.getByTestId("msg-note")).toBeVisible();

  const reply = await mail(email, new RegExp(`^\\[${ref}\\] Sizing for the loafer`));
  expect(reply.Text).toContain("Dear Ines,");
  // The acknowledgement and the reply link to the same signed conversation page.
  expect(linkIn(reply.Text, /\/en\/client-care\/messages\//)).toBe(linkIn(ack.Text, /\/en\/client-care\/messages\//));
  await page.goto(linkIn(reply.Text, /\/en\/client-care\/messages\//));
  await expect(page.getByTestId("client-msg-staff")).toContainText("Dear Ines,");
  await expect(page.getByText("check stock of 38.5")).toHaveCount(0);
  await page.getByTestId("client-reply").fill("Thank you, I will take the 38.5.");
  await page.getByTestId("client-reply-send").click();
  await expect(page.getByTestId("client-msg-customer")).toHaveCount(2);
  await expect(page.getByTestId("thread-status")).toHaveText("With Client Care");

  // A tampered key shows nothing.
  await page.goto(`/en/client-care/messages/${ref.slice(2)}?key=nope`);
  await expect(page.getByText("This link is not valid.")).toBeVisible();

  await staff.reload();
  await settled(staff);
  await expect(staff.getByTestId("ticket-status")).toHaveText("open");
});

test("appointment: book, confirm with invitation, move, cancel", async ({ browser, page }) => {
  const email = `appt-${ts}@example.com`;
  await page.goto("/en/client-care/appointment?topic=fit");
  await expect(page.getByRole("button", { name: "Fit and sizing" })).toHaveAttribute("aria-pressed", "true");
  const slot = page.getByTestId("slot").first();
  await expect(slot.or(page.getByTestId("slots-later"))).toBeVisible();
  if (!(await slot.isVisible())) await page.getByTestId("slots-later").click();
  await page.getByTestId("slot").first().click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Mara Test");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await page.getByTestId("booking-submit").click();
  await expect(page.getByTestId("booking-done")).toBeVisible();
  await mail(email, /request/i);

  const staff = await as(browser, "manager");
  const appt = await db.appointment.findFirstOrThrow({ where: { email } });
  await open(staff, "/admin/appointments?filter=requested");
  await staff.getByTestId("appointment-row").filter({ hasText: email }).getByRole("link").click();
  await settled(staff);
  await staff.getByTestId("appointment-meeting").fill("https://meet.example.com/le-e2e");
  await staff.getByTestId("appointment-confirm").click();
  await expect(staff.getByTestId("appointment-msg")).toContainText("Confirmed");
  await expect(staff.getByTestId("appointment-status")).toHaveText("confirmed");
  const confirmed = await mail(email, /^Your appointment is confirmed/);
  expect(confirmed.Attachments.some((a) => a.ContentType.startsWith("text/calendar"))).toBe(true);

  // The client moves it from the link in the email, then cancels.
  await page.goto(linkIn(confirmed.Text, new RegExp(`/en/client-care/appointment/${appt.id}`)));
  await expect(page.getByTestId("manage-status")).toHaveText("Confirmed");
  const ics = await page.request.get((await page.getByTestId("manage-ics").getAttribute("href"))!);
  expect(await ics.text()).toContain("METHOD:REQUEST");
  await page.getByTestId("manage-move").click();
  await page.getByTestId("slot").first().click();
  await page.getByTestId("manage-move-submit").click();
  await expect(page.getByTestId("manage-note")).toContainText("has moved");
  await mail(email, /^Your appointment has a new time/);
  expect((await db.appointment.findUniqueOrThrow({ where: { id: appt.id } })).sequence).toBeGreaterThan(appt.sequence);
  page.once("dialog", (d) => void d.accept());
  await page.getByTestId("manage-cancel").click();
  await expect(page.getByTestId("manage-status")).toHaveText("Cancelled");
  const cancelled = await mail(email, /cancel/i);
  expect(cancelled.Attachments.some((a) => a.ContentType.startsWith("text/calendar"))).toBe(true);
});

test("lead kanban: add, drag to a stage, log activity", async ({ browser }) => {
  const page = await as(browser, "manager");
  await open(page, "/admin/crm/leads");
  await page.getByTestId("lead-add-toggle").click();
  const name = `E2E Lead ${ts}`;
  await page.getByTestId("lead-name").fill(name);
  await page.getByTestId("lead-value").fill("5200");
  await page.getByTestId("lead-create").click();
  const card = page.getByTestId("lead-card").filter({ hasText: name });
  await expect(page.getByTestId("lead-col-new").getByTestId("lead-card").filter({ hasText: name })).toBeVisible();

  // HTML5 drag and drop, as the browser fires it: dragstart on the card, then dragenter/dragover/drop on the column.
  const dt = await page.evaluateHandle(() => new DataTransfer());
  await card.dispatchEvent("dragstart", { dataTransfer: dt });
  const column = page.getByTestId("lead-col-qualified");
  for (const type of ["dragenter", "dragover", "drop"]) await column.dispatchEvent(type, { dataTransfer: dt });
  await card.dispatchEvent("dragend", { dataTransfer: dt });
  await expect(page.getByTestId("lead-col-qualified").getByTestId("lead-card").filter({ hasText: name })).toBeVisible();
  await expect.poll(async () => (await db.lead.findFirstOrThrow({ where: { name } })).stage).toBe("qualified");
  // Keyboard and touch: the stage menu on the card.
  await page.getByTestId("lead-col-qualified").getByTestId("lead-card").filter({ hasText: name }).getByTestId("lead-stage-select").selectOption("quoted");
  await expect.poll(async () => (await db.lead.findFirstOrThrow({ where: { name } })).stage).toBe("quoted");

  await page.getByTestId("lead-card").filter({ hasText: name }).getByRole("link").click();
  await settled(page);
  await page.getByTestId("lead-activity-body").fill("Called: wants the weekend bag in cognac, quote sent.");
  await page.getByTestId("lead-activity-add").click();
  await expect(page.getByTestId("lead-timeline")).toContainText("quote sent");
  await expect(page.getByTestId("lead-timeline")).toContainText("Qualified → Quoted");
});

test("automation: tag a client when they register", async ({ browser, page }) => {
  const staff = await as(browser, "manager");
  const welcome = `welcome-${ts}`;
  await open(staff, "/admin/crm/automations/new");
  await staff.getByTestId("automation-name").fill(`E2E welcome ${ts}`);
  await staff.getByTestId("automation-trigger").selectOption("customer.registered");
  await staff.getByTestId("action-tag").fill(welcome);
  await staff.getByTestId("automation-enabled").check();
  await staff.getByTestId("automation-save").click();
  await expect(staff).toHaveURL(/\/admin\/crm\/automations\/[0-9a-f-]{36}$/);

  const email = `auto-${ts}@example.com`;
  const res = await page.request.post("/api/v1/auth/register", { data: { email, password: "a-long-test-passphrase", firstName: "Auto", lastName: "Test" } });
  expect(res.status()).toBe(201);
  await expect.poll(async () => (await db.customer.findUniqueOrThrow({ where: { email } })).tags, { timeout: 15_000 }).toContain(welcome);

  await staff.reload();
  await settled(staff);
  await expect(staff.getByTestId("automation-run").first()).toContainText("done");
});
