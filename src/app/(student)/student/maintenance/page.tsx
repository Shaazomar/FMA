import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { DataTable } from "@/components/tables/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { formatDate, titleCase } from "@/lib/format";
import { parseList, type RawParams } from "@/lib/list";
import { listMaintenance } from "@/modules/maintenance/service";

export const metadata: Metadata = { title: "Maintenance" };

export default async function StudentMaintenance({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await requireActor("STUDENT");
  const list = parseList(await searchParams, { sortable: [], defaultSort: "createdAt" });
  const { rows, total } = await listMaintenance(actor, list);
  return (
    <>
      <PageHeader title="Maintenance" actions={<LinkButton href="/student/maintenance/new">Report an issue</LinkButton>} />
      <Panel flush>
        <DataTable basePath="/student/maintenance" params={list} rows={rows} total={total} rowKey={(r) => r.id} emptyTitle="No requests yet"
          columns={[
            { key: "title", label: "Request", render: (r) => <Link href={`/student/maintenance/${r.id}`} className="font-medium text-primary hover:underline">{r.title}</Link> },
            { key: "category", label: "Category", hideOnMobile: true, render: (r) => titleCase(r.category) },
            { key: "created", label: "Reported", hideOnMobile: true, render: (r) => formatDate(r.createdAt) },
            { key: "status", label: "Status", render: (r) => <StatusBadge status={r.status} /> },
          ]} />
      </Panel>
    </>
  );
}
