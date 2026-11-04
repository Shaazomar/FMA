import type { Metadata } from "next";
import { Facts, PageHeader, Panel } from "@/components/layout/page";
import { PhotoGrid, Timeline } from "@/components/layout/shared-lists";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { titleCase } from "@/lib/format";
import { load } from "@/lib/load";
import { getMaintenance } from "@/modules/maintenance/service";

export const metadata: Metadata = { title: "Maintenance request" };

export default async function LandlordMaintenanceRequest({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor("LANDLORD");
  const r = await load(getMaintenance(actor, (await params).id));
  return (
    <>
      <PageHeader title={r.title} description={r.property.name} crumbs={[{ label: "Maintenance", href: "/landlord/maintenance" }, { label: r.title }]} actions={<StatusBadge status={r.status} />} />
      <div className="grid max-w-3xl gap-4">
        <Panel title="Issue"><Facts items={[["Category", titleCase(r.category)], ["Priority", titleCase(r.priority)]]} /><p className="mt-3 text-sm whitespace-pre-line">{r.description}</p></Panel>
        <Panel title="Photographs"><PhotoGrid kind="maintenance" photos={r.photos.map((p) => ({ id: p.id, label: titleCase(p.stage) }))} /></Panel>
        <Panel title="Progress"><Timeline events={r.events} /></Panel>
      </div>
    </>
  );
}
