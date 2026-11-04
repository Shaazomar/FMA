import { cn } from "cn";
import { titleCase } from "@/lib/format";

type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const TONES: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-destructive",
  info: "bg-info-soft text-brand",
  neutral: "bg-neutral-soft text-muted-foreground",
};

const STATUS_TONE: Record<string, Tone> = {
  ACTIVE: "success", PAID: "success", APPROVED: "success", SIGNED: "success", COMPLETED: "success", RESOLVED: "success", SUCCEEDED: "success", IN_SERVICE: "success", PROCESSED: "success", SENT: "info", LIVE: "success",
  PENDING: "warning", PARTIALLY_PAID: "warning", SUBMITTED: "warning", ASSIGNED: "info", ACCEPTED: "info", UNDER_REVIEW: "info", VIEWED: "info", PARTIALLY_SIGNED: "info", IN_PROGRESS: "info", RESERVED: "info", ALLOCATED: "info", APPLICANT: "info", WAITING_FOR_PARTS: "warning", ADDITIONAL_INFO_REQUIRED: "warning", REQUIRES_ATTENTION: "warning", HIGH: "warning", SANDBOX: "warning", MEDIUM: "info",
  OVERDUE: "danger", REJECTED: "danger", FAILED: "danger", URGENT: "danger", CANCELLED: "neutral", OUT_OF_SERVICE: "danger", EXPIRED: "warning", REVOKED: "neutral", SUSPENDED: "danger",
};

export function StatusBadge({ status, label, tone }: { status: string; label?: string; tone?: Tone }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", TONES[tone ?? STATUS_TONE[status] ?? "neutral"])}>
      {label ?? titleCase(status)}
    </span>
  );
}
