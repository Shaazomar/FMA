import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Panel } from "@/components/layout/page";
import { DataTable } from "@/components/tables/data-table";
import { requireActor } from "@/lib/auth/session";
import { parseList, type RawParams } from "@/lib/list";
import { listProperties } from "@/modules/properties/service";

export const metadata: Metadata = { title: "Properties" };

export default async function LandlordProperties({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await requireActor("LANDLORD");
  const list = parseList(await searchParams, { sortable: ["name", "city"], defaultSort: "name", defaultDir: "asc" });
  const { rows, total } = await listProperties(actor, list);
  return (
    <>
      <PageHeader title="Properties" />
      <Panel flush>
        <DataTable basePath="/landlord/properties" params={list} rows={rows} total={total} rowKey={(p) => p.id} searchPlaceholder="Search properties" emptyTitle="No properties yet"
          columns={[
            { key: "name", label: "Property", sortKey: "name", render: (p) => <Link href={`/landlord/properties/${p.id}`} className="font-medium text-primary hover:underline">{p.name}</Link> },
            { key: "city", label: "City", sortKey: "city", hideOnMobile: true, render: (p) => p.city },
            { key: "beds", label: "Beds", align: "right", render: (p) => p.stats.beds },
            { key: "occupied", label: "Occupied", align: "right", render: (p) => p.stats.occupied },
            { key: "occupancy", label: "Occupancy", align: "right", render: (p) => `${p.stats.occupancy}%` },
          ]} />
      </Panel>
    </>
  );
}
