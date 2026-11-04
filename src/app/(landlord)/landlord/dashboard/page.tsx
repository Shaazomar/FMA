import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, Kpi, KpiGrid, PageHeader, Panel } from "@/components/layout/page";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { landlordDashboard } from "@/modules/reports/service";

export const metadata: Metadata = { title: "Dashboard" };

export default async function LandlordDashboard() {
  const actor = await requireActor("LANDLORD");
  const d = await landlordDashboard(actor);
  return (
    <>
      <PageHeader title="Dashboard" description="Your properties at a glance." />
      <KpiGrid>
        <Kpi label="Properties" value={d.properties.length} href="/landlord/properties" />
        <Kpi label="Occupancy" value={`${d.occupancy}%`} hint={`${d.occupied} of ${d.beds} beds`} />
        <Kpi label="Rent collected" value={formatMoney(d.collected, d.currency)} hint="Last 6 months" href="/landlord/finance" />
        <Kpi label="Outstanding" value={formatMoney(d.outstanding, d.currency)} href="/landlord/finance" />
      </KpiGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Properties" flush>
          {d.properties.length === 0 ? <EmptyState title="No properties yet" /> : (
            <ul>{d.properties.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0">
                <Link href={`/landlord/properties/${p.id}`} className="font-medium text-primary hover:underline">{p.property}</Link>
                <span className="tabular text-muted-foreground">{p.occupancy}% occupied</span>
              </li>
            ))}</ul>
          )}
        </Panel>
        <Panel title="Open maintenance" flush>
          {d.maintenance.length === 0 ? <EmptyState title="Nothing open" /> : (
            <ul>{d.maintenance.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0">
                <span className="min-w-0"><Link href={`/landlord/maintenance/${m.id}`} className="block truncate font-medium text-primary hover:underline">{m.title}</Link><span className="text-xs text-muted-foreground">{m.property.name}</span></span>
                <StatusBadge status={m.status} />
              </li>
            ))}</ul>
          )}
        </Panel>
      </div>
    </>
  );
}
