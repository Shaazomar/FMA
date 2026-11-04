import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { DataTable, enumOptions } from "@/components/tables/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { formatDateTime, titleCase } from "@/lib/format";
import { parseList } from "@/lib/list";
import { listCleaningTasks } from "@/modules/cleaning/service";
import { propertyOptions } from "@/modules/properties/service";
import { CleaningStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Cleaning" };

export default async function CleaningPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: [], defaultSort: "scheduledFor" });
  const [{ rows, total }, properties] = await Promise.all([listCleaningTasks(actor, list), propertyOptions(actor)]);
  return (
    <>
      <PageHeader title="Cleaning" actions={<LinkButton href={`${base}/cleaning/new`}>New task</LinkButton>} />
      <Panel flush>
        <DataTable
          basePath={`${base}/cleaning`}
          params={list}
          rows={rows}
          total={total}
          rowKey={(t) => t.id}
          searchPlaceholder="Search tasks"
          filters={[
            { name: "status", label: "Status", options: enumOptions(CleaningStatus, titleCase) },
            { name: "property", label: "Property", options: properties.map((p) => ({ value: p.id, label: p.name })) },
          ]}
          emptyTitle="No cleaning tasks yet"
          columns={[
            { key: "title", label: "Task", render: (t) => <Link href={`${base}/cleaning/${t.id}`} className="font-medium text-primary hover:underline">{t.title}</Link> },
            { key: "property", label: "Property", hideOnMobile: true, render: (t) => t.property.name },
            { key: "cleaner", label: "Cleaner", render: (t) => t.assignedTo.name },
            { key: "when", label: "Scheduled", hideOnMobile: true, render: (t) => formatDateTime(t.scheduledFor) },
            { key: "status", label: "Status", render: (t) => <StatusBadge status={t.status} /> },
          ]}
        />
      </Panel>
    </>
  );
}
