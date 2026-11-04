// URL-driven pagination, search, sort and filters for server-rendered tables.
export type RawParams = Record<string, string | string[] | undefined>;

export type ListParams = {
  page: number;
  pageSize: number;
  skip: number;
  q: string;
  sort: string;
  dir: "asc" | "desc";
  filter: (name: string) => string | undefined;
  raw: RawParams;
};

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export function parseList(raw: RawParams, options: { sortable: string[]; defaultSort: string; defaultDir?: "asc" | "desc"; pageSize?: number }): ListParams {
  const page = Math.max(1, Number(first(raw.page)) || 1);
  const pageSize = options.pageSize ?? 20;
  const requested = first(raw.sort) ?? "";
  const sort = options.sortable.includes(requested) ? requested : options.defaultSort;
  const dirParam = first(raw.dir);
  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    q: (first(raw.q) ?? "").trim().slice(0, 100),
    sort,
    dir: dirParam === "asc" || dirParam === "desc" ? dirParam : (options.defaultDir ?? "desc"),
    filter: (name) => first(raw[name]) || undefined,
    raw,
  };
}

export type Paged<T> = { rows: T[]; total: number };

export const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });

export function enumFilter<T extends string>(value: string | undefined, allowed: Record<string, T>): T | undefined {
  return value && value in allowed ? (value as T) : undefined;
}
