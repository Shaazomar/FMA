import "server-only";
import { db } from "@/lib/database/client";

const SEQUENCES = {
  invoice: ["invoice_number_seq", "INV"],
  receipt: ["receipt_number_seq", "RCT"],
  agreement: ["agreement_number_seq", "AGR"],
  contract: ["contract_number_seq", "CTR"],
} as const;

export async function nextNumber(kind: keyof typeof SEQUENCES) {
  const [sequence, prefix] = SEQUENCES[kind];
  const rows = await db.$queryRawUnsafe<{ n: bigint }[]>(`SELECT nextval('"${sequence}"') AS n`);
  return `${prefix}-${new Date().getUTCFullYear()}-${String(rows[0].n).padStart(6, "0")}`;
}
