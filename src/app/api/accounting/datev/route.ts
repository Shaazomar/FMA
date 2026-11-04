import { NextResponse, type NextRequest } from "next/server";
import { dateOnly } from "@/lib/format";
import { authedRoute } from "@/lib/route";
import { datevExport } from "@/modules/rent/service";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const now = new Date();
  const from = dateOnly(query.get("from") ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString());
  const to = dateOnly(query.get("to") ?? now.toISOString());
  return authedRoute(async (actor) => {
    const csv = await datevExport(actor, from, new Date(to.getTime() + 86_400_000));
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="datev-bookings.csv"' } });
  });
}
