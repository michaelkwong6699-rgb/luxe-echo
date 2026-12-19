import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader, Panel, Pill } from "@/components/admin/ui";
import { CampaignEditor } from "@/components/admin/crm/campaign-editor";
import { formatMoney } from "@/lib/currency";
import { db } from "@/lib/db";
import { ATTRIBUTION_DAYS, campaignStats, getCampaign } from "@/modules/crm/campaigns";
import { campaignOptions } from "@/modules/crm/campaign-options";
import { requireStaffPage } from "@/modules/staff/guard";

const pct = (n: number, d: number) => (d ? `${((n / d) * 100).toFixed(1)}%` : "—");

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage("crm");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success || !(await db.campaign.count({ where: { id } }))) notFound();
  const [c, stats, opts] = await Promise.all([getCampaign(id), campaignStats(id), campaignOptions()]);
  const tiles: [string, string, string?][] = [
    ["Recipients", String(stats.recipients)],
    ["Delivered", String(stats.sent), stats.failed ? `${stats.failed} failed` : undefined],
    ["Opened", String(stats.opened), pct(stats.opened, stats.sent)],
    ["Clicked", String(stats.clicked), pct(stats.clicked, stats.sent)],
    ["Unsubscribed", String(stats.unsubscribed), pct(stats.unsubscribed, stats.sent)],
    ["Attributed GMV", formatMoney(stats.attributedGmvUsd, "USD"), `${stats.orders} ${stats.orders === 1 ? "order" : "orders"}`],
  ];
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Campaign" title={c.name} actions={<Link href="/admin/crm/campaigns" className="link-hair text-[13px]">All campaigns</Link>}>
        <Pill tone={c.status === "sent" ? "success" : c.status === "scheduled" ? "warn" : "neutral"} testId="campaign-status">{c.status}</Pill>
        {c.scheduledAt && c.status === "scheduled" && <> for {c.scheduledAt.toISOString().slice(0, 16).replace("T", " ")} UTC</>}
        {c.sentAt && <> on {c.sentAt.toISOString().slice(0, 16).replace("T", " ")} UTC</>}
      </PageHeader>
      {c.status !== "draft" && (
        <Panel title="Results">
          <dl className="grid grid-cols-2 gap-6 md:grid-cols-3 xl:grid-cols-6" data-testid="campaign-stats">
            {tiles.map(([k, v, sub]) => (
              <div key={k}><dt className="text-[12px] text-ink-60">{k}</dt><dd className="display mt-1 text-[28px] leading-none tabular-nums" data-testid={`stat-${k.toLowerCase().replace(/ /g, "-")}`}>{v}</dd>{sub && <dd className="mt-1 text-[12px] text-ink-60">{sub}</dd>}</div>
            ))}
          </dl>
          <p className="mt-4 text-[12px] text-ink-60">Attributed GMV counts paid orders placed by a recipient within {ATTRIBUTION_DAYS} days of clicking, converted to USD. Opens depend on the client loading images, so they undercount.</p>
        </Panel>
      )}
      <CampaignEditor
        id={c.id}
        status={c.status}
        {...opts}
        initial={{ name: c.name, subject: c.subject, preheader: c.preheader ?? "", segmentId: c.segmentId ?? "", blocks: c.blocks }}
        scheduledAt={c.scheduledAt?.toISOString() ?? null}
      />
    </div>
  );
}
