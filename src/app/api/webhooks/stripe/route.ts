import type { NextRequest } from "next/server";
import { webhookRoute } from "@/lib/webhook-route";
import { handlePaymentWebhook } from "@/modules/rent/service";

export const POST = (request: NextRequest) => webhookRoute(request, handlePaymentWebhook);
