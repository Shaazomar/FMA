import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page";
import { NotificationsPanel } from "@/components/layout/shared-lists";
import { requireActor } from "@/lib/auth/session";
import { parseList, type RawParams } from "@/lib/list";

export const metadata: Metadata = { title: "Notifications" };

export default async function Page({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await requireActor("LANDLORD");
  return (<><PageHeader title="Notifications" /><NotificationsPanel actor={actor} params={parseList(await searchParams, { sortable: [], defaultSort: "" })} basePath="/landlord/notifications" /></>);
}
