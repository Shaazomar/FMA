import { NextResponse, type NextRequest } from "next/server";
import { getStorage, verifyLocal } from "@/lib/integrations/storage";

// Serves files for the local storage adapter only. The HMAC signature and
// expiry stand in for an S3 presigned URL.
export async function GET(request: NextRequest) {
  const verified = verifyLocal(request.nextUrl.searchParams);
  const storage = getStorage();
  if (!verified || storage.key !== "local") return new NextResponse("Not found", { status: 404 });
  const bytes = await storage.get(verified.key).catch(() => null);
  if (!bytes) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": verified.type,
      "Content-Disposition": verified.header,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'",
      "Cache-Control": "private, no-store",
    },
  });
}
