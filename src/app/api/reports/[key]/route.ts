import { NextResponse, type NextRequest } from "next/server";
import { dateOnly, formatDate } from "@/lib/format";
import { renderReport } from "@/lib/pdf";
import { authedRoute } from "@/lib/route";
import { runReport, toCsv } from "@/modules/reports/service";

const validDate = (value: string | null, fallback: Date) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? dateOnly(value) : fallback);

export async function GET(request: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const query = request.nextUrl.searchParams;
  const now = new Date();
  const from = validDate(query.get("from"), new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)));
  const to = validDate(query.get("to"), now);
  return authedRoute(async (actor) => {
    const report = await runReport(actor, key, { from, to, propertyId: query.get("property") || undefined });
    const name = `${key}-${from.toISOString().slice(0, 10)}-${to.toISOString().slice(0, 10)}`;
    if (query.get("format") === "pdf") {
      const pdf = await renderReport({
        title: report.title,
        subtitle: `${formatDate(from)} to ${formatDate(to)}`,
        summary: report.summary,
        columns: report.columns.map((c) => c.label),
        rows: report.rows.map((row) => report.columns.map((c) => String(row[c.key] ?? ""))),
      });
      return new NextResponse(Buffer.from(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"` } });
    }
    return new NextResponse(`﻿${toCsv(report)}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` } });
  });
}
