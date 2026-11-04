import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page";
import { ReportView } from "@/components/layout/report-view";
import { requireActor } from "@/lib/auth/session";
import { parseList, type RawParams } from "@/lib/list";

export const metadata: Metadata = { title: "Financials" };

export default async function LandlordFinance({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await requireActor("LANDLORD");
  return (<><PageHeader title="Financials" description="Gross rent for your properties." /><ReportView actor={actor} list={parseList(await searchParams, { sortable: [], defaultSort: "" })} basePath="/landlord/finance" /></>);
}
