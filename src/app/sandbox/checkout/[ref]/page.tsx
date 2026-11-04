import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/forms/form";
import { SandboxNotice } from "@/components/layout/page";
import { requireActor } from "@/lib/auth/session";
import { db } from "@/lib/database/client";
import { formatMoney } from "@/lib/format";
import { getPaymentGateway } from "@/lib/integrations/payments";
import { sandboxCheckout } from "@/lib/sandbox-actions";

export const metadata: Metadata = { title: "Sandbox checkout" };

export default async function SandboxCheckout({ params }: { params: Promise<{ ref: string }> }) {
  if (getPaymentGateway().key !== "SANDBOX") notFound();
  const actor = await requireActor("STUDENT");
  const { ref } = await params;
  const t = await db.paymentTransaction.findFirst({ where: { provider: "SANDBOX", providerRef: ref, initiatedById: actor.userId, status: "PENDING" }, include: { invoice: true } });
  if (!t) notFound();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4">
      <SandboxNotice>Sandbox checkout. This simulates Stripe. No real money moves.</SandboxNotice>
      <div className="rounded-lg border border-border bg-card p-6">
        <p className="text-sm text-muted-foreground">{t.invoice.description}</p>
        <p className="tabular mt-1 text-2xl font-semibold text-primary">{formatMoney(t.amount, t.currency)}</p>
        <div className="mt-4 flex gap-2">
          <ActionButton action={sandboxCheckout} fields={{ ref, outcome: "succeeded" }} variant="default" size="lg">Simulate success</ActionButton>
          <ActionButton action={sandboxCheckout} fields={{ ref, outcome: "failed" }} variant="destructive" size="lg">Simulate decline</ActionButton>
        </div>
      </div>
    </main>
  );
}
