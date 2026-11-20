import type { Metadata } from "next";
import { Check, Circle } from "lucide-react";
import { ActionForm, Field } from "@/components/forms/form";
import { Facts, PageHeader, Panel } from "@/components/layout/page";
import { PhotoGrid } from "@/components/layout/shared-lists";
import { StatusBadge } from "@/components/ui/status-badge";
import { backOffice, type RecordProps } from "@/lib/backoffice";
import { formatDateTime, titleCase } from "@/lib/format";
import { load } from "@/lib/load";
import { assignStudent, uploadInspectionPhoto, verifyTask } from "@/modules/cleaning/actions";
import { getCleaningTask } from "@/modules/cleaning/service";
import { studentOptions } from "@/modules/students/service";

export const metadata: Metadata = { title: "Cleaning task" };

export default async function CleaningTaskPage({ params }: RecordProps) {
  const { actor, base } = await backOffice(params);
  const { id } = await params;
  const [t, students] = await Promise.all([load(getCleaningTask(actor, id)), studentOptions(actor)]);
  return (
    <>
      <PageHeader title={t.title} description={t.property.name} crumbs={[{ label: "Cleaning", href: `${base}/cleaning` }, { label: t.title }]} actions={<StatusBadge status={t.status} />} />
      <div className="grid max-w-4xl gap-4">
        <Panel title="Task Details">
          <Facts
            items={[
              ["Room", t.room?.roomNumber ?? "Whole property"],
              ["Assigned Student", t.student ? `${t.student.name} (${t.student.email})` : "Unassigned"],
              ["Scheduled", formatDateTime(t.scheduledFor)],
              ["Completed", formatDateTime(t.completedAt)],
              ["Verified By", t.verifiedBy?.name],
              ["Verified At", formatDateTime(t.verifiedAt)],
              ["Instructions", t.instructions],
              ["Student completion note", t.completionNote],
            ]}
          />
          {t.verificationNote && <p className="mt-3 rounded-md bg-success-soft p-3 text-sm text-success">Verification note: {t.verificationNote}</p>}
          {t.missedReason && <p className="mt-3 rounded-md bg-danger-soft p-3 text-sm text-destructive">Missed / Issue recorded: {t.missedReason}</p>}
        </Panel>

        <Panel title="Checklist">
          <ul className="space-y-1.5 text-sm">
            {t.checklist.map((c) => (
              <li key={c.id} className="flex items-center gap-2">
                {c.isDone ? <Check className="size-4 text-success" aria-label="Done" /> : <Circle className="size-4 text-muted-foreground" aria-label="Not done" />}
                {c.label}
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Photos (Student & Inspection)">
          <PhotoGrid kind="cleaning" photos={t.photos.map((p) => ({ id: p.id, label: titleCase(p.stage) }))} />
          <div className="mt-4 max-w-sm">
            <ActionForm action={uploadInspectionPhoto} submit="Upload inspection photo" reset>
              <input type="hidden" name="id" value={id} />
              <Field name="file" label="Inspection photo" type="file" accept="image/png,image/jpeg,image/webp" required />
            </ActionForm>
          </div>
        </Panel>

        <div className="grid gap-4 sm:grid-cols-2">
          {t.status !== "VERIFIED" && (
            <Panel title="Assign / Reassign Student">
              <ActionForm action={assignStudent} submit="Assign student">
                <input type="hidden" name="id" value={id} />
                <Field name="studentId" label="Student" required options={students.map((s) => ({ value: s.id, label: s.name }))} defaultValue={t.student?.id ?? ""} />
              </ActionForm>
            </Panel>
          )}
          <Panel title="Verify Completion or Record Missed Cleaning">
            <ActionForm action={verifyTask} submit="Save verification" className="space-y-3">
              <input type="hidden" name="id" value={id} />
              <Field
                name="outcome"
                label="Verification decision"
                options={[
                  { value: "VERIFIED", label: "Verify Completed" },
                  { value: "MISSED", label: "Record Missed Cleaning / Issue" },
                ]}
                defaultValue={t.status === "MISSED" ? "MISSED" : "VERIFIED"}
                required
              />
              <Field name="note" label="Verification / issue notes" rows={2} />
            </ActionForm>
          </Panel>
        </div>
      </div>
    </>
  );
}
