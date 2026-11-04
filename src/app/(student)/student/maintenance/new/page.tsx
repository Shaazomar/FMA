import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/forms/form";
import { PageHeader, Panel } from "@/components/layout/page";
import { enumOptions } from "@/components/tables/data-table";
import { requireActor } from "@/lib/auth/session";
import { titleCase } from "@/lib/format";
import { createRequest } from "@/modules/maintenance/actions";
import { MaintenanceCategory } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Report an issue" };

export default async function NewStudentMaintenance() {
  await requireActor("STUDENT");
  return (
    <>
      <PageHeader title="Report an issue" crumbs={[{ label: "Maintenance", href: "/student/maintenance" }, { label: "New" }]} />
      <Panel className="max-w-2xl">
        <ActionForm action={createRequest} submit="Submit request">
          <Field name="category" label="Category" required options={enumOptions(MaintenanceCategory, titleCase)} />
          <Field name="title" label="Short summary" required />
          <Field name="description" label="What's wrong?" rows={4} required />
          <Field name="file" label="Photograph" type="file" accept="image/png,image/jpeg,image/webp" />
        </ActionForm>
      </Panel>
    </>
  );
}
