import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/forms/form";
import { PageHeader, Panel } from "@/components/layout/page";
import { backOffice } from "@/lib/backoffice";
import { getSettings } from "@/lib/settings";
import { updateSettings } from "@/modules/users/actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ params }: { params: Promise<{ area: string }> }) {
  await backOffice(params);
  const s = await getSettings();
  return (
    <>
      <PageHeader title="Settings" />
      <Panel className="max-w-3xl">
        <ActionForm action={updateSettings} submit="Save settings" className="sm:grid-cols-2">
          <Field name="organizationName" label="Organization name" defaultValue={s.organizationName} required />
          <Field name="currency" label="Currency" defaultValue={s.currency} required hint="3-letter code, such as EUR" />
          <Field name="timeZone" label="Time zone" defaultValue={s.timeZone} required hint="For example Europe/Berlin" />
          <Field name="rentDueDay" label="Rent due day" type="number" min={1} defaultValue={s.rentDueDay} required />
          <Field name="invoiceLeadDays" label="Invoice lead time (days)" type="number" min={0} defaultValue={s.invoiceLeadDays} required />
          <Field name="contractExpiryDays" label="Contract offer valid (days)" type="number" min={1} defaultValue={s.contractExpiryDays} required />
          <Field name="invitationExpiryDays" label="Invitation links valid (days)" type="number" min={1} defaultValue={s.invitationExpiryDays} required />
          <Field name="reminderDays" label="Overdue reminders (days after due)" defaultValue={s.reminderDays.join(", ")} required />
          <Field name="cleaningChecklist" label="Default cleaning checklist" rows={6} defaultValue={s.cleaningChecklist.join("\n")} required hint="One item per line." className="sm:col-span-2" />
          <Field name="agreementTerms" label="Rental agreement terms" rows={10} defaultValue={s.agreementTerms} required hint="Must be reviewed by a lawyer before real use." className="sm:col-span-2" />
        </ActionForm>
      </Panel>
    </>
  );
}
