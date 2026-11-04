import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { DataTable } from "@/components/tables/data-table";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { parseList } from "@/lib/list";
import { can } from "@/lib/permissions/actor";
import { listLandlords } from "@/modules/landlords/service";

export const metadata: Metadata = { title: "Landlords" };

export default async function LandlordsPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: ["name", "createdAt"], defaultSort: "name", defaultDir: "asc" });
  const { rows, total } = await listLandlords(actor, list);
  return (
    <>
      <PageHeader title="Landlords" actions={can(actor, "landlords.write") ? <LinkButton href={`${base}/landlords/new`}>Add landlord</LinkButton> : undefined} />
      <Panel flush>
        <DataTable
          basePath={`${base}/landlords`}
          params={list}
          rows={rows}
          total={total}
          rowKey={(l) => l.id}
          searchPlaceholder="Search landlords"
          emptyTitle="No landlords yet"
          columns={[
            { key: "name", label: "Contact", sortKey: "name", render: (l) => <Link href={`${base}/landlords/${l.id}`} className="font-medium text-primary hover:underline">{l.contactName}</Link> },
            { key: "company", label: "Company", hideOnMobile: true, render: (l) => l.companyName ?? "—" },
            { key: "email", label: "Email", hideOnMobile: true, render: (l) => l.email },
            { key: "phone", label: "Phone", hideOnMobile: true, render: (l) => l.phone ?? "—" },
            { key: "properties", label: "Properties", align: "right", render: (l) => l._count.properties },
          ]}
        />
      </Panel>
    </>
  );
}
