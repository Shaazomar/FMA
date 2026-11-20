import { Facts, Panel } from "@/components/layout/page";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatDateTime } from "@/lib/format";
import { AccessSubjectType } from "@/generated/prisma/enums";
import { AccessLinkControls } from "./access-link-controls";

type TokenMeta = {
  id: string;
  expiresAt: Date;
  lastAccessedAt: Date | null;
  accessCount: number;
  sentAt: Date | null;
  createdAt: Date;
} | null;

export function AccessLinkPanel({
  subjectType,
  subjectId,
  activeToken,
  canManage,
}: {
  subjectType: AccessSubjectType;
  subjectId: string;
  activeToken: TokenMeta;
  canManage: boolean;
}) {
  return (
    <Panel
      title="Unique Secure Access Link"
      description={
        subjectType === AccessSubjectType.STUDENT
          ? "Students access their accommodation, rent, cleaning, agreements and maintenance using this private link without a password."
          : "Landlords access their assigned properties, occupancy, rental summaries, maintenance and agreements using this private link without a password."
      }
      actions={<StatusBadge status={activeToken ? "ACTIVE" : "REVOKED"} label={activeToken ? "Active link" : "No active link"} />}
    >
      {activeToken ? (
        <div className="mb-4">
          <Facts
            items={[
              ["Expires", formatDateTime(activeToken.expiresAt)],
              ["Last accessed", activeToken.lastAccessedAt ? formatDateTime(activeToken.lastAccessedAt) : "Never"],
              ["Total visits", String(activeToken.accessCount)],
              ["Last emailed", activeToken.sentAt ? formatDateTime(activeToken.sentAt) : "Not emailed"],
            ]}
          />
        </div>
      ) : (
        <p className="mb-4 text-sm text-muted-foreground">No active link exists. Generate one to share portal access.</p>
      )}
      {canManage && <AccessLinkControls subjectType={subjectType} subjectId={subjectId} hasActive={Boolean(activeToken)} />}
    </Panel>
  );
}
