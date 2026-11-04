import { ActionButton } from "@/components/forms/form";
import { Facts, Panel } from "@/components/layout/page";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDateTime } from "@/lib/format";
import { can, type Actor } from "@/lib/permissions/actor";
import { resend, revoke } from "@/modules/invitations/actions";
import { invitationForUser } from "@/modules/invitations/service";

// Shown on a person's record until they accept. Renders nothing for people the
// viewer may not manage.
export async function InvitationPanel({ actor, userId }: { actor: Actor; userId: string | null }) {
  const invitation = userId ? await invitationForUser(actor, userId) : null;
  if (!invitation || invitation.effective === "ACCEPTED") return null;
  return (
    <Panel
      title="Invitation"
      description="This person cannot sign in until they accept."
      actions={
        <div className="flex gap-2">
          <ActionButton action={resend} fields={{ id: invitation.id }} size="sm">Resend</ActionButton>
          {can(actor, "users.manage") && invitation.effective !== "REVOKED" && (
            <ActionButton action={revoke} fields={{ id: invitation.id }} size="sm" variant="destructive" confirm={{ title: "Revoke this invitation?", description: "The link stops working and the account is deactivated. You can resend later.", label: "Revoke" }}>Revoke</ActionButton>
          )}
        </div>
      }
    >
      <Facts
        items={[
          ["Status", <StatusBadge key="s" status={invitation.effective} />],
          ["Link expires", formatDateTime(invitation.expiresAt)],
          ["Emails sent", invitation.sendCount],
          ["Last delivery error", invitation.lastError],
        ]}
      />
    </Panel>
  );
}
