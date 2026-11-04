import type { Metadata } from "next";
import Link from "next/link";
import { LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { DataTable } from "@/components/tables/data-table";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { formatMoney } from "@/lib/format";
import { parseList } from "@/lib/list";
import { listProperties } from "@/modules/properties/service";

export const metadata: Metadata = { title: "Properties" };

export default async function PropertiesPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: ["name", "city", "createdAt"], defaultSort: "name", defaultDir: "asc" });
  const { rows, total } = await listProperties(actor, list);
  return (
    <>
      <PageHeader title="Properties" actions={<LinkButton href={`${base}/properties/new`}>Add property</LinkButton>} />
      <Panel flush>
        <DataTable
          basePath={`${base}/properties`}
          params={list}
          rows={rows}
          total={total}
          rowKey={(p) => p.id}
          searchPlaceholder="Search by name, city or address"
          filters={[{ name: "archived", label: "Show", options: [{ value: "1", label: "Archived only" }] }]}
          emptyTitle="No properties yet"
          columns={[
            { key: "name", label: "Property", sortKey: "name", render: (p) => <Link href={`${base}/properties/${p.id}`} className="font-medium text-primary hover:underline">{p.name}</Link> },
            { key: "city", label: "City", sortKey: "city", hideOnMobile: true, render: (p) => p.city },
            { key: "landlord", label: "Landlord", hideOnMobile: true, render: (p) => p.landlord.companyName ?? p.landlord.contactName },
            { key: "rooms", label: "Rooms", align: "right", hideOnMobile: true, render: (p) => p.stats.rooms },
            { key: "beds", label: "Beds", align: "right", hideOnMobile: true, render: (p) => p.stats.beds },
            { key: "available", label: "Available", align: "right", render: (p) => p.stats.available },
            { key: "occupancy", label: "Occupancy", align: "right", render: (p) => `${p.stats.occupancy}%` },
            { key: "rent", label: "Monthly rent", align: "right", hideOnMobile: true, render: (p) => (p.rent ? (p.rent.min === p.rent.max ? formatMoney(p.rent.min) : `${formatMoney(p.rent.min)} – ${formatMoney(p.rent.max)}`) : "—") },
          ]}
        />
      </Panel>
    </>
  );
}
