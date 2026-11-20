import { NextResponse, type NextRequest } from "next/server";
import { getActor } from "@/lib/auth/session";
import { ROLE_HOME } from "@/lib/permissions/actor";

// Notifications and actions link to /bo/...; this resolves to the viewer's area.
export async function GET(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const actor = await getActor();
  if (!actor) return NextResponse.redirect(new URL("/login", request.url));
  const area = actor.role === "ADMIN" ? "admin" : actor.role === "MANAGER" ? "manager" : null;
  const safe = path.filter((p) => /^[\w-]+$/.test(p)).join("/");
  return NextResponse.redirect(new URL(area ? `/${area}/${safe}` : ROLE_HOME[actor.role], request.url));
}
