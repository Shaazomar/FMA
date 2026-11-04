import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/forms/form";
import { StudentProfileFields } from "@/components/forms/student-fields";
import { PageHeader, Panel } from "@/components/layout/page";
import { backOffice } from "@/lib/backoffice";
import { createStudent } from "@/modules/students/actions";

export const metadata: Metadata = { title: "Register student" };

export default async function NewStudentPage({ params }: { params: Promise<{ area: string }> }) {
  const { base } = await backOffice(params);
  return (
    <>
      <PageHeader title="Register student" description="They will get an email to set their password." crumbs={[{ label: "Students", href: `${base}/students` }, { label: "Register" }]} />
      <Panel className="max-w-3xl">
        <ActionForm action={createStudent} submit="Register student" className="sm:grid-cols-2">
          <Field name="name" label="Full name" required />
          <Field name="email" label="Email" type="email" required />
          <Field name="phone" label="Phone" />
          <StudentProfileFields />
        </ActionForm>
      </Panel>
    </>
  );
}
