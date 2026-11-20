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
import { dateOnly, endOfMonth, formatDate, formatDateTime, formatMoney, isoDate, startOfMonth, titleCase, todayIn } from "@/lib/format";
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
  const { kpis, currency, todayActivities } = data;
  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Welcome back, ${actor.name.split(" ")[0]}. Here is your accommodation operation at a glance.`}
        actions={
          <>
            <LinkButton href={`${base}/applications?status=SUBMITTED`} variant="outline">Review applications</LinkButton>
            <ActionButton action={generateInvoices} size="lg" variant="default">Generate invoices</ActionButton>
          </>
        }
      />
      <form className="mb-5 flex flex-wrap items-center gap-2" action={`${base}/dashboard`}>
        <Input type="date" name="from" defaultValue={from} aria-label="From date" className="h-9 w-auto bg-card" />
        <Input type="date" name="to" defaultValue={to} aria-label="To date" className="h-9 w-auto bg-card" />
        <AutoSubmitSelect name="property" label="Property" value={list.filter("property")} options={properties.map((p) => ({ value: p.id, label: p.name }))} />
        {actor.role === "ADMIN" && <AutoSubmitSelect name="landlord" label="Landlord" value={list.filter("landlord")} options={landlords.map((l) => ({ value: l.id, label: l.companyName ?? l.contactName }))} />}
        <AutoSubmitSelect name="status" label="Payment status" value={list.filter("status")} options={enumOptions(InvoiceStatus, titleCase)} />
        <Button type="submit" variant="outline" size="lg">Apply</Button>
      </form>

      {/* All 13 PDF Section 4 Clickable Statistics */}
      <KpiGrid>
        <Kpi label="Total students" value={kpis.students} hint={`${kpis.activeStudents} active`} href={`${base}/students`} />
        <Kpi label="Active students" value={kpis.activeStudents} href={`${base}/students?status=ACTIVE`} />
        <Kpi label="New applications" value={kpis.pendingApps} hint={`${kpis.newApps} in period`} href={`${base}/applications?status=SUBMITTED`} tone={kpis.pendingApps ? "warning" : undefined} />
        <Kpi label="Total properties" value={kpis.properties} hint={`${kpis.beds} beds (${kpis.occupancy}% occupied)`} href={`${base}/properties`} />
        <Kpi label="Total rooms" value={kpis.rooms} href={`${base}/rooms`} />
        <Kpi label="Available rooms" value={kpis.availableRooms} href={`${base}/rooms?status=AVAILABLE`} />
        <Kpi label="Occupied rooms" value={kpis.occupiedRooms} href={`${base}/rooms?status=OCCUPIED`} />
        <Kpi label="Pending rent" value={formatMoney(kpis.pendingRent, currency)} href={`${base}/rent?status=PENDING`} />
        <Kpi label="Overdue rent" value={formatMoney(kpis.overdueRent, currency)} hint={`${kpis.overdueCount} overdue invoices`} href={`${base}/rent?status=OVERDUE`} tone={kpis.overdueCount ? "danger" : undefined} />
        <Kpi label="Total rent collected" value={formatMoney(kpis.revenue, currency)} hint="In selected period" href={`${base}/payments`} />
        <Kpi label="Pending agreements" value={kpis.pendingAgreements} href={`${base}/documents`} tone={kpis.pendingAgreements ? "warning" : undefined} />
        <Kpi label="Cleaning tasks" value={`${kpis.cleaningDone}/${kpis.cleaningAll}`} hint={`${kpis.cleaningRate}% completed`} href={`${base}/cleaning`} />
        <Kpi label="Maintenance requests" value={kpis.maintenanceOpen} hint={`${kpis.urgent} high/urgent`} href={`${base}/maintenance`} tone={kpis.urgent ? "warning" : undefined} />
      </KpiGrid>

      {/* Today's Activities (PDF Section 4) */}
      <div className="mb-5">
        <h2 className="mb-3 text-base font-bold text-[#10102F]">Today&apos;s Activities</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Panel title="New applications" flush>
            {todayActivities.approvals.length === 0 ? <EmptyState title="No new applications" /> : (
              <ul>
                {todayActivities.approvals.map((a) => (
                  <li key={a.id} className="border-b border-border px-4 py-2.5 text-sm last:border-0">
                    <Link href={`${base}/applications/${a.id}`} className="font-medium text-[#10102F] hover:text-brand hover:underline">{a.student.name}</Link>
                    <div className="mt-0.5 flex items-center justify-between text-xs text-muted-foreground"><span>{a.property?.name ?? "Any property"}</span><StatusBadge status={a.status} /></div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Upcoming check-ins" flush>
            {todayActivities.upcomingCheckIns.length === 0 ? <EmptyState title="No upcoming check-ins" /> : (
              <ul>
                {todayActivities.upcomingCheckIns.map((a) => (
                  <li key={a.id} className="border-b border-border px-4 py-2.5 text-sm last:border-0">
                    <Link href={`${base}/check-in-out`} className="font-medium text-[#10102F] hover:text-brand hover:underline">{a.student.name}</Link>
                    <span className="block text-xs text-muted-foreground">{a.bed.room.property.name} · {formatDate(a.startDate)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Upcoming check-outs" flush>
            {todayActivities.upcomingCheckOuts.length === 0 ? <EmptyState title="No upcoming check-outs" /> : (
              <ul>
                {todayActivities.upcomingCheckOuts.map((a) => (
                  <li key={a.id} className="border-b border-border px-4 py-2.5 text-sm last:border-0">
                    <Link href={`${base}/check-in-out`} className="font-medium text-[#10102F] hover:text-brand hover:underline">{a.student.name}</Link>
                    <span className="block text-xs text-muted-foreground">{a.bed.room.property.name} · {formatDate(a.endDate)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Rent due & overdue" flush>
            {todayActivities.dueTodayInvoices.length === 0 && todayActivities.overdueInvoicesList.length === 0 ? <EmptyState title="No rent due" /> : (
              <ul>
                {[...todayActivities.overdueInvoicesList, ...todayActivities.dueTodayInvoices].slice(0, 5).map((inv) => (
                  <li key={inv.id} className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-sm last:border-0">
                    <Link href={`${base}/rent?q=${inv.number}`} className="truncate font-medium text-[#10102F] hover:text-brand hover:underline">{inv.student.name}</Link>
                    <StatusBadge status={inv.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Agreements awaiting signatures" flush>
            {todayActivities.awaitingContracts.length === 0 ? <EmptyState title="None awaiting signature" /> : (
              <ul>
                {todayActivities.awaitingContracts.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-sm last:border-0">
                    <Link href={`${base}/contracts/${c.id}`} className="truncate font-medium text-[#10102F] hover:text-brand hover:underline">{c.student?.name ?? c.landlord?.contactName ?? c.title}</Link>
                    <StatusBadge status={c.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Cleaning schedules" flush>
            {todayActivities.todaysCleaning.length === 0 ? <EmptyState title="No active cleaning tasks" /> : (
              <ul>
                {todayActivities.todaysCleaning.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-sm last:border-0">
                    <Link href={`${base}/cleaning/${t.id}`} className="truncate font-medium text-[#10102F] hover:text-brand hover:underline">{t.title}</Link>
                    <StatusBadge status={t.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Open maintenance requests" flush className="md:col-span-2">
            {todayActivities.openMaintenanceList.length === 0 ? <EmptyState title="No open maintenance" /> : (
              <ul>
                {todayActivities.openMaintenanceList.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-sm last:border-0">
                    <span className="truncate"><Link href={`${base}/maintenance/${m.id}`} className="font-medium text-[#10102F] hover:text-brand hover:underline">{m.title}</Link> <span className="text-xs text-muted-foreground">· {m.property.name}</span></span>
                    <span className="flex gap-1.5"><StatusBadge status={m.priority} /><StatusBadge status={m.status} /></span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Rent collected" description="Last 12 months" className="lg:col-span-2"><TrendChart data={data.revenueTrend} dataKey="revenue" kind={{ type: "money", currency }} /></Panel>
        <Panel title="Invoices by status" description="Due in selected period">
          {data.paymentStatus.length ? <StatusBars data={data.paymentStatus} /> : <EmptyState title="No invoices in this period" />}
        </Panel>
      </div>
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Occupancy" description="Month end, last 12 months"><TrendChart data={data.occupancyTrend} dataKey="occupancy" kind={{ type: "percent" }} /></Panel>
        <Panel title="Recent payments" flush>
          {data.recentPayments.length === 0 ? <EmptyState title="No payments yet" /> : (
            <ul>
              {data.recentPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0">
                  <span className="min-w-0"><span className="block truncate font-medium text-[#10102F]">{p.student.name}</span><span className="text-xs text-muted-foreground">{p.invoice.number}</span></span>
                  <span className="tabular shrink-0 font-medium">{formatMoney(p.amount, p.currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <Panel title="Recent activity" flush>
        {data.activity.length === 0 ? <EmptyState title="No activity yet" /> : (
          <ul>
            {data.activity.map((a) => (
              <li key={a.id} className="border-b border-border px-4 py-2.5 text-sm last:border-0">
                <span className="font-medium text-[#10102F]">{titleCase(a.action.replace(".", " "))}</span>
                <span className="block text-xs text-muted-foreground">{a.actorLabel} · {formatDateTime(a.createdAt, settings.timeZone)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
