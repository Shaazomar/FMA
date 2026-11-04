import type { Metadata } from "next";
import Link from "next/link";
import { AutoSubmitSelect, ActionButton } from "@/components/forms/form";
import { TrendChart, StatusBars } from "@/components/charts/charts";
import { EmptyState, Kpi, KpiGrid, LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { enumOptions } from "@/components/tables/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { dateOnly, endOfMonth, formatDateTime, formatMoney, isoDate, startOfMonth, titleCase, todayIn } from "@/lib/format";
import { parseList } from "@/lib/list";
import { getSettings } from "@/lib/settings";
import { landlordOptions } from "@/modules/landlords/service";
import { propertyOptions } from "@/modules/properties/service";
import { generateInvoices } from "@/modules/rent/actions";
import { backOfficeDashboard } from "@/modules/reports/service";
import { InvoiceStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const raw = await searchParams;
  const list = parseList(raw, { sortable: [], defaultSort: "" });
  const settings = await getSettings();
  const today = todayIn(settings.timeZone);
  const from = list.filter("from") ?? isoDate(startOfMonth(today));
  const to = list.filter("to") ?? isoDate(endOfMonth(today));
  const [data, properties, landlords] = await Promise.all([
    backOfficeDashboard(actor, { from: dateOnly(from), to: dateOnly(to), propertyId: list.filter("property"), landlordId: list.filter("landlord"), status: list.filter("status") }),
    propertyOptions(actor),
    landlordOptions(actor),
  ]);
  const { kpis, currency } = data;
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Good to see you, ${actor.name.split(" ")[0]}.`}
        actions={
          <>
            <LinkButton href={`${base}/applications?status=SUBMITTED`} variant="outline">Review applications</LinkButton>
            <ActionButton action={generateInvoices} size="lg" variant="default">Generate invoices</ActionButton>
          </>
        }
      />
      <form className="mb-4 flex flex-wrap items-center gap-2" action={`${base}/dashboard`}>
        <Input type="date" name="from" defaultValue={from} aria-label="From date" className="h-9 w-auto bg-card" />
        <Input type="date" name="to" defaultValue={to} aria-label="To date" className="h-9 w-auto bg-card" />
        <AutoSubmitSelect name="property" label="Property" value={list.filter("property")} options={properties.map((p) => ({ value: p.id, label: p.name }))} />
        {actor.role === "ADMIN" && <AutoSubmitSelect name="landlord" label="Landlord" value={list.filter("landlord")} options={landlords.map((l) => ({ value: l.id, label: l.companyName ?? l.contactName }))} />}
        <AutoSubmitSelect name="status" label="Payment status" value={list.filter("status")} options={enumOptions(InvoiceStatus, titleCase)} />
        <Button type="submit" variant="outline" size="lg">Apply</Button>
      </form>
      <KpiGrid>
        <Kpi label="Properties" value={kpis.properties} hint={`${kpis.rooms} rooms, ${kpis.beds} beds`} href={`${base}/properties`} />
        <Kpi label="Occupancy" value={`${kpis.occupancy}%`} hint={`${kpis.occupied} occupied, ${kpis.available} vacant`} href={`${base}/allocations`} />
        <Kpi label="Students" value={kpis.students} hint={`${kpis.newApps} new applications`} href={`${base}/students`} />
        <Kpi label="Pending applications" value={kpis.pendingApps} href={`${base}/applications`} tone={kpis.pendingApps ? "warning" : undefined} />
        <Kpi label="Rent collected" value={formatMoney(kpis.revenue, currency)} hint="In selected period" href={`${base}/payments`} />
        <Kpi label="Outstanding rent" value={formatMoney(kpis.outstanding, currency)} hint={`${kpis.overdueCount} overdue invoices`} href={`${base}/rent?status=OVERDUE`} tone={kpis.overdueCount ? "danger" : undefined} />
        <Kpi label="Open maintenance" value={kpis.maintenanceOpen} hint={`${kpis.urgent} high priority`} href={`${base}/maintenance`} tone={kpis.urgent ? "warning" : undefined} />
        <Kpi label="Cleaning completed" value={`${kpis.cleaningRate}%`} hint={`${kpis.cleaningDone} of ${kpis.cleaningAll} tasks`} href={`${base}/cleaning`} />
      </KpiGrid>
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Rent collected" description="Last 12 months" className="lg:col-span-2"><TrendChart data={data.revenueTrend} dataKey="revenue" kind={{ type: "money", currency }} /></Panel>
        <Panel title="Invoices by status" description="Due in selected period">
          {data.paymentStatus.length ? <StatusBars data={data.paymentStatus} /> : <EmptyState title="No invoices in this period" />}
        </Panel>
      </div>
      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Occupancy" description="Month end, last 12 months" className="lg:col-span-2"><TrendChart data={data.occupancyTrend} dataKey="occupancy" kind={{ type: "percent" }} /></Panel>
        <Panel title="Pending approvals" flush>
          {data.approvals.length === 0 ? <EmptyState title="Nothing waiting" /> : (
            <ul>
              {data.approvals.map((a) => (
                <li key={a.id} className="border-b border-border px-4 py-2.5 last:border-0">
                  <Link href={`${base}/applications/${a.id}`} className="text-sm font-medium text-primary hover:underline">{a.student.user.name}</Link>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">{a.property?.name}<StatusBadge status={a.status} /></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Recent transactions" flush>
          {data.recentPayments.length === 0 ? <EmptyState title="No payments yet" /> : (
            <ul>
              {data.recentPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0">
                  <span className="min-w-0"><span className="block truncate font-medium text-primary">{p.student.user.name}</span><span className="text-xs text-muted-foreground">{p.invoice.number}</span></span>
                  <span className="tabular shrink-0 font-medium">{formatMoney(p.amount, p.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Recent activity" flush>
          {data.activity.length === 0 ? <EmptyState title="No activity yet" /> : (
            <ul>
              {data.activity.map((a) => (
                <li key={a.id} className="border-b border-border px-4 py-2.5 text-sm last:border-0">
                  <span className="font-medium text-primary">{titleCase(a.action.replace(".", " "))}</span>
                  <span className="block text-xs text-muted-foreground">{a.actorLabel} · {formatDateTime(a.createdAt, settings.timeZone)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
