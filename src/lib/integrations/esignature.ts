import "server-only";
import { createHmac, createSign, randomUUID } from "node:crypto";
import { hmacHex, safeEqual, sha256 } from "@/lib/auth/crypto";
import { DomainError } from "@/lib/errors";
import { appSecret, hasEnv, requireEnv, sandboxAllowed } from "@/lib/env";
import { stampSandboxSignature } from "@/lib/pdf";
import { fetchWithRetry, ProviderError } from "./http";
import { WebhookSignatureError } from "./payments";

export type EnvelopeStatus = "SENT" | "VIEWED" | "PARTIALLY_SIGNED" | "SIGNED" | "EXPIRED" | "CANCELLED";

export type EnvelopeEvent = { eventId: string; type: string; envelopeId: string; status: EnvelopeStatus | null };

export type EnvelopeInput = { subject: string; fileName: string; pdf: Uint8Array; signerName: string; signerEmail: string };

export interface ESignatureProvider {
  key: "docusign" | "sandbox";
  createEnvelope(input: EnvelopeInput): Promise<string>;
  voidEnvelope(envelopeId: string, reason: string): Promise<void>;
  downloadSigned(envelopeId: string, original: () => Promise<Uint8Array>): Promise<Uint8Array>;
  parseWebhook(rawBody: string, headers: Headers): Promise<EnvelopeEvent>;
  // Null when the provider delivers the link by email itself.
  signingUrl(envelopeId: string): string | null;
}

const base64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

async function docusignToken() {
  const host = requireEnv("DOCUSIGN_OAUTH_HOST");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(
    JSON.stringify({
      iss: requireEnv("DOCUSIGN_INTEGRATION_KEY"),
      sub: requireEnv("DOCUSIGN_USER_ID"),
      aud: host,
      iat: now,
      exp: now + 3000,
      scope: "signature impersonation",
    }),
  )}`;
  const key = Buffer.from(requireEnv("DOCUSIGN_PRIVATE_KEY_BASE64"), "base64").toString();
  const assertion = `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(key, "base64url")}`;
  const response = await fetchWithRetry("docusign", `https://${host}/oauth/token`, {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  const { access_token } = (await response.json()) as { access_token?: string };
  if (!access_token) throw new ProviderError("docusign", "no access token returned");
  return access_token;
}

async function docusignFetch(path: string, init: RequestInit = {}) {
  const url = `${requireEnv("DOCUSIGN_BASE_URL")}/restapi/v2.1/accounts/${requireEnv("DOCUSIGN_ACCOUNT_ID")}${path}`;
  return fetchWithRetry("docusign", url, {
    ...init,
    headers: { Authorization: `Bearer ${await docusignToken()}`, "Content-Type": "application/json", ...init.headers },
  });
}

const DOCUSIGN_EVENTS: Record<string, EnvelopeStatus> = {
  "envelope-sent": "SENT",
  "envelope-delivered": "VIEWED",
  "recipient-delivered": "VIEWED",
  "recipient-completed": "PARTIALLY_SIGNED",
  "envelope-completed": "SIGNED",
  "envelope-declined": "CANCELLED",
  "envelope-voided": "CANCELLED",
};

const docusign: ESignatureProvider = {
  key: "docusign",
  async createEnvelope({ subject, fileName, pdf, signerName, signerEmail }) {
    const response = await docusignFetch("/envelopes", {
      method: "POST",
      body: JSON.stringify({
        emailSubject: subject,
        status: "sent",
        documents: [{ documentId: "1", name: fileName, fileExtension: "pdf", documentBase64: Buffer.from(pdf).toString("base64") }],
        recipients: {
          signers: [
            {
              email: signerEmail,
              name: signerName,
              recipientId: "1",
              routingOrder: "1",
              tabs: { signHereTabs: [{ anchorString: "/sig1/", anchorUnits: "pixels", anchorYOffset: "-6" }] },
            },
          ],
        },
      }),
    });
    const { envelopeId } = (await response.json()) as { envelopeId?: string };
    if (!envelopeId) throw new ProviderError("docusign", "no envelope ID returned");
    return envelopeId;
  },
  async voidEnvelope(envelopeId, reason) {
    await docusignFetch(`/envelopes/${envelopeId}`, {
      method: "PUT",
      body: JSON.stringify({ status: "voided", voidedReason: reason }),
    });
  },
  async downloadSigned(envelopeId) {
    const response = await docusignFetch(`/envelopes/${envelopeId}/documents/combined`);
    return new Uint8Array(await response.arrayBuffer());
  },
  async parseWebhook(rawBody, headers) {
    const expected = createHmac("sha256", requireEnv("DOCUSIGN_WEBHOOK_SECRET")).update(rawBody).digest("base64");
    if (!safeEqual(headers.get("x-docusign-signature-1") ?? "", expected)) throw new WebhookSignatureError("Invalid DocuSign signature");
    const payload = JSON.parse(rawBody) as { event: string; generatedDateTime?: string; data?: { envelopeId?: string } };
    const envelopeId = payload.data?.envelopeId;
    if (!envelopeId) throw new ProviderError("docusign", "webhook has no envelope ID");
    return {
      eventId: sha256(`${envelopeId}:${payload.event}:${payload.generatedDateTime ?? rawBody}`),
      type: payload.event,
      envelopeId,
      status: DOCUSIGN_EVENTS[payload.event] ?? null,
    };
  },
  signingUrl: () => null,
};

const sandboxSignature = (rawBody: string) => hmacHex(appSecret(), `sandbox-esign:${rawBody}`);

export function signSandboxEnvelopeEvent(event: EnvelopeEvent) {
  const rawBody = JSON.stringify(event);
  return { rawBody, signature: sandboxSignature(rawBody) };
}

const sandbox: ESignatureProvider = {
  key: "sandbox",
  async createEnvelope() {
    if (!sandboxAllowed()) throw new DomainError("Electronic signing is not available right now.");
    return `sbx_env_${randomUUID()}`;
  },
  async voidEnvelope() {},
  async downloadSigned(_envelopeId, original) {
    return stampSandboxSignature(await original());
  },
  async parseWebhook(rawBody, headers) {
    if (!sandboxAllowed() || !safeEqual(headers.get("x-sandbox-signature") ?? "", sandboxSignature(rawBody))) {
      throw new WebhookSignatureError("Invalid sandbox signature");
    }
    return JSON.parse(rawBody) as EnvelopeEvent;
  },
  signingUrl: (envelopeId) => `/sandbox/sign/${envelopeId}`,
};

export const getESignature = (): ESignatureProvider =>
  hasEnv("DOCUSIGN_INTEGRATION_KEY", "DOCUSIGN_USER_ID", "DOCUSIGN_ACCOUNT_ID", "DOCUSIGN_PRIVATE_KEY_BASE64", "DOCUSIGN_WEBHOOK_SECRET", "DOCUSIGN_OAUTH_HOST", "DOCUSIGN_BASE_URL")
    ? docusign
    : sandbox;
