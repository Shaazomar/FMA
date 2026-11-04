import type { Metadata } from "next";
import { PageHeader, Panel } from "@/components/layout/page";
import { DataTable } from "@/components/tables/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { parseList, type RawParams } from "@/lib/list";
import { listContracts } from "@/modules/contracts/service";

export const metadata: Metadata = { title: "Agreements" };

export default async function LandlordAgreements({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await requireActor("LANDLORD");
  const list = parseList(await searchParams, { sortable: [], defaultSort: "" });
  const { rows, total } = await listContracts(actor, list);
  return (
    <>
      <PageHeader title="Rental agreements" description="Tenant identity is kept private." />
      <Panel flush>
        <DataTable basePath="/landlord/agreements" params={list} rows={rows} total={total} rowKey={(c) => c.id} searchPlaceholder="Search by reference" emptyTitle="No agreements yet"
          columns={[
            { key: "ref", label: "Reference", render: (c) => <span className="font-medium text-primary">{c.agreement.reference}</span> },
            { key: "property", label: "Property", render: (c) => c.agreement.property.name },
            { key: "room", label: "Room", hideOnMobile: true, render: (c) => c.agreement.allocation.bed.room.roomNumber },
            { key: "term", label: "Term", hideOnMobile: true, render: (c) => `${formatDate(c.agreement.startDate)} – ${formatDate(c.agreement.endDate)}` },
            { key: "rent", label: "Rent", align: "right", render: (c) => formatMoney(c.agreement.monthlyRent, c.agreement.currency) },
            { key: "status", label: "Status", render: (c) => <StatusBadge status={c.status} /> },
          ]} />
      </Panel>
    </>
  );
}
