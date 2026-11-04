import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/layout/page";
import { DataTable, enumOptions } from "@/components/tables/data-table";
import { StatusBadge } from "@/components/ui/status-badge";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { formatDate, formatMoney, titleCase } from "@/lib/format";
import { parseList } from "@/lib/list";
import { listContracts } from "@/modules/contracts/service";
import { ContractStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Contracts" };

export default async function ContractsPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: [], defaultSort: "createdAt" });
  const { rows, total } = await listContracts(actor, list);
  return (
    <>
      <PageHeader title="Contracts" description="Rental agreements and their signature status." />
      <Panel flush>
        <DataTable
          basePath={`${base}/contracts`}
          params={list}
          rows={rows}
          total={total}
          rowKey={(c) => c.id}
          searchPlaceholder="Search by reference or student"
          filters={[{ name: "status", label: "Status", options: enumOptions(ContractStatus, titleCase) }]}
          emptyTitle="No contracts yet"
          emptyDescription="A contract is created when a room is allocated."
          columns={[
            { key: "ref", label: "Reference", render: (c) => <Link href={`${base}/contracts/${c.id}`} className="font-medium text-primary hover:underline">{c.agreement.reference}</Link> },
            { key: "student", label: "Student", render: (c) => c.student.user.name },
            { key: "property", label: "Property", hideOnMobile: true, render: (c) => c.agreement.property.name },
            { key: "rent", label: "Rent", align: "right", hideOnMobile: true, render: (c) => formatMoney(c.agreement.monthlyRent, c.agreement.currency) },
            { key: "sent", label: "Sent", hideOnMobile: true, render: (c) => formatDate(c.sentAt) },
            { key: "status", label: "Status", render: (c) => <StatusBadge status={c.status} /> },
          ]}
        />
      </Panel>
    </>
  );
}
