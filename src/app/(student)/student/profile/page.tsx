import type { Metadata } from "next";
import { ActionForm, CheckField, Field } from "@/components/forms/form";
import { StudentProfileFields } from "@/components/forms/student-fields";
import { LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { requireActor } from "@/lib/auth/session";
import { updateStudent } from "@/modules/students/actions";
import { getOwnStudent } from "@/modules/students/service";

export const metadata: Metadata = { title: "Profile" };

export default async function StudentProfile() {
  const actor = await requireActor("STUDENT");
  const s = await getOwnStudent(actor);
  return (
    <>
      <PageHeader title="Your profile" description={s.user.email} actions={<LinkButton variant="outline" href="/account">Change password</LinkButton>} />
      <Panel className="max-w-3xl">
        <ActionForm action={updateStudent} submit="Save profile" className="sm:grid-cols-2">
          <input type="hidden" name="id" value={s.id} />
          <Field name="name" label="Full name" defaultValue={s.user.name} required />
          <Field name="phone" label="Phone" defaultValue={s.user.phone} hint="International format, such as +49..." />
          <StudentProfileFields student={s} />
          <CheckField name="whatsappOptIn" label="Send me WhatsApp notifications" defaultChecked={s.user.whatsappOptIn} />
        </ActionForm>
      </Panel>
    </>
  );
}
