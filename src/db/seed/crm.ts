/**
 * CRM seed data (M5). Saved replies, starter segments and disabled automations are safe on every
 * profile; sample leads and tickets are dev only (they belong to the sample clients).
 */
import type { RuleTree } from "../../modules/crm/rule-fields";

export const SEED_MACROS: { name: string; body: string; setStatus: "pending" | "resolved" | null }[] = [
  {
    name: "Order on its way",
    body: "Dear {{first_name|client}},\n\nThank you for writing. Your order {{order_number}} has left the atelier and is travelling with our courier; you will find the tracking link in your account and in the dispatch email.\n\nIf anything about the delivery is not as you would like, simply reply here.",
    setStatus: "resolved",
  },
  {
    name: "Sizing advice",
    body: "Dear {{first_name|client}},\n\nThank you for your question about sizing. To advise you precisely, could you tell us your usual size and, if you have them to hand, the measurements of a piece that fits you well?\n\nWe are also happy to look at this together during a private appointment.",
    setStatus: "pending",
  },
  {
    name: "Aftercare and repairs",
    body: "Dear {{first_name|client}},\n\nThank you for trusting us with the care of your piece. Our atelier can clean, condition or repair it. Please send us a few photographs in daylight, front, back and any area of concern, and we will reply with the next steps and timing.",
    setStatus: "pending",
  },
  {
    name: "Quality check photographs",
    body: "Dear {{first_name|client}},\n\nBefore every piece leaves the atelier we photograph it for you. The photographs for {{order_number}} are in your account; once you approve them, we dispatch the same day.",
    setStatus: "pending",
  },
];

export const SEED_SEGMENTS: { name: string; description: string; isDynamic: boolean; rules: RuleTree }[] = [
  { name: "Champions", description: "Recent, frequent or high-value clients", isDynamic: true, rules: { combinator: "and", rules: [{ field: "rfm_segment", op: "is", value: "champion" }] } },
  { name: "At risk", description: "Clients who have not ordered for a while", isDynamic: true, rules: { combinator: "and", rules: [{ field: "rfm_segment", op: "is", value: "at_risk" }, { field: "accepts_marketing", op: "is", value: true }] } },
  {
    name: "Leather goods clients, 2,000+",
    description: "Bought a bag, lifetime value at least USD 2,000",
    isDynamic: true,
    rules: { combinator: "and", rules: [{ field: "category", op: "is", value: "bags" }, { field: "lifetime_value", op: "gte", value: 2000 }] },
  },
  { name: "Newsletter, no order yet", description: "Opted in but have not bought", isDynamic: true, rules: { combinator: "and", rules: [{ field: "accepts_marketing", op: "is", value: true }, { field: "order_count", op: "eq", value: 0 }] } },
  { name: "Private viewing guest list", description: "Static list, added by hand or by automation", isDynamic: false, rules: { combinator: "and", rules: [{ field: "tag", op: "has", value: "private-viewing" }] } },
];

/** Starter automations. All disabled: the team reviews the wording before switching them on. */
export const SEED_AUTOMATIONS = [
  {
    name: "Welcome a new client",
    trigger: "customer.registered",
    conditions: { combinator: "and", rules: [] },
    delayMinutes: 60,
    actions: [
      { type: "add_tag", tag: "welcome" },
      { type: "send_email", subject: "Welcome to the house", heading: "Welcome", body: "Dear {{first_name|client}},\n\nThank you for joining us. Every piece is made in small runs and photographed for you before it leaves the atelier.\n\nIf you would like advice on a size or a commission, our Client Care team is at your disposal.", ctaLabel: "Book an appointment", ctaUrl: "/en/client-care/appointment", marketing: true },
    ],
  },
  {
    name: "Follow up after an appointment",
    trigger: "appointment.completed",
    conditions: { combinator: "and", rules: [] },
    delayMinutes: 24 * 60,
    actions: [
      { type: "send_email", subject: "Thank you for your time", heading: "Thank you", body: "Dear {{first_name|client}},\n\nIt was a pleasure to speak with you. If you would like to continue the conversation, simply reply to this email.", ctaLabel: null, ctaUrl: null, marketing: false },
    ],
  },
  {
    name: "Care after a low rating",
    trigger: "review.low_rating",
    conditions: { combinator: "and", rules: [] },
    delayMinutes: 0,
    actions: [{ type: "create_ticket", subject: "Low rating: contact the client", priority: 2 }],
  },
  {
    name: "Tag high-value deliveries",
    trigger: "order.delivered",
    conditions: { combinator: "and", rules: [{ field: "lifetime_value", op: "gte", value: 5000 }] },
    delayMinutes: 0,
    actions: [{ type: "add_tag", tag: "vip" }],
  },
] as const;

/** Dev-only sample pipeline, on the sample clients. */
export const DEV_LEADS = [
  { email: "sample.client1@example.com", name: "Sample Client One", interest: "Made-to-order weekend bag in cognac", source: "appointment", stage: "qualified", value: "6400.00" },
  { email: "sample.client2@example.com", name: "Sample Client Two", interest: "Matching coat and trousers for an event", source: "client_care", stage: "contacted", value: "4200.00" },
  { email: "sample.client3@example.com", name: "Sample Client Three", interest: "Gift: small leather goods set", source: "referral", stage: "new", value: "1500.00" },
  { email: "sample.client4@example.com", name: "Sample Client Four", interest: "Re-colour of a tote", source: "website", stage: "quoted", value: "900.00" },
] as const;

export const DEV_TICKETS = [
  { email: "sample.client1@example.com", name: "Sample Client One", subject: "Strap length for the shoulder bag", body: "Hello, could the strap be shortened by about 4 cm? I am 1.62 m tall.", channel: "form", priority: 3 },
  { email: "sample.client2@example.com", name: "Sample Client Two", subject: "Cleaning a water mark", body: "I was caught in the rain and there is a light mark on the leather. What do you recommend?", channel: "email", priority: 2 },
] as const;
