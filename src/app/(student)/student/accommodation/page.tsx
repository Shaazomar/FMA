import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/layout/page";
import { Input } from "@/components/ui/input";
import { requireActor } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { parseList, type RawParams } from "@/lib/list";
import { browseAccommodation } from "@/modules/properties/service";

export const metadata: Metadata = { title: "Find accommodation" };

export default async function BrowsePage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const actor = await requireActor("STUDENT");
  const list = parseList(await searchParams, { sortable: [], defaultSort: "" });
  const { rows } = await browseAccommodation(actor, list);
  return (
    <>
      <PageHeader title="Find accommodation" />
      <form className="mb-4 max-w-sm"><Input name="q" defaultValue={list.q} placeholder="Search by name or city" aria-label="Search accommodation" className="h-9 bg-card" /></form>
      {rows.length === 0 ? <EmptyState title="No accommodation found" /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((p) => (
            <Link key={p.id} href={`/student/accommodation/${p.id}`} className="overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-brand">
              {p.images[0] ? (
                // eslint-disable-next-line @next/next/no-img-element -- served through a signed redirect
                <img src={`/api/photos/property/${p.images[0].id}`} alt={p.images[0].altText ?? p.name} className="aspect-[16/9] w-full object-cover" />
              ) : <div className="flex aspect-[16/9] items-center justify-center bg-muted text-xs text-muted-foreground">No photo yet</div>}
              <div className="p-3">
                <p className="text-sm font-semibold text-primary">{p.name}</p>
                <p className="text-xs text-muted-foreground">{p.city}</p>
                <p className="tabular mt-2 text-sm">{p.rent ? `From ${formatMoney(p.rent.min)}/month` : "Prices on request"}</p>
                <p className="text-xs text-muted-foreground">{p.stats.available} beds available now</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
