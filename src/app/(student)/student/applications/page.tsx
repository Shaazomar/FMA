import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { DataTable } from "@/components/tables/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { parseList, type RawParams } from "@/lib/list";
import { listApplications } from "@/modules/applications/service";

export const metadata: Metadata = { title: "Applications" };

export default async function StudentApplications({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await requireActor("STUDENT");
  const list = parseList(await searchParams, { sortable: [], defaultSort: "createdAt" });
  const { rows, total } = await listApplications(actor, list);
  return (
    <>
      <PageHeader title="Your applications" actions={<LinkButton href="/student/applications/new">New application</LinkButton>} />
      <Panel flush>
        <DataTable basePath="/student/applications" params={list} rows={rows} total={total} rowKey={(a) => a.id} emptyTitle="No applications yet" emptyDescription="Browse accommodation and apply when you're ready."
          columns={[
            { key: "property", label: "Property", render: (a) => <Link href={`/student/applications/${a.id}`} className="font-medium text-primary hover:underline">{a.property?.name ?? "Draft"}</Link> },
            { key: "moveIn", label: "Move-in", hideOnMobile: true, render: (a) => formatDate(a.moveInDate) },
            { key: "status", label: "Status", render: (a) => <StatusBadge status={a.status} /> },
          ]} />
      </Panel>
    </>
  );
}
