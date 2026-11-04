import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { cn } from "cn";
import { AutoSubmitSelect } from "@/components/forms/form";
import { EmptyState } from "@/components/layout/page";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ListParams } from "@/lib/list";

export type Column<T> = { key: string; label: string; sortKey?: string; align?: "right"; render: (row: T) => ReactNode; hideOnMobile?: boolean };
export type Filter = { name: string; label: string; options: { value: string; label: string }[] };

function href(base: string, params: ListParams, change: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params.raw)) if (typeof value === "string" && value) query.set(key, value);
  for (const [key, value] of Object.entries(change)) {
    if (value) query.set(key, value);
    else query.delete(key);
  }
  const text = query.toString();
  return text ? `${base}?${text}` : base;
}

// Server-rendered: search, sort, filters and paging all live in the URL, so
// every view is linkable and each query is authorized on the server.
export function DataTable<T>({
  basePath, params, rows, total, columns, rowKey, searchPlaceholder, filters = [], emptyTitle = "Nothing here yet", emptyDescription, emptyAction, toolbar, select,
}: {
  basePath: string;
  params: ListParams;
  rows: T[];
  total: number;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  searchPlaceholder?: string;
  filters?: Filter[];
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  toolbar?: ReactNode;
  select?: (row: T) => ReactNode;
}) {
  const pages = Math.max(1, Math.ceil(total / params.pageSize));
  const filtered = params.q || filters.some((f) => params.filter(f.name));
  return (
    <div>
      {(searchPlaceholder || filters.length > 0 || toolbar) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
          <form className="flex flex-1 flex-wrap items-center gap-2" action={basePath}>
            {params.sort && <input type="hidden" name="sort" value={typeof params.raw.sort === "string" ? params.raw.sort : ""} />}
            {searchPlaceholder && (
              <div className="relative min-w-44 flex-1 sm:max-w-72">
                <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
                <Input name="q" defaultValue={params.q} placeholder={searchPlaceholder} aria-label={searchPlaceholder} className="h-9 pl-8" />
              </div>
            )}
            {filters.map((f) => (
              <AutoSubmitSelect key={f.name} name={f.name} label={f.label} value={params.filter(f.name)} options={f.options} />
            ))}
            {searchPlaceholder && <Button type="submit" variant="outline" size="lg" className="sr-only">Search</Button>}
          </form>
          {toolbar}
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState title={filtered ? "No results" : emptyTitle} description={filtered ? "Try a different search or filter." : emptyDescription} action={filtered ? undefined : emptyAction} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                {select && <th className="w-10 px-4 py-2"><span className="sr-only">Select</span></th>}
                {columns.map((c) => {
                  const active = c.sortKey && params.sort === c.sortKey;
                  const next = active && params.dir === "desc" ? "asc" : "desc";
                  return (
                    <th key={c.key} scope="col" className={cn("px-4 py-2 font-medium whitespace-nowrap", c.align === "right" && "text-right", c.hideOnMobile && "hidden md:table-cell")}>
                      {c.sortKey ? (
                        <Link href={href(basePath, params, { sort: c.sortKey, dir: next, page: undefined })} className="inline-flex items-center gap-1 hover:text-foreground">
                          {c.label}
                          {active && (params.dir === "desc" ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />)}
                        </Link>
                      ) : c.label}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={rowKey(row)} className="border-b border-border last:border-0 hover:bg-muted/30">
                  {select && <td className="px-4 py-2.5">{select(row)}</td>}
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-4 py-2.5 align-middle", c.align === "right" && "tabular text-right", c.hideOnMobile && "hidden md:table-cell")}>{c.render(row)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > 0 && (
        <div className="flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
          <span className="tabular">{total} {total === 1 ? "record" : "records"}</span>
          {pages > 1 && (
            <div className="flex items-center gap-1">
              <Link aria-label="Previous page" aria-disabled={params.page <= 1} href={href(basePath, params, { page: String(params.page - 1) })} className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), params.page <= 1 && "pointer-events-none opacity-40")}><ChevronLeft /></Link>
              <span className="tabular px-1">Page {params.page} of {pages}</span>
              <Link aria-label="Next page" aria-disabled={params.page >= pages} href={href(basePath, params, { page: String(params.page + 1) })} className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), params.page >= pages && "pointer-events-none opacity-40")}><ChevronRight /></Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export const enumOptions = (values: Record<string, string>, label: (v: string) => string) => Object.keys(values).map((value) => ({ value, label: label(value) }));
