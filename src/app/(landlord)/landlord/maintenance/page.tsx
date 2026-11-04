import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/layout/page";
import { DataTable, enumOptions } from "@/components/tables/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { formatDate, titleCase } from "@/lib/format";
import { parseList, type RawParams } from "@/lib/list";
import { listMaintenance } from "@/modules/maintenance/service";
import { MaintenanceStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Maintenance" };

export default async function LandlordMaintenance({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await requireActor("LANDLORD");
  const list = parseList(await searchParams, { sortable: [], defaultSort: "createdAt" });
  const { rows, total } = await listMaintenance(actor, list);
  return (
    <>
      <PageHeader title="Maintenance" />
      <Panel flush>
        <DataTable basePath="/landlord/maintenance" params={list} rows={rows} total={total} rowKey={(r) => r.id} searchPlaceholder="Search requests" emptyTitle="No maintenance requests"
          filters={[{ name: "status", label: "Status", options: enumOptions(MaintenanceStatus, titleCase) }]}
          columns={[
            { key: "title", label: "Request", render: (r) => <Link href={`/landlord/maintenance/${r.id}`} className="font-medium text-primary hover:underline">{r.title}</Link> },
            { key: "property", label: "Property", hideOnMobile: true, render: (r) => r.property.name },
            { key: "created", label: "Reported", hideOnMobile: true, render: (r) => formatDate(r.createdAt) },
            { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]} />
      </Panel>
    </>
  );
}
