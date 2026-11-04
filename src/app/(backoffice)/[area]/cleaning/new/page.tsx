import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/forms/form";
import { PageHeader, Panel } from "@/components/layout/page";
import { backOffice } from "@/lib/backoffice";
import { getSettings } from "@/lib/settings";
import { createTask } from "@/modules/cleaning/actions";
import { propertyOptions, roomOptions } from "@/modules/properties/service";
import { listCleaners } from "@/modules/users/service";

export const metadata: Metadata = { title: "New cleaning task" };

export default async function NewCleaningPage({ params }: { params: Promise<{ area: string }> }) {
  const { actor, base } = await backOffice(params);
  const [properties, rooms, cleaners, settings] = await Promise.all([propertyOptions(actor), roomOptions(actor), listCleaners(), getSettings()]);
  return (
    <>
      <PageHeader title="New cleaning task" crumbs={[{ label: "Cleaning", href: `${base}/cleaning` }, { label: "New" }]} />
      <Panel className="max-w-3xl">
        <ActionForm action={createTask} submit="Create and assign" className="sm:grid-cols-2">
          <Field name="title" label="Title" required className="sm:col-span-2" />
          <Field name="propertyId" label="Property" required emptyOption="Choose" options={properties.map((p) => ({ value: p.id, label: p.name }))} />
          <Field name="roomId" label="Room" emptyOption="Whole property" hint="Must belong to the chosen property." options={rooms.map((r) => ({ value: r.id, label: `${r.property.name}, ${r.roomNumber}` }))} />
          <Field name="assignedToId" label="Cleaner" required emptyOption="Choose" options={cleaners.map((c) => ({ value: c.id, label: c.name }))} />
          <Field name="scheduledFor" label="Scheduled for" type="datetime-local" required />
          <Field name="instructions" label="Instructions" rows={3} className="sm:col-span-2" />
          <Field name="checklist" label="Checklist" rows={6} defaultValue={settings.cleaningChecklist.join("\n")} hint="One item per line." className="sm:col-span-2" />
        </ActionForm>
      </Panel>
    </>
  );
}
