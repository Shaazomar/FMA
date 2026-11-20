import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

const NAVY = rgb(0.063, 0.063, 0.184); // #10102F
const CORAL = rgb(1.0, 0.271, 0.294); // #FF454B
const GREY = rgb(0.4, 0.42, 0.5);
const LINE = rgb(0.92, 0.85, 0.86);
const A4: [number, number] = [595.28, 841.89];
const MARGIN = 48;

const safe = (value: string) => value.replace(/[^\x20-\x7E\xA0-\xFF\n]/g, "?");

class Writer {
  page!: PDFPage;
  y = 0;
  private constructor(
    readonly doc: PDFDocument,
    readonly font: PDFFont,
    readonly bold: PDFFont,
    readonly size: [number, number],
  ) {
    this.addPage();
  }
  static async create(size = A4) {
    const doc = await PDFDocument.create();
    return new Writer(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), size);
  }
  static async fromTemplate(templatePdf?: Uint8Array) {
    const doc = templatePdf ? await PDFDocument.load(templatePdf) : await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const w = Object.create(Writer.prototype) as Writer;
    Object.assign(w, { doc, font, bold, size: A4 });
    w.addPage();
    return w;
  }
  addPage() {
    this.page = this.doc.addPage(this.size);
    this.y = this.size[1] - MARGIN;
  }
  ensure(height: number) {
    if (this.y - height < MARGIN) this.addPage();
  }
  brandBar() {
    this.page.drawRectangle({ x: MARGIN, y: this.size[1] - 28, width: 42, height: 4, color: CORAL });
  }
  text(value: string, { size = 10, bold = false, color = rgb(0.1, 0.1, 0.18), x = MARGIN } = {}) {
    this.ensure(size + 6);
    this.page.drawText(safe(value), { x, y: this.y - size, size, font: bold ? this.bold : this.font, color });
    this.y -= size + 6;
  }
  paragraph(value: string, size = 10) {
    const width = this.size[0] - MARGIN * 2;
    for (const raw of safe(value).split("\n")) {
      let line = "";
      for (const word of raw.split(" ")) {
        const next = line ? `${line} ${word}` : word;
        if (this.font.widthOfTextAtSize(next, size) > width) {
          this.text(line, { size });
          line = word;
        } else line = next;
      }
      this.text(line, { size });
    }
  }
  gap(height = 10) {
    this.y -= height;
  }
  rule() {
    this.ensure(8);
    this.page.drawLine({ start: { x: MARGIN, y: this.y }, end: { x: this.size[0] - MARGIN, y: this.y }, thickness: 0.75, color: LINE });
    this.y -= 8;
  }
  rows(rows: [string, string][]) {
    for (const [label, value] of rows) {
      this.ensure(18);
      const y = this.y - 10;
      this.page.drawText(safe(label), { x: MARGIN, y, size: 10, font: this.font, color: GREY });
      this.page.drawText(safe(value), { x: MARGIN + 170, y, size: 10, font: this.bold, color: NAVY });
      this.y -= 18;
    }
  }
}

export async function renderReceipt(input: {
  organization: string;
  receiptNumber: string;
  invoiceNumber: string;
  student: string;
  property: string;
  description: string;
  amount: string;
  method: string;
  paidAt: string;
  outstanding: string;
}) {
  const w = await Writer.create();
  w.brandBar();
  w.text(input.organization, { size: 12, bold: true, color: NAVY });
  w.gap(14);
  w.text("Payment receipt", { size: 22, bold: true, color: NAVY });
  w.text(input.receiptNumber, { color: CORAL, bold: true });
  w.gap(10);
  w.rule();
  w.rows([
    ["Received from", input.student],
    ["Property", input.property],
    ["For", input.description],
    ["Invoice", input.invoiceNumber],
    ["Date received", input.paidAt],
    ["Payment method", input.method],
    ["Amount received", input.amount],
    ["Balance outstanding on invoice", input.outstanding],
  ]);
  w.rule();
  w.gap(6);
  w.text("Find Me Accommodation – The Right Provider", { size: 9, color: GREY });
  return w.doc.save();
}

export async function renderInspectionDocument(input: {
  organization: string;
  heading: string;
  reference: string;
  rows: [string, string][];
  inventory: { item: string; condition: string; quantity: number; notes?: string }[];
  notes?: string;
}) {
  const w = await Writer.create();
  w.brandBar();
  w.text(input.organization, { size: 12, bold: true, color: NAVY });
  w.gap(10);
  w.text(input.heading, { size: 20, bold: true, color: NAVY });
  w.text(`Reference: ${input.reference}`, { color: CORAL, bold: true });
  w.gap(8);
  w.rule();
  w.rows(input.rows);
  w.rule();
  w.gap(6);
  if (input.inventory.length > 0) {
    w.text("Room Inventory & Condition", { size: 12, bold: true, color: NAVY });
    w.rows(input.inventory.map((i) => [i.item, `${i.condition} (Qty: ${i.quantity})${i.notes ? ` — ${i.notes}` : ""}`]));
    w.gap(6);
  }
  if (input.notes?.trim()) {
    w.text("Inspection & Settlement Notes", { size: 12, bold: true, color: NAVY });
    w.paragraph(input.notes);
    w.gap(8);
  }
  w.text("Find Me Accommodation – The Right Provider", { size: 9, color: GREY });
  return w.doc.save();
}

export async function renderAgreement(input: {
  organization: string;
  title: string;
  reference: string;
  parties: [string, string][];
  terms: string;
  templatePdf?: Uint8Array;
  valuesMap?: Record<string, string>;
}) {
  let basePdf = input.templatePdf;
  // If an uploaded PDF template has AcroForm fields, populate matching field names automatically.
  if (basePdf && input.valuesMap) {
    try {
      const loaded = await PDFDocument.load(basePdf);
      const form = loaded.getForm();
      for (const field of form.getFields()) {
        const key = field.getName();
        const val = input.valuesMap[key] ?? input.valuesMap[key.toLowerCase()];
        if (val !== undefined && "setText" in field && typeof field.setText === "function") {
          field.setText(safe(val));
        }
      }
      basePdf = await loaded.save();
    } catch {
      // Template has no AcroForm fields or is flat PDF; append populated summary page below.
    }
  }

  const w = await Writer.fromTemplate(basePdf);
  w.brandBar();
  w.text(input.organization, { size: 12, bold: true, color: NAVY });
  w.gap(12);
  w.text(input.title, { size: 20, bold: true, color: NAVY });
  w.text(`Reference: ${input.reference}`, { color: CORAL, bold: true });
  w.gap(8);
  w.rule();
  w.rows(input.parties);
  w.rule();
  w.gap(6);
  if (input.terms.trim()) {
    w.text("Terms & Schedule", { size: 12, bold: true, color: NAVY });
    w.paragraph(input.terms);
    w.gap(20);
  }
  w.text("Electronic Signature Pending Verification", { size: 9, color: GREY });
  w.text("/sig1/", { color: rgb(1, 1, 1) });
  return w.doc.save();
}

export async function appendSignatureCertificate(
  pdf: Uint8Array,
  cert: {
    organization: string;
    reference: string;
    signerType: string;
    signerName: string;
    signerEmail: string;
    signatureText: string;
    verificationMethod: string;
    verifiedAt: string;
    signedAt: string;
    ipAddress: string;
    documentSha256: string;
    signatureId: string;
  },
) {
  const doc = await PDFDocument.load(pdf);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage(A4);

  let y = A4[1] - MARGIN;
  page.drawRectangle({ x: MARGIN, y: A4[1] - 28, width: 42, height: 4, color: CORAL });
  page.drawText(safe(cert.organization), { x: MARGIN, y: y - 12, size: 12, font: bold, color: NAVY });
  y -= 34;
  page.drawText("Electronic Signature & Verification Certificate", { x: MARGIN, y: y - 18, size: 18, font: bold, color: NAVY });
  y -= 32;
  page.drawText(safe(`Agreement Reference: ${cert.reference}`), { x: MARGIN, y: y - 10, size: 10, font: bold, color: CORAL });
  y -= 22;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: A4[0] - MARGIN, y }, thickness: 0.75, color: LINE });
  y -= 18;

  const rows: [string, string][] = [
    ["Signer Role", cert.signerType],
    ["Signer Name", cert.signerName],
    ["Signer Email", cert.signerEmail],
    ["Electronic Signature", cert.signatureText],
    ["Verification Method", cert.verificationMethod],
    ["Identity Verified At", cert.verifiedAt],
    ["Signed At (UTC)", cert.signedAt],
    ["Client IP Address", cert.ipAddress],
    ["Signature Audit ID", cert.signatureId],
    ["Source Document SHA-256", cert.documentSha256],
  ];

  for (const [label, value] of rows) {
    page.drawText(safe(label), { x: MARGIN, y: y - 10, size: 9, font, color: GREY });
    page.drawText(safe(value), { x: MARGIN + 160, y: y - 10, size: 9, font: bold, color: NAVY });
    y -= 20;
  }

  y -= 10;
  page.drawRectangle({ x: MARGIN, y: y - 62, width: A4[0] - MARGIN * 2, height: 62, borderColor: CORAL, borderWidth: 1, color: rgb(1, 0.976, 0.976) });
  page.drawText("COMPANY SEAL & AUDIT ATTESTATION", { x: MARGIN + 14, y: y - 18, size: 9, font: bold, color: CORAL });
  page.drawText(safe(`${cert.organization} · Verified electronic signature captured with one-time identity verification.`), {
    x: MARGIN + 14,
    y: y - 34,
    size: 8.5,
    font,
    color: NAVY,
  });
  page.drawText("Integrity guaranteed via SHA-256 document digest and immutable audit log.", {
    x: MARGIN + 14,
    y: y - 48,
    size: 8,
    font,
    color: GREY,
  });

  return doc.save();
}

export async function stampSandboxSignature(pdf: Uint8Array | undefined) {
  const doc = pdf ? await PDFDocument.load(pdf) : await PDFDocument.create();
  const page = doc.getPages().at(-1) ?? doc.addPage(A4);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  page.drawText("SANDBOX SIGNATURE - NOT LEGALLY BINDING", { x: MARGIN, y: MARGIN + 8, size: 11, font, color: CORAL });
  page.drawText(new Date().toISOString(), { x: MARGIN, y: MARGIN - 6, size: 8, font, color: GREY });
  return doc.save();
}

export async function renderReport(input: {
  title: string;
  subtitle: string;
  summary: { label: string; value: string }[];
  columns: string[];
  rows: string[][];
}) {
  const landscape: [number, number] = [A4[1], A4[0]];
  const w = await Writer.create(landscape);
  w.brandBar();
  w.text(input.title, { size: 18, bold: true, color: NAVY });
  w.text(input.subtitle, { size: 9, color: GREY });
  w.gap(6);
  if (input.summary.length > 0) {
    w.text(input.summary.map((s) => `${s.label}: ${s.value}`).join("    "), { size: 10, bold: true });
    w.gap(6);
  }
  const width = (landscape[0] - MARGIN * 2) / Math.max(input.columns.length, 1);
  const clip = (value: string) => {
    let out = safe(value);
    while (out.length > 1 && w.font.widthOfTextAtSize(out, 8) > width - 6) out = out.slice(0, -1);
    return out;
  };
  const row = (cells: string[], bold: boolean) => {
    w.ensure(16);
    const y = w.y - 9;
    cells.forEach((cell, i) =>
      w.page.drawText(clip(cell), { x: MARGIN + i * width, y, size: 8, font: bold ? w.bold : w.font, color: bold ? NAVY : rgb(0.1, 0.1, 0.18) }),
    );
    w.y -= 15;
  };
  row(input.columns, true);
  w.rule();
  for (const cells of input.rows) row(cells, false);
  if (input.rows.length === 0) w.text("No data for the selected filters.", { size: 9, color: GREY });
  return w.doc.save();
}
