import type { Metadata } from "next";
import { ActionButton, ActionForm, CheckField, Field } from "@/components/forms/form";
import { Facts, PageHeader, Panel } from "@/components/layout/page";
import { PhotoGrid, Timeline } from "@/components/layout/shared-lists";
import { StatusBadge } from "@/components/ui/status-badge";
import { backOffice, type RecordProps } from "@/lib/backoffice";
import { formatDateTime, titleCase } from "@/lib/format";
import { load } from "@/lib/load";
import { addNote, assignTechnician, setPriority, updateStatus, uploadPhoto } from "@/modules/maintenance/actions";
import { getMaintenance, nextStatuses } from "@/modules/maintenance/service";
import { MaintenancePriority } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Maintenance request" };

export default async function MaintenanceRequestPage({ params }: RecordProps) {
  const { actor, base } = await backOffice(params);
  const { id } = await params;
  const r = await load(getMaintenance(actor, id));
  const technician = r.assignments.find((a) => !a.releasedAt);
  return (
    <>
      <PageHeader title={r.title} description={`${r.property.name}${r.room ? `, room ${r.room.roomNumber}` : ""}`} crumbs={[{ label: "Maintenance", href: `${base}/maintenance` }, { label: r.title }]} actions={<><StatusBadge status={r.priority} /><StatusBadge status={r.status} /></>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid content-start gap-4 lg:col-span-2">
          <Panel title="Issue">
            <Facts
              items={[
                ["Category", titleCase(r.category)],
                ["Reported by", r.student?.name ?? "Back office"],
                ["Date reported", formatDateTime(r.createdAt)],
                ["Assigned responsibility", technician ? `${technician.technicianName}${technician.technicianPhone ? `, ${technician.technicianPhone}` : ""}` : "Not assigned"],
              ]}
            />
            <p className="mt-4 text-sm whitespace-pre-line">{r.description}</p>
          </Panel>
          <Panel title="Photographs">
            <PhotoGrid kind="maintenance" photos={r.photos.map((p) => ({ id: p.id, label: titleCase(p.stage) }))} />
            <div className="mt-4">
              <ActionForm action={uploadPhoto} submit="Upload resolution photo" reset className="max-w-sm">
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="stage" value="COMPLETION" />
                <Field name="file" label="Image" type="file" accept="image/png,image/jpeg,image/webp" required />
              </ActionForm>
            </div>
          </Panel>
          <Panel title="History"><Timeline events={r.events} /></Panel>
        </div>
        <div className="grid content-start gap-4">
          {nextStatuses(r.status).length > 0 && (
            <Panel title="Move to">
              <div className="flex flex-wrap gap-2">{nextStatuses(r.status).map((s) => <ActionButton key={s} action={updateStatus} fields={{ id, status: s }}>{titleCase(s)}</ActionButton>)}</div>
            </Panel>
          )}
          <Panel title="Priority">
            <div className="flex flex-wrap gap-1.5">{Object.keys(MaintenancePriority).map((p) => <ActionButton key={p} action={setPriority} fields={{ id, priority: p }} size="sm" variant={p === r.priority ? "secondary" : "ghost"}>{titleCase(p)}</ActionButton>)}</div>
          </Panel>
          <Panel title="Assign responsibility">
            <ActionForm action={assignTechnician} submit="Assign" reset>
              <input type="hidden" name="id" value={id} />
              <Field name="technicianName" label="Name" required />
              <Field name="technicianPhone" label="Phone" />
            </ActionForm>
          </Panel>
          <Panel title="Add note">
            <ActionForm action={addNote} submit="Add note" reset>
              <input type="hidden" name="id" value={id} />
              <Field name="message" label="Note" rows={3} required />
              <CheckField name="isInternal" label="Internal (hidden from the student)" defaultChecked />
            </ActionForm>
          </Panel>
        </div>
      </div>
    </>
  );
}
