import { z } from "zod";
import { fail, ok, parseJson } from "@/lib/http/api";
import { can, type Area } from "@/lib/rbac";
import { adjustPrice, clearReview, priceSchema, refundPayment, refundSchema, sendQcPhotos, shipOrder, shipSchema, staffTransition, transitionSchema, updateNotes } from "@/modules/orders/admin";
import { adminRoute } from "@/modules/staff/route";

const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("transition"), ...transitionSchema.shape }),
  z.object({ action: z.literal("clear_review"), note: z.string().trim().min(3).max(500) }),
  z.object({ action: z.literal("notes"), notes: z.string().trim().max(5000) }),
  z.object({ action: z.literal("send_qc") }),
  z.object({ action: z.literal("ship"), ...shipSchema.shape }),
  z.object({ action: z.literal("refund"), ...refundSchema.shape }),
  z.object({ action: z.literal("price"), ...priceSchema.shape }),
]);
type Action = z.infer<typeof action>;

/** Which role area each step needs (DESIGN.md §9: warehouse does QC and shipping only). */
function areaFor(a: Action): Area {
  if (a.action === "send_qc") return "qc";
  if (a.action === "ship") return "shipping";
  if (a.action === "transition") return a.to === "qc_pending" ? "qc" : a.to === "packed" || a.to === "delivered" ? "shipping" : "orders";
  return "orders";
}

export const POST = adminRoute<{ id: string }>(["orders", "qc", "shipping"], async (req, { params, staff, actor }) => {
  const parsed = await parseJson(req, action);
  if ("error" in parsed) return parsed.error;
  const a = parsed.data;
  const area = areaFor(a);
  if (!can(staff.role, area) && !(area !== "orders" && can(staff.role, "orders"))) return fail(403, "forbidden", "Your role does not allow this.");
  const id = params.id;
  switch (a.action) {
    case "transition": await staffTransition(id, a, actor); break;
    case "clear_review": await clearReview(id, a.note, actor); break;
    case "notes": await updateNotes(id, a.notes, actor); break;
    case "send_qc": await sendQcPhotos(id, actor); break;
    case "ship": return ok(await shipOrder(id, a, actor));
    case "refund": return ok(await refundPayment(id, a, actor));
    case "price": await adjustPrice(id, a, actor); break;
  }
  return ok({ done: true });
});
