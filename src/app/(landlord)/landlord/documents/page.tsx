import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page";
import { DocumentsPanel } from "@/components/layout/shared-lists";
import { requireActor } from "@/lib/auth/session";
import { parseList, type RawParams } from "@/lib/list";

export const metadata: Metadata = { title: "Documents" };

export default async function Page({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await requireActor("LANDLORD");
  return (<><PageHeader title="Documents" /><DocumentsPanel actor={actor} params={parseList(await searchParams, { sortable: [], defaultSort: "" })} basePath="/landlord/documents" /></>);
}
