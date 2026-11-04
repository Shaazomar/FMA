import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/forms/form";
import { LandlordFields } from "@/components/forms/landlord-fields";
import { PageHeader, Panel } from "@/components/layout/page";
import { backOffice } from "@/lib/backoffice";
import { can } from "@/lib/permissions/actor";
import { createLandlord } from "@/modules/landlords/actions";

export const metadata: Metadata = { title: "Add landlord" };

export default async function NewLandlordPage({ params }: { params: Promise<{ area: string }> }) {
  const { actor, base } = await backOffice(params);
  if (!can(actor, "landlords.write")) notFound();
  return (
    <>
      <PageHeader title="Add landlord" crumbs={[{ label: "Landlords", href: `${base}/landlords` }, { label: "Add" }]} />
      <Panel className="max-w-3xl"><ActionForm action={createLandlord} submit="Create landlord" className="sm:grid-cols-2"><LandlordFields /></ActionForm></Panel>
    </>
  );
}
