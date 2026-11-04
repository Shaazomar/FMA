import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { EmptyState, PageHeader, Panel } from "@/components/layout/page";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { cleanerTasks } from "@/modules/cleaning/service";

export const metadata: Metadata = { title: "My tasks" };

export default async function CleanerTasks() {
  const actor = await requireActor("CLEANER");
  const tasks = await cleanerTasks(actor, false);
  return (
    <>
      <PageHeader title="My tasks" />
      {tasks.length === 0 ? <Panel><EmptyState title="No tasks right now" /></Panel> : (
        <ul className="grid gap-3">
          {tasks.map((t) => (
            <li key={t.id}>
              <Link href={`/cleaner/tasks/${t.id}`} className="flex min-h-16 items-center gap-3 rounded-lg border border-border bg-card p-4 active:bg-muted">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-primary">{t.title}</span>
                  <span className="block text-sm text-muted-foreground">{t.property.name}{t.room ? `, room ${t.room.roomNumber}` : ""}</span>
                  <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">{formatDateTime(t.scheduledFor)}<StatusBadge status={t.status} /></span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
