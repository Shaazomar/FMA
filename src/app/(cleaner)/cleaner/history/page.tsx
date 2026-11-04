import type { Metadata } from "next";
import { EmptyState, PageHeader, Panel } from "@/components/layout/page";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format";
import { cleanerTasks } from "@/modules/cleaning/service";

export const metadata: Metadata = { title: "History" };

export default async function CleanerHistory() {
  const actor = await requireActor("CLEANER");
  const tasks = await cleanerTasks(actor, true);
  return (
    <>
      <PageHeader title="History" />
      <Panel flush>
        {tasks.length === 0 ? <EmptyState title="No finished tasks yet" /> : (
          <ul>{tasks.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-0">
              <span className="min-w-0"><span className="block truncate text-sm font-medium text-primary">{t.title}</span><span className="text-xs text-muted-foreground">{t.property.name} · {formatDateTime(t.completedAt ?? t.scheduledFor)}</span></span>
              <StatusBadge status={t.status} />
            </li>
          ))}</ul>
        )}
      </Panel>
    </>
  );
}
