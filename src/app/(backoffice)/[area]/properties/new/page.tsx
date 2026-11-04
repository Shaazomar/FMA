import type { Metadata } from "next";
import { PropertyForm } from "@/components/forms/property-form";
import { PageHeader, Panel } from "@/components/layout/page";
import { enumOptions } from "@/components/tables/data-table";
import { backOffice } from "@/lib/backoffice";
import { titleCase } from "@/lib/format";
import { landlordOptions } from "@/modules/landlords/service";
import { createProperty } from "@/modules/properties/actions";
import { PropertyType } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Add property" };

export default async function NewPropertyPage({ params }: { params: Promise<{ area: string }> }) {
  const { actor, base } = await backOffice(params);
  const landlords = await landlordOptions(actor);
  return (
    <>
      <PageHeader title="Add property" crumbs={[{ label: "Properties", href: `${base}/properties` }, { label: "Add" }]} />
      <Panel className="max-w-3xl">
        <PropertyForm action={createProperty} submit="Create property" types={enumOptions(PropertyType, titleCase)} landlords={landlords.map((l) => ({ value: l.id, label: l.companyName ?? l.contactName }))} />
      </Panel>
    </>
  );
}
