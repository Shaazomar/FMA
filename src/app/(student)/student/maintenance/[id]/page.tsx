import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/forms/form";
import { Facts, PageHeader, Panel } from "@/components/layout/page";
import { PhotoGrid, Timeline } from "@/components/layout/shared-lists";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { titleCase } from "@/lib/format";
import { load } from "@/lib/load";
import { uploadPhoto } from "@/modules/maintenance/actions";
import { getMaintenance } from "@/modules/maintenance/service";

export const metadata: Metadata = { title: "Maintenance request" };

export default async function StudentMaintenanceRequest({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor("STUDENT");
  const { id } = await params;
  const r = await load(getMaintenance(actor, id));
  return (
    <>
      <PageHeader title={r.title} crumbs={[{ label: "Maintenance", href: "/student/maintenance" }, { label: r.title }]} actions={<StatusBadge status={r.status} />} />
      <div className="grid max-w-3xl gap-4">
        <Panel title="Issue"><Facts items={[["Category", titleCase(r.category)], ["Location", r.room ? `${r.property.name}, room ${r.room.roomNumber}` : r.property.name]]} /><p className="mt-3 text-sm whitespace-pre-line">{r.description}</p></Panel>
        <Panel title="Photographs">
          <PhotoGrid kind="maintenance" photos={r.photos.map((p) => ({ id: p.id, label: titleCase(p.stage) }))} />
          <div className="mt-4">
            <ActionForm action={uploadPhoto} submit="Add photo" reset className="max-w-sm">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="stage" value="REPORTED" />
              <Field name="file" label="Image" type="file" accept="image/png,image/jpeg,image/webp" required />
            </ActionForm>
          </div>
        </Panel>
        <Panel title="Progress"><Timeline events={r.events} /></Panel>
      </div>
    </>
  );
}
