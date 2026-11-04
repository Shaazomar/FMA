import type { Metadata } from "next";
import { Facts, LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { PhotoGrid, PropertyMap } from "@/components/layout/shared-lists";
import { requireActor } from "@/lib/auth/session";
import { formatMoney, titleCase } from "@/lib/format";
import { load } from "@/lib/load";
import { getListedProperty } from "@/modules/properties/service";

export const metadata: Metadata = { title: "Accommodation" };

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor("STUDENT");
  const p = await load(getListedProperty(actor, (await params).id));
  return (
    <>
      <PageHeader title={p.name} description={p.city} crumbs={[{ label: "Find accommodation", href: "/student/accommodation" }, { label: p.name }]} actions={<LinkButton href={`/student/applications/new?property=${p.id}`}>Apply</LinkButton>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-2">
          {p.images.length > 0 && <Panel><PhotoGrid kind="property" photos={p.images.map((i) => ({ id: i.id, label: i.altText ?? p.name }))} /></Panel>}
          <Panel title="About">
            {p.description && <p className="mb-4 text-sm text-muted-foreground">{p.description}</p>}
            <Facts items={[["Type", titleCase(p.type)], ["Facilities", p.amenities.join(", ")], ["Available beds", p.stats.available]]} />
          </Panel>
          <Panel title="Rooms" flush>
            <ul>{p.rooms.map((r) => (
              <li key={r.id} className="flex justify-between gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0">
                <span>{titleCase(r.type)} <span className="text-muted-foreground">· {r.available > 0 ? `${r.available} available` : "Full"}</span></span>
                <span className="tabular font-medium">{formatMoney(r.monthlyRent)}/month</span>
              </li>
            ))}</ul>
          </Panel>
        </div>
        <Panel title="Location" className="self-start"><PropertyMap name={p.name} address={`${p.addressLine1}, ${p.postcode} ${p.city}, ${p.country}`} /></Panel>
      </div>
    </>
  );
}
