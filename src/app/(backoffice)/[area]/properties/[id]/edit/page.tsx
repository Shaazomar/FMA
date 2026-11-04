import type { Metadata } from "next";
import { PropertyForm } from "@/components/forms/property-form";
import { PageHeader, Panel } from "@/components/layout/page";
import { enumOptions } from "@/components/tables/data-table";
import { backOffice, type RecordProps } from "@/lib/backoffice";
import { titleCase } from "@/lib/format";
import { load } from "@/lib/load";
import { landlordOptions } from "@/modules/landlords/service";
import { updateProperty } from "@/modules/properties/actions";
import { getProperty } from "@/modules/properties/service";
import { PropertyType } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Edit property" };

export default async function EditPropertyPage({ params }: RecordProps) {
  const { actor, base } = await backOffice(params);
  const { id } = await params;
  const [p, landlords] = await Promise.all([load(getProperty(actor, id)), landlordOptions(actor)]);
  return (
    <>
      <PageHeader title={`Edit ${p.name}`} crumbs={[{ label: "Properties", href: `${base}/properties` }, { label: p.name, href: `${base}/properties/${id}` }, { label: "Edit" }]} />
      <Panel className="max-w-3xl">
        <PropertyForm
          action={updateProperty}
          submit="Save changes"
          types={enumOptions(PropertyType, titleCase)}
          landlords={landlords.map((l) => ({ value: l.id, label: l.companyName ?? l.contactName }))}
          values={{ ...p, latitude: p.latitude?.toString() ?? null, longitude: p.longitude?.toString() ?? null }}
        />
      </Panel>
    </>
  );
}
