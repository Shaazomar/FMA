import type { Metadata } from "next";
import { Facts, Kpi, KpiGrid, PageHeader, Panel } from "@/components/layout/page";
import { PropertyMap } from "@/components/layout/shared-lists";
import { requireActor } from "@/lib/auth/session";
import { formatMoney, titleCase } from "@/lib/format";
import { load } from "@/lib/load";
import { getProperty } from "@/modules/properties/service";

export const metadata: Metadata = { title: "Property" };

export default async function LandlordProperty({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor("LANDLORD");
  const p = await load(getProperty(actor, (await params).id));
  return (
    <>
      <PageHeader title={p.name} crumbs={[{ label: "Properties", href: "/landlord/properties" }, { label: p.name }]} />
      <KpiGrid>
        <Kpi label="Rooms" value={p.stats.rooms} />
        <Kpi label="Beds" value={p.stats.beds} />
        <Kpi label="Occupied" value={p.stats.occupied} />
        <Kpi label="Occupancy" value={`${p.stats.occupancy}%`} />
      </KpiGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Details"><Facts items={[["Type", titleCase(p.type)], ["Facilities", p.amenities.join(", ")]]} /></Panel>
        <Panel title="Location"><PropertyMap name={p.name} address={`${p.addressLine1}, ${p.postcode} ${p.city}, ${p.country}`} /></Panel>
        <Panel title="Rooms" flush className="lg:col-span-2">
          <ul>{p.rooms.map((r) => (
            <li key={r.id} className="flex justify-between gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0">
              <span className="font-medium text-primary">Room {r.roomNumber}<span className="font-normal text-muted-foreground"> · {titleCase(r.type)}</span></span>
              <span className="tabular text-muted-foreground">{r.beds.filter((b) => b.allocations.length).length}/{r.beds.length} occupied · {formatMoney(r.monthlyRent)}</span>
            </li>
          ))}</ul>
        </Panel>
      </div>
    </>
  );
}
