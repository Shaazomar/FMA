import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/forms/form";
import { AppShell } from "@/components/layout/app-shell";
import { Facts, PageHeader, Panel } from "@/components/layout/page";
import { requireActor } from "@/lib/auth/session";
import { titleCase } from "@/lib/format";
import { updatePassword } from "@/modules/auth/actions";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage() {
  const actor = await requireActor();
  return (
    <AppShell actor={actor}>
      <PageHeader title="Account" />
      <div className="grid max-w-3xl gap-4">
        <Panel title="Your details"><Facts items={[["Name", actor.name], ["Email", actor.email], ["Role", titleCase(actor.role)]]} /></Panel>
        <Panel title="Change password" description="You will need to sign in again afterwards.">
          <ActionForm action={updatePassword} submit="Change password" className="max-w-sm" reset>
            <Field name="current" label="Current password" type="password" autoComplete="current-password" required />
            <Field name="next" label="New password" type="password" autoComplete="new-password" hint="At least 10 characters." required />
          </ActionForm>
        </Panel>
      </div>
    </AppShell>
  );
}
