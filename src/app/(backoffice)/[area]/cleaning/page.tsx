import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { DataTable, enumOptions } from "@/components/tables/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { formatDateTime, titleCase } from "@/lib/format";
import { parseList } from "@/lib/list";
import { listCleaningSchedules, listCleaningTasks } from "@/modules/cleaning/service";
import { propertyOptions } from "@/modules/properties/service";
import { CleaningStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Cleaning" };

export default async function CleaningPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: [], defaultSort: "scheduledFor" });
  const [{ rows, total }, schedules, properties] = await Promise.all([
    listCleaningTasks(actor, list),
    listCleaningSchedules(actor),
    propertyOptions(actor),
  ]);
  return (
    <>
      <PageHeader
        title="Cleaning Management"
        description="Students are responsible for cleaning their accommodation. Assign schedules, track completion and verify with inspection photos."
        actions={<LinkButton href={`${base}/cleaning/new`}>New Task / Schedule</LinkButton>}
      />
      <Panel flush className="mb-4">
        <DataTable
          basePath={`${base}/cleaning`}
          params={list}
          rows={rows}
          total={total}
          rowKey={(t) => t.id}
          searchPlaceholder="Search tasks or students"
          filters={[
            { name: "status", label: "Status", options: enumOptions(CleaningStatus, titleCase) },
            { name: "property", label: "Property", options: properties.map((p) => ({ value: p.id, label: p.name })) },
          ]}
          emptyTitle="No cleaning tasks yet"
          columns={[
            { key: "title", label: "Task", render: (t) => <Link href={`${base}/cleaning/${t.id}`} className="font-medium text-[#10102F] hover:text-brand hover:underline">{t.title}</Link> },
            { key: "property", label: "Property", hideOnMobile: true, render: (t) => `${t.property.name}${t.room ? `, ${t.room.roomNumber}` : ""}` },
            { key: "student", label: "Assigned Student", render: (t) => t.student?.name ?? "Unassigned" },
            { key: "when", label: "Scheduled", hideOnMobile: true, render: (t) => formatDateTime(t.scheduledFor) },
            { key: "status", label: "Status", render: (t) => <StatusBadge status={t.status} /> },
          ]}
        />
      </Panel>
      <Panel title="Recurring Cleaning Schedules" flush>
        {schedules.length === 0 ? (
          <EmptyState title="No recurring cleaning schedules" />
        ) : (
          <ul>
            {schedules.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 text-sm last:border-0">
                <div>
                  <p className="font-medium text-[#10102F]">{s.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {s.property.name}{s.room ? `, Room ${s.room.roomNumber}` : ""} · Student: {s.student?.name ?? "Unassigned"} · {titleCase(s.frequency)}
                  </p>
                </div>
                <span className="text-xs text-muted-foreground">Next due: {formatDateTime(s.nextDueAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
