import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, Facts, Kpi, KpiGrid, LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireActor } from "@/lib/auth/session";
import { db } from "@/lib/database/client";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { currentAllocation } from "@/modules/allocations/service";
import { recentNotifications } from "@/modules/notifications/service";
import { studentFinancials } from "@/modules/rent/service";

export const metadata: Metadata = { title: "Dashboard" };

export default async function StudentDashboard() {
  const actor = await requireActor("STUDENT");
  const studentId = actor.studentId!;
  const [allocation, money, application, maintenance, notices] = await Promise.all([
    currentAllocation(studentId),
    studentFinancials(actor),
    db.studentApplication.findFirst({ where: { studentId }, orderBy: { createdAt: "desc" }, include: { property: { select: { name: true } } } }),
    db.maintenanceRequest.findMany({ where: { studentId, status: { notIn: ["CLOSED"] } }, orderBy: { createdAt: "desc" }, take: 3 }),
    recentNotifications(actor),
  ]);
  const room = allocation?.bed.room;
  return (
    <>
      <PageHeader title={`Welcome, ${actor.name.split(" ")[0]}`} />
      <KpiGrid>
        <Kpi label="Monthly rent" value={allocation?.agreement ? formatMoney(allocation.agreement.monthlyRent, allocation.agreement.currency) : "—"} />
        <Kpi label="Next payment due" value={money.next ? formatDate(money.next.dueDate) : "—"} href="/student/payments" />
        <Kpi label="Outstanding balance" value={formatMoney(money.outstanding)} href="/student/payments" tone={money.outstanding ? "warning" : undefined} />
        <Kpi label="Application" value={application ? <StatusBadge status={application.status} /> : "—"} href="/student/applications" />
      </KpiGrid>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Your accommodation">
          {room ? <Facts items={[["Property", room.property.name], ["Room", `${room.roomNumber}, ${allocation.bed.label}`], ["Address", `${room.property.addressLine1}, ${room.property.city}`], ["Stay", `${formatDate(allocation.startDate)} to ${formatDate(allocation.endDate)}`]]} /> : (
            <EmptyState title="No room yet" description="Browse accommodation and apply." action={<LinkButton href="/student/accommodation">Find accommodation</LinkButton>} />
          )}
        </Panel>
        <Panel title="Maintenance requests" flush>
          {maintenance.length === 0 ? <EmptyState title="No open requests" /> : (
            <ul>{maintenance.map((m) => <li key={m.id} className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5 text-sm last:border-0"><Link href={`/student/maintenance/${m.id}`} className="font-medium text-primary hover:underline">{m.title}</Link><StatusBadge status={m.status} /></li>)}</ul>
          )}
        </Panel>
        <Panel title="Recent notifications" flush className="lg:col-span-2">
          {notices.length === 0 ? <EmptyState title="Nothing yet" /> : (
            <ul>{notices.map((n) => <li key={n.id} className="border-b border-border px-4 py-2.5 last:border-0"><p className="text-sm font-medium text-primary">{n.title}</p><p className="text-xs text-muted-foreground">{formatDateTime(n.createdAt)}</p></li>)}</ul>
          )}
        </Panel>
      </div>
    </>
  );
}
