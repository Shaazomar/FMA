import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page";
import { ReportView } from "@/components/layout/report-view";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { parseList } from "@/lib/list";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: [], defaultSort: "" });
  return (
    <>
      <PageHeader title="Reports" description="Figures respect your access to properties." />
      <ReportView actor={actor} list={list} basePath={`${base}/reports`} />
    </>
  );
}
