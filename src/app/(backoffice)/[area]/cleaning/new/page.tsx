import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/forms/form";
import { PageHeader, Panel } from "@/components/layout/page";
import { enumOptions } from "@/components/tables/data-table";
import { backOffice } from "@/lib/backoffice";
import { titleCase } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import { createSchedule, createTask } from "@/modules/cleaning/actions";
import { propertyOptions, roomOptions } from "@/modules/properties/service";
import { studentOptions } from "@/modules/students/service";
import { CleaningFrequency } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "New cleaning task" };

export default async function NewCleaningPage({ params }: { params: Promise<{ area: string }> }) {
  const { actor, base } = await backOffice(params);
  const [properties, rooms, students, settings] = await Promise.all([
    propertyOptions(actor),
    roomOptions(actor),
    studentOptions(actor),
    getSettings(),
  ]);
  return (
    <>
      <PageHeader title="New cleaning task or schedule" crumbs={[{ label: "Cleaning", href: `${base}/cleaning` }, { label: "New" }]} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Single Cleaning Task">
          <ActionForm action={createTask} submit="Create cleaning task" className="sm:grid-cols-2">
            <Field name="title" label="Title" required className="sm:col-span-2" />
            <Field name="propertyId" label="Property" required emptyOption="Choose" options={properties.map((p) => ({ value: p.id, label: p.name }))} />
            <Field name="roomId" label="Room" emptyOption="Whole property" hint="Must belong to the chosen property." options={rooms.map((r) => ({ value: r.id, label: `${r.property.name}, ${r.roomNumber}` }))} />
            <Field name="studentId" label="Assign to Student" emptyOption="Leave scheduled (unassigned)" options={students.map((s) => ({ value: s.id, label: `${s.name} (${s.email})` }))} />
            <Field name="scheduledFor" label="Scheduled for" type="datetime-local" required />
            <Field name="instructions" label="Instructions" rows={3} className="sm:col-span-2" />
            <Field name="checklist" label="Checklist" rows={5} defaultValue={settings.cleaningChecklist.join("\n")} hint="One item per line." className="sm:col-span-2" />
          </ActionForm>
        </Panel>

        <Panel title="Recurring Cleaning Schedule">
          <ActionForm action={createSchedule} submit="Create recurring schedule" className="sm:grid-cols-2">
            <Field name="title" label="Title" required className="sm:col-span-2" />
            <Field name="propertyId" label="Property" required emptyOption="Choose" options={properties.map((p) => ({ value: p.id, label: p.name }))} />
            <Field name="roomId" label="Room" emptyOption="Whole property" options={rooms.map((r) => ({ value: r.id, label: `${r.property.name}, ${r.roomNumber}` }))} />
            <Field name="studentId" label="Assign to Student" emptyOption="Unassigned" options={students.map((s) => ({ value: s.id, label: `${s.name} (${s.email})` }))} />
            <Field name="frequency" label="Frequency" required options={enumOptions(CleaningFrequency, titleCase)} defaultValue="WEEKLY" />
            <Field name="nextDueAt" label="First due date" type="datetime-local" required className="sm:col-span-2" />
            <Field name="instructions" label="Instructions" rows={3} className="sm:col-span-2" />
            <Field name="checklist" label="Checklist" rows={5} defaultValue={settings.cleaningChecklist.join("\n")} hint="One item per line." className="sm:col-span-2" />
          </ActionForm>
        </Panel>
      </div>
    </>
  );
}
