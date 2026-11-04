import "server-only";
import { env, hasEnv, requireEnv } from "@/lib/env";
import { fetchWithRetry, ProviderError } from "./http";
import { sandboxRecord } from "./sandbox";

export type EmailMessage = { to: string; subject: string; text: string };

export interface EmailProvider {
  key: "resend" | "microsoft365" | "sandbox";
  send(message: EmailMessage): Promise<void>;
}

const resend: EmailProvider = {
  key: "resend",
  async send({ to, subject, text }) {
    await fetchWithRetry("resend", "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${requireEnv("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: requireEnv("EMAIL_FROM"), to, subject, text }),
    });
  },
};

async function graphToken() {
  const response = await fetchWithRetry(
    "microsoft365",
    `https://login.microsoftonline.com/${requireEnv("MS365_TENANT_ID")}/oauth2/v2.0/token`,
    {
      method: "POST",
      body: new URLSearchParams({
        client_id: requireEnv("MS365_CLIENT_ID"),
        client_secret: requireEnv("MS365_CLIENT_SECRET"),
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
    },
  );
  const { access_token } = (await response.json()) as { access_token?: string };
  if (!access_token) throw new ProviderError("microsoft365", "no access token returned");
  return access_token;
}

const microsoft365: EmailProvider = {
  key: "microsoft365",
  async send({ to, subject, text }) {
    const sender = encodeURIComponent(requireEnv("MS365_SENDER"));
    await fetchWithRetry("microsoft365", `https://graph.microsoft.com/v1.0/users/${sender}/sendMail`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await graphToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          subject,
          body: { contentType: "Text", content: text },
          toRecipients: [{ emailAddress: { address: to } }],
        },
      }),
    });
  },
};

const sandbox: EmailProvider = {
  key: "sandbox",
  async send(message) {
    await sandboxRecord("email", message);
  },
};

export function getEmailProvider(): EmailProvider {
  if (hasEnv("RESEND_API_KEY", "EMAIL_FROM")) return resend;
  if (hasEnv("MS365_TENANT_ID", "MS365_CLIENT_ID", "MS365_CLIENT_SECRET", "MS365_SENDER")) return microsoft365;
  return sandbox;
}

export const emailFrom = () => env("EMAIL_FROM");
