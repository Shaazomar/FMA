import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page";
import { DocumentsPanel } from "@/components/layout/shared-lists";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { parseList } from "@/lib/list";
import { landlordOptions } from "@/modules/landlords/service";
import { propertyOptions } from "@/modules/properties/service";
import { studentOptions } from "@/modules/students/service";

export const metadata: Metadata = { title: "Documents" };

export default async function DocumentsPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: [], defaultSort: "" });
  const [students, properties, landlords] = await Promise.all([studentOptions(actor), propertyOptions(actor), landlordOptions(actor)]);
  return (
    <>
      <PageHeader title="Documents" description="Links expire after five minutes and every download is logged." />
      <DocumentsPanel
        actor={actor}
        params={list}
        basePath={`${base}/documents`}
        linkOptions={{
          students: students.map((s) => ({ value: s.id, label: s.user.name })),
          properties: properties.map((p) => ({ value: p.id, label: p.name })),
          landlords: landlords.map((l) => ({ value: l.id, label: l.companyName ?? l.contactName })),
        }}
      />
    </>
  );
}
