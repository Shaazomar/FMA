import "server-only";
import { hasEnv, requireEnv } from "@/lib/env";
import { fetchWithRetry } from "./http";
import { sandboxRecord } from "./sandbox";

export interface WhatsAppProvider {
  key: "twilio" | "sandbox";
  send(to: string, body: string): Promise<void>;
}

const twilio: WhatsAppProvider = {
  key: "twilio",
  async send(to, body) {
    const sid = requireEnv("TWILIO_ACCOUNT_SID");
    const auth = Buffer.from(`${sid}:${requireEnv("TWILIO_AUTH_TOKEN")}`).toString("base64");
    await fetchWithRetry("twilio", `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: { Authorization: `Basic ${auth}` },
      body: new URLSearchParams({ From: requireEnv("TWILIO_WHATSAPP_FROM"), To: `whatsapp:${to}`, Body: body }),
    });
  },
};

const sandbox: WhatsAppProvider = {
  key: "sandbox",
  async send(to, body) {
    await sandboxRecord("whatsapp", { to, body });
  },
};

export const getWhatsAppProvider = () =>
  hasEnv("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_WHATSAPP_FROM") ? twilio : sandbox;
