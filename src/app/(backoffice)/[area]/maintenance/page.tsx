import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { DataTable, enumOptions } from "@/components/tables/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { formatDate, titleCase } from "@/lib/format";
import { parseList } from "@/lib/list";
import { listMaintenance } from "@/modules/maintenance/service";
import { propertyOptions } from "@/modules/properties/service";
import { MaintenanceCategory, MaintenancePriority, MaintenanceStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Maintenance" };

export default async function MaintenancePage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: ["priority", "createdAt"], defaultSort: "createdAt" });
  const [{ rows, total }, properties] = await Promise.all([listMaintenance(actor, list), propertyOptions(actor)]);
  return (
    <>
      <PageHeader title="Maintenance" actions={<LinkButton href={`${base}/maintenance/new`}>New request</LinkButton>} />
      <Panel flush>
        <DataTable
          basePath={`${base}/maintenance`}
          params={list}
          rows={rows}
          total={total}
          rowKey={(r) => r.id}
          searchPlaceholder="Search requests"
          filters={[
            { name: "status", label: "Status", options: enumOptions(MaintenanceStatus, titleCase) },
            { name: "priority", label: "Priority", options: enumOptions(MaintenancePriority, titleCase) },
            { name: "category", label: "Category", options: enumOptions(MaintenanceCategory, titleCase) },
            { name: "property", label: "Property", options: properties.map((p) => ({ value: p.id, label: p.name })) },
          ]}
          emptyTitle="No maintenance requests"
          columns={[
            { key: "title", label: "Request", render: (r) => <Link href={`${base}/maintenance/${r.id}`} className="font-medium text-primary hover:underline">{r.title}</Link> },
            { key: "property", label: "Location", hideOnMobile: true, render: (r) => `${r.property.name}${r.room ? `, ${r.room.roomNumber}` : ""}` },
            { key: "category", label: "Category", hideOnMobile: true, render: (r) => titleCase(r.category) },
            { key: "priority", label: "Priority", sortKey: "priority", render: (r) => <StatusBadge status={r.priority} /> },
            { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
            { key: "created", label: "Reported", sortKey: "createdAt", hideOnMobile: true, render: (r) => formatDate(r.createdAt) },
          ]}
        />
      </Panel>
    </>
  );
}
