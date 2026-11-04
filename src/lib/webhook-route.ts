import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { WebhookSignatureError } from "@/lib/integrations/payments";
import { logger } from "@/lib/logger";

// Signature failures return 400 and are not retried by providers. Processing
// failures return 500 so the provider redelivers.
export async function webhookRoute(request: NextRequest, handle: (raw: string, headers: Headers) => Promise<unknown>) {
  const raw = await request.text();
  try {
    await handle(raw, request.headers);
    return NextResponse.json({ received: true });
  } catch (error) {
    if (error instanceof WebhookSignatureError) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    logger.error("Webhook processing failed", { path: request.nextUrl.pathname, error });
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}
