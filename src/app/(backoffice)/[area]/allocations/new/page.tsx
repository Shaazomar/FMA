import type { Metadata } from "next";
import { ActionForm, Field } from "@/components/forms/form";
import { EmptyState, PageHeader, Panel } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { backOffice, type AreaProps } from "@/lib/backoffice";
import { dateOnly, formatMoney, isoDate, moneyInput, titleCase } from "@/lib/format";
import { parseList } from "@/lib/list";
import { allocateRoom } from "@/modules/allocations/actions";
import { allocatableApplications } from "@/modules/applications/service";
import { availableBeds } from "@/modules/properties/service";

export const metadata: Metadata = { title: "Allocate room" };

export default async function NewAllocationPage({ params, searchParams }: AreaProps) {
  const { actor, base } = await backOffice(params);
  const list = parseList(await searchParams, { sortable: [], defaultSort: "" });
  const applications = await allocatableApplications(actor);
  const chosen = applications.find((a) => a.id === list.filter("application"));
  const start = list.filter("start") ?? (chosen?.moveInDate ? isoDate(chosen.moveInDate) : "");
  const end = list.filter("end") ?? (chosen?.moveOutDate ? isoDate(chosen.moveOutDate) : "");
  const ready = chosen && start && end && end > start;
  const beds = ready ? await availableBeds(actor, { propertyId: chosen.propertyId ?? undefined, start: dateOnly(start), end: dateOnly(end) }) : [];
  const selectClass = "h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm";
  const defaultDep = beds[0]?.room.property.depositAmount ? moneyInput(beds[0].room.property.depositAmount) : "0.00";
  return (
    <>
      <PageHeader title="Allocate room" crumbs={[{ label: "Allocations", href: `${base}/allocations` }, { label: "Allocate" }]} />
      <div className="grid max-w-3xl gap-4">
        <Panel title="1. Application and dates">
          {applications.length === 0 ? <EmptyState title="No approved applications are waiting for a room" /> : (
            <form className="grid gap-4 sm:grid-cols-2" action={`${base}/allocations/new`}>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="application">Approved application</Label>
                <select id="application" name="application" defaultValue={chosen?.id ?? ""} required className={selectClass}>
                  <option value="">Choose</option>
                  {applications.map((a) => <option key={a.id} value={a.id}>{a.student.name} · {a.property?.name ?? "Any property"}</option>)}
                </select>
              </div>
              <div className="grid gap-1.5"><Label htmlFor="start">Start date</Label><Input id="start" type="date" name="start" defaultValue={start} className="h-9" /></div>
              <div className="grid gap-1.5"><Label htmlFor="end">End date</Label><Input id="end" type="date" name="end" defaultValue={end} className="h-9" /></div>
              <div><Button type="submit" size="lg" variant="outline">Find available beds</Button></div>
            </form>
          )}
        </Panel>
        {ready && (
          <Panel title="2. Choose a bed" description={`${beds.length} available`}>
            {beds.length === 0 ? <EmptyState title="No beds are free for these dates" description="Try different dates." /> : (
              <ActionForm action={allocateRoom} submit="Allocate and create agreement" className="sm:grid-cols-2">
                <input type="hidden" name="applicationId" value={chosen.id} />
                <input type="hidden" name="startDate" value={start} />
                <input type="hidden" name="endDate" value={end} />
                <Field name="bedId" label="Bed" required emptyOption="Choose" className="sm:col-span-2" options={beds.map((b) => ({ value: b.id, label: `${b.room.property.name} · Room ${b.room.roomNumber}, ${b.label} · ${titleCase(b.room.type)} · ${formatMoney(b.room.monthlyRent)}/month` }))} />
                <Field name="depositAmount" label="Security Deposit" defaultValue={defaultDep} required hint="Tracked in Deposit Ledger & Check-in/Check-out." />
              </ActionForm>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
