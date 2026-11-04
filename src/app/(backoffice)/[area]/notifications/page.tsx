import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page";
import { NotificationsPanel } from "@/components/layout/shared-lists";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { parseList } from "@/lib/list";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: [], defaultSort: "" });
  return (<><PageHeader title="Notifications" /><NotificationsPanel actor={actor} params={list} basePath={`${base}/notifications`} /></>);
}
