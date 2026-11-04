import "server-only";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";

const NAVY = rgb(0.07, 0.15, 0.29);
const GREY = rgb(0.4, 0.44, 0.5);
const LINE = rgb(0.86, 0.88, 0.91);
const A4: [number, number] = [595.28, 841.89];
const MARGIN = 48;

// WinAnsi fonts cannot encode every character in names and addresses.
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
  addPage() {
    this.page = this.doc.addPage(this.size);
    this.y = this.size[1] - MARGIN;
  }
  ensure(height: number) {
    if (this.y - height < MARGIN) this.addPage();
  }
  text(value: string, { size = 10, bold = false, color = rgb(0.13, 0.16, 0.2), x = MARGIN } = {}) {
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
  w.text(input.organization, { size: 12, bold: true, color: NAVY });
  w.gap(16);
  w.text("Payment receipt", { size: 22, bold: true, color: NAVY });
  w.text(input.receiptNumber, { color: GREY });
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
  w.text("This receipt was generated automatically.", { size: 9, color: GREY });
  return w.doc.save();
}

export async function renderAgreement(input: {
  organization: string;
  reference: string;
  student: string;
  studentEmail: string;
  property: string;
  address: string;
  room: string;
  bed: string;
  startDate: string;
  endDate: string;
  monthlyRent: string;
  deposit: string;
  terms: string;
}) {
  const w = await Writer.create();
  w.text(input.organization, { size: 12, bold: true, color: NAVY });
  w.gap(16);
  w.text("Rental agreement", { size: 22, bold: true, color: NAVY });
  w.text(input.reference, { color: GREY });
  w.gap(10);
  w.rule();
  w.rows([
    ["Student", input.student],
    ["Email", input.studentEmail],
    ["Property", input.property],
    ["Address", input.address],
    ["Room and bed", `${input.room}, ${input.bed}`],
    ["Term", `${input.startDate} to ${input.endDate}`],
    ["Monthly rent", input.monthlyRent],
    ["Deposit", input.deposit],
  ]);
  w.rule();
  w.gap(6);
  w.text("Terms", { size: 12, bold: true, color: NAVY });
  w.paragraph(input.terms);
  w.gap(30);
  w.text("Signature of student:", { bold: true });
  w.gap(4);
  // DocuSign anchors the signature tab to this tag. White so it stays invisible.
  w.text("/sig1/", { color: rgb(1, 1, 1) });
  w.gap(20);
  return w.doc.save();
}

export async function stampSandboxSignature(pdf: Uint8Array | undefined) {
  const doc = pdf ? await PDFDocument.load(pdf) : await PDFDocument.create();
  const page = doc.getPages().at(-1) ?? doc.addPage(A4);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  page.drawText("SANDBOX SIGNATURE - NOT LEGALLY BINDING", { x: MARGIN, y: MARGIN + 8, size: 11, font, color: rgb(0.7, 0.1, 0.1) });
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
      w.page.drawText(clip(cell), { x: MARGIN + i * width, y, size: 8, font: bold ? w.bold : w.font, color: bold ? NAVY : rgb(0.13, 0.16, 0.2) }),
    );
    w.y -= 15;
  };
  row(input.columns, true);
  w.rule();
  for (const cells of input.rows) row(cells, false);
  if (input.rows.length === 0) w.text("No data for the selected filters.", { size: 9, color: GREY });
  return w.doc.save();
}
