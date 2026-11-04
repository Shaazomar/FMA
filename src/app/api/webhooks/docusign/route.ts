import type { NextRequest } from "next/server";
import { webhookRoute } from "@/lib/webhook-route";
import { handleEsignWebhook } from "@/modules/contracts/service";

export const POST = (request: NextRequest) => webhookRoute(request, handleEsignWebhook);
