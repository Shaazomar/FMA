import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, CheckField, Field } from "@/components/forms/form";
import { StudentProfileFields } from "@/components/forms/student-fields";
import { EmptyState, Facts, LinkButton, PageHeader, Panel } from "@/components/layout/page";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { backOffice, type RecordProps } from "@/lib/backoffice";
import { formatDate, formatMoney } from "@/lib/format";
import { load } from "@/lib/load";
import { updateStudent } from "@/modules/students/actions";
import { getStudent } from "@/modules/students/service";
import { InvitationPanel } from "@/components/layout/invitation-panel";

export const metadata: Metadata = { title: "Student" };

function Rows({ items, empty }: { items: { key: string; main: React.ReactNode; detail: string; side: React.ReactNode }[]; empty: string }) {
  if (items.length === 0) return <EmptyState title={empty} />;
  return (
    <ul>
      {items.map((i) => (
        <li key={i.key} className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0">
          <span className="min-w-0"><span className="block font-medium text-primary">{i.main}</span><span className="text-xs text-muted-foreground">{i.detail}</span></span>
          <span className="tabular shrink-0">{i.side}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function StudentPage({ params }: RecordProps) {
  const { actor, base } = await backOffice(params);
  const { id } = await params;
  const s = await load(getStudent(actor, id));
  return (
    <>
      <PageHeader title={s.user.name} description={s.user.email} crumbs={[{ label: "Students", href: `${base}/students` }, { label: s.user.name }]} actions={<><StatusBadge status={s.status} /><LinkButton variant="outline" href={`${base}/applications?newFor=${s.id}`}>New application</LinkButton></>} />
      <Tabs defaultValue="overview">
        <TabsList className="mb-3 flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="applications">Applications</TabsTrigger>
          <TabsTrigger value="accommodation">Accommodation</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="edit">Edit</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="grid gap-4">
          <InvitationPanel actor={actor} userId={s.userId} />
          <Panel title="Profile">
            <Facts items={[["Phone", s.user.phone], ["Date of birth", s.dateOfBirth ? formatDate(s.dateOfBirth) : null], ["Nationality", s.nationality], ["Institution", s.institution], ["Course", s.courseOfStudy], ["Student number", s.studentNumber], ["Address", [s.addressLine, s.city, s.postcode, s.country].filter(Boolean).join(", ")]]} />
          </Panel>
          <Panel title="Emergency contact"><Facts items={[["Name", s.emergencyName], ["Phone", s.emergencyPhone], ["Relationship", s.emergencyRelation]]} /></Panel>
          <Panel title="Documents" flush>
            <Rows empty="No documents" items={s.documents.map((d) => ({ key: d.id, main: <a href={`/api/documents/${d.id}/download`} className="hover:underline">{d.title}</a>, detail: `v${d.currentVersion}`, side: formatDate(d.createdAt) }))} />
          </Panel>
        </TabsContent>
        <TabsContent value="applications"><Panel flush>
          <Rows empty="No applications" items={s.applications.map((a) => ({ key: a.id, main: <Link href={`${base}/applications/${a.id}`} className="hover:underline">{a.property?.name ?? "No property chosen"}</Link>, detail: `Submitted ${formatDate(a.submittedAt)}`, side: <StatusBadge status={a.status} /> }))} />
        </Panel></TabsContent>
        <TabsContent value="accommodation"><Panel flush>
          <Rows empty="No accommodation history" items={s.allocations.map((a) => ({ key: a.id, main: <Link href={`${base}/allocations/${a.id}`} className="hover:underline">{a.bed.room.property.name}, room {a.bed.room.roomNumber}</Link>, detail: `${formatDate(a.startDate)} to ${formatDate(a.endDate)}`, side: <StatusBadge status={a.status} /> }))} />
        </Panel></TabsContent>
        <TabsContent value="payments" className="grid gap-4">
          <Panel title="Invoices" flush>
            <Rows empty="No invoices" items={s.invoices.map((i) => ({ key: i.id, main: i.number, detail: `Due ${formatDate(i.dueDate)}`, side: <span className="flex items-center gap-2">{formatMoney(i.amount, i.currency)}<StatusBadge status={i.status} /></span> }))} />
          </Panel>
          <Panel title="Payments" flush>
            <Rows empty="No payments" items={s.payments.map((p) => ({ key: p.id, main: p.receiptNumber, detail: formatDate(p.paidAt), side: formatMoney(p.amount, p.currency) }))} />
          </Panel>
        </TabsContent>
        <TabsContent value="edit"><Panel className="max-w-3xl">
          <ActionForm action={updateStudent} submit="Save changes" className="sm:grid-cols-2">
            <input type="hidden" name="id" value={s.id} />
            <Field name="name" label="Full name" defaultValue={s.user.name} required />
            <Field name="phone" label="Phone" defaultValue={s.user.phone} />
            <StudentProfileFields student={s} />
            <CheckField name="whatsappOptIn" label="Send WhatsApp notifications" defaultChecked={s.user.whatsappOptIn} />
          </ActionForm>
        </Panel></TabsContent>
      </Tabs>
    </>
  );
}
