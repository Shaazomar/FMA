import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/forms/form";
import { PageHeader, Panel } from "@/components/layout/page";
import { enumOptions } from "@/components/tables/data-table";
import { backOffice } from "@/lib/backoffice";
import { titleCase } from "@/lib/format";
import { createMaintenance } from "@/modules/maintenance/actions";
import { propertyOptions, roomOptions } from "@/modules/properties/service";
import { MaintenanceCategory, MaintenancePriority } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "New maintenance request" };

export default async function NewMaintenancePage({ params }: { params: Promise<{ area: string }> }) {
  const { actor, base } = await backOffice(params);
  const [properties, rooms] = await Promise.all([propertyOptions(actor), roomOptions(actor)]);
  return (
    <>
      <PageHeader title="New maintenance request" crumbs={[{ label: "Maintenance", href: `${base}/maintenance` }, { label: "New" }]} />
      <Panel className="max-w-3xl">
        <ActionForm action={createMaintenance} submit="Create request" className="sm:grid-cols-2">
          <Field name="title" label="Title" required className="sm:col-span-2" />
          <Field name="category" label="Category" required options={enumOptions(MaintenanceCategory, titleCase)} />
          <Field name="priority" label="Priority" required options={enumOptions(MaintenancePriority, titleCase)} defaultValue="MEDIUM" />
          <Field name="propertyId" label="Property" required emptyOption="Choose" options={properties.map((p) => ({ value: p.id, label: p.name }))} />
          <Field name="roomId" label="Room" emptyOption="Common area" options={rooms.map((r) => ({ value: r.id, label: `${r.property.name}, ${r.roomNumber}` }))} />
          <Field name="file" label="Photograph" type="file" accept="image/png,image/jpeg,image/webp" className="sm:col-span-2" />
          <Field name="description" label="Description" rows={4} required className="sm:col-span-2" />
        </ActionForm>
      </Panel>
    </>
  );
}
