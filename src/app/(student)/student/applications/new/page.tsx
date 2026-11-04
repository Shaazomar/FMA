import type { Metadata } from "next";
import { ApplicationForm } from "@/components/forms/application-form";
import { PageHeader, Panel } from "@/components/layout/page";
import { enumOptions } from "@/components/tables/data-table";
import { requireActor } from "@/lib/auth/session";
import { titleCase } from "@/lib/format";
import { createAndSubmit } from "@/modules/applications/actions";
import { listedPropertyOptions } from "@/modules/properties/service";
import { RoomType } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "New application" };

export default async function NewApplication({ searchParams }: { searchParams: Promise<{ property?: string }> }) {
  await requireActor("STUDENT");
  const { property } = await searchParams;
  const properties = await listedPropertyOptions();
  return (
    <>
      <PageHeader title="Apply for accommodation" crumbs={[{ label: "Applications", href: "/student/applications" }, { label: "New" }]} />
      <Panel className="max-w-3xl">
        <ApplicationForm action={createAndSubmit} properties={properties.map((p) => ({ value: p.id, label: `${p.name}, ${p.city}` }))} roomTypes={enumOptions(RoomType, titleCase)} values={{ propertyId: property }} />
      </Panel>
    </>
  );
}
