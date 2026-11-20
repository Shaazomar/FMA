import { cn } from "cn";
import { titleCase } from "@/lib/format";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const TONES: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-destructive",
  info: "bg-info-soft text-[#10102F]",
  neutral: "bg-neutral-soft text-muted-foreground",
};

const STATUS_TONE: Record<string, Tone> = {
  ACTIVE: "success",
  PAID: "success",
  APPROVED: "success",
  SIGNED: "success",
  COMPLETED: "success",
  VERIFIED: "success",
  RESOLVED: "success",
  SUCCEEDED: "success",
  IN_SERVICE: "success",
  AVAILABLE: "success",
  HELD: "success",
  PROCESSED: "success",
  LIVE: "success",
  SENT: "info",
  ASSIGNED: "info",
  SCHEDULED: "info",
  UNDER_REVIEW: "info",
  REVIEWED: "info",
  VIEWED: "info",
  PARTIALLY_SIGNED: "info",
  IN_PROGRESS: "info",
  RESERVED: "info",
  ALLOCATED: "info",
  ROOM_ALLOCATED: "info",
  AGREEMENT_SENT: "info",
  MOVE_IN_READY: "info",
  APPLICANT: "info",
  OCCUPIED: "info",
  MEDIUM: "info",
  PENDING: "warning",
  PARTIALLY_PAID: "warning",
  PARTIALLY_REFUNDED: "warning",
  SUBMITTED: "warning",
  REPORTED: "warning",
  ADDITIONAL_INFO_REQUIRED: "warning",
  MAINTENANCE: "warning",
  HIGH: "warning",
  SANDBOX: "warning",
  EXPIRED: "warning",
  OVERDUE: "danger",
  REJECTED: "danger",
  DECLINED: "danger",
  MISSED: "danger",
  FAILED: "danger",
  URGENT: "danger",
  OUT_OF_SERVICE: "danger",
  FORFEITED: "danger",
  SUSPENDED: "danger",
  CANCELLED: "neutral",
  REVOKED: "neutral",
  UNAVAILABLE: "neutral",
  REFUNDED: "neutral",
  CLOSED: "neutral",
  ENDED: "neutral",
  FORMER: "neutral",
};

export function StatusBadge({ status, label, tone }: { status: string; label?: string; tone?: Tone }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[tone ?? STATUS_TONE[status] ?? "neutral"])}>
      {label ?? titleCase(status)}
    </span>
  );
}
