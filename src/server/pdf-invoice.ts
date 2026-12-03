import PDFDocument from "pdfkit";

/**
 * Shared invoice-style PDF renderer used by both the Quotation and Sales Order
 * PDF endpoints. Layout is fixed-geometry so that label/value columns never
 * drift (no `continued: true` chaining) and the line-item table always fits
 * inside the page's printable area.
 *
 * Page geometry (US Letter, 612 x 792 pt):
 *   - doc margin = 50  -> printable x range is [50, 562], width 512
 *   - Details block: labels at x=50, values at x=200 (fixed column)
 *   - Table columns span [50, 562] exactly (512 pt wide)
 */

const PAGE_MARGIN = 50;
const PAGE_WIDTH = 612;
const CONTENT_RIGHT = PAGE_WIDTH - PAGE_MARGIN; // 562
const CONTENT_WIDTH = CONTENT_RIGHT - PAGE_MARGIN; // 512

// Fixed details-block columns
const LABEL_X = 50;
const VALUE_X = 200;

// Line-item table columns. Each column is defined by its left x and width.
// The right edge of the last column is exactly CONTENT_RIGHT (562).
const COL = {
  num: { x: 50, w: 30 },
  name: { x: 80, w: 150 },
  desc: { x: 230, w: 140 },
  qty: { x: 370, w: 45 },
  unit: { x: 415, w: 75 },
  total: { x: 490, w: 72 },
} as const;

const TABLE_LEFT = COL.num.x; // 50
const TABLE_WIDTH = CONTENT_WIDTH; // 512 -> right edge 562

export type PdfLineItem = {
  name: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
};

export type PdfParty = {
  name: string;
  address?: string;
  phone?: string;
  website?: string;
  email?: string;
};

export type InvoicePdfInput = {
  title: string;
  numberLabel: string;
  numberValue: string;
  dateLabel: string;
  dateValue: string;
  extraDate?: { label: string; value: string };
  statusLabel: string;
  statusValue: string;
  reference?: { label: string; value: string };
  organization: PdfParty;
  partyTitle: string;
  party: {
    contactName?: string;
    email?: string;
    phone?: string;
    companyName?: string;
    address?: string;
  };
  lineItems: PdfLineItem[];
  subtotal: number;
  tax: number;
  total: number;
  currency?: string;
  notesTitle?: string;
  notes?: string;
};

function formatCurrency(amount: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

function drawDetailsRow(
  doc: PDFKit.PDFDocument,
  label: string,
  value: string,
  y: number
): void {
  // Label and value are drawn as independent text calls at fixed x coordinates.
  // No `continued: true` -- that pattern lets the value x drift based on the
  // rendered width of the label, which is what caused the misalignment.
  doc.font("Helvetica-Bold").fontSize(11).text(label, LABEL_X, y, {
    width: VALUE_X - LABEL_X - 6,
    align: "left",
  });
  doc.font("Helvetica").fontSize(11).text(value, VALUE_X, y, {
    width: CONTENT_RIGHT - VALUE_X,
    align: "left",
  });
}

function drawTableHeader(doc: PDFKit.PDFDocument, top: number): void {
  const headerHeight = 20;
  // Header band spans the full table width so it matches the columns exactly.
  doc.save();
  doc.rect(TABLE_LEFT, top, TABLE_WIDTH, headerHeight).fill("#e8e8e8");
  doc.restore();

  const y = top + 5;
  doc.font("Helvetica-Bold").fontSize(9).fillColor("black");
  doc.text("#", COL.num.x, y, { width: COL.num.w, align: "left" });
  doc.text("Name", COL.name.x, y, { width: COL.name.w, align: "left" });
  doc.text("Description", COL.desc.x, y, { width: COL.desc.w, align: "left" });
  doc.text("Qty", COL.qty.x, y, { width: COL.qty.w, align: "right" });
  doc.text("Unit Price", COL.unit.x, y, { width: COL.unit.w, align: "right" });
  doc.text("Total", COL.total.x, y, { width: COL.total.w, align: "right" });
}

export function generateInvoicePdf(input: InvoicePdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "LETTER", margin: PAGE_MARGIN });
    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const currency = input.currency ?? "USD";
    const money = (n: number) => formatCurrency(n, currency);

    // ---- Title ----
    doc
      .font("Helvetica-Bold")
      .fontSize(22)
      .text(input.title, PAGE_MARGIN, doc.y, {
        width: CONTENT_WIDTH,
        align: "center",
      });
    doc.moveDown(0.6);

    // ---- Organization block (right aligned) ----
    const org = input.organization;
    doc.font("Helvetica-Bold").fontSize(10).text(org.name, {
      width: CONTENT_WIDTH,
      align: "right",
    });
    doc.font("Helvetica").fontSize(9);
    if (org.address) doc.text(org.address, { width: CONTENT_WIDTH, align: "right" });
    if (org.phone) doc.text("Phone: " + org.phone, { width: CONTENT_WIDTH, align: "right" });
    if (org.website) doc.text(org.website, { width: CONTENT_WIDTH, align: "right" });
    if (org.email) doc.text(org.email, { width: CONTENT_WIDTH, align: "right" });
    doc.moveDown(1);

    // ---- Details block (fixed label x=50, value x=200) ----
    let y = doc.y;
    drawDetailsRow(doc, input.numberLabel, input.numberValue, y);
    y += 16;
    drawDetailsRow(doc, input.dateLabel, input.dateValue, y);
    y += 16;
    if (input.extraDate) {
      drawDetailsRow(doc, input.extraDate.label, input.extraDate.value, y);
      y += 16;
    }
    drawDetailsRow(doc, input.statusLabel, input.statusValue, y);
    y += 16;
    if (input.reference) {
      drawDetailsRow(doc, input.reference.label, input.reference.value, y);
      y += 16;
    }
    doc.y = y + 6;

    // ---- Party block (Bill To / Ship To) ----
    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .text(input.partyTitle, LABEL_X, doc.y, { width: CONTENT_WIDTH });
    doc.moveDown(0.25);
    doc.font("Helvetica").fontSize(10);
    const p = input.party;
    if (p.contactName) doc.text(p.contactName, LABEL_X, doc.y, { width: CONTENT_WIDTH });
    if (p.companyName) doc.text(p.companyName, LABEL_X, doc.y, { width: CONTENT_WIDTH });
    if (p.address) doc.text(p.address, LABEL_X, doc.y, { width: CONTENT_WIDTH });
    if (p.email) doc.text(p.email, LABEL_X, doc.y, { width: CONTENT_WIDTH });
    if (p.phone) doc.text(p.phone, LABEL_X, doc.y, { width: CONTENT_WIDTH });
    doc.moveDown(1);

    // ---- Line items table ----
    const tableY = doc.y;
    drawTableHeader(doc, tableY);
    let rowY = tableY + 20;

    const bottomLimit = 792 - PAGE_MARGIN - 20;
    doc.font("Helvetica").fontSize(9).fillColor("black");

    input.lineItems.forEach((item, idx) => {
      const descText = item.description || "—";
      const descHeight = doc.heightOfString(descText, { width: COL.desc.w });
      const rowHeight = Math.max(18, descHeight + 6);

      // Page break: redraw the table header on the new page.
      if (rowY + rowHeight > bottomLimit) {
        doc.addPage();
        rowY = PAGE_MARGIN;
        drawTableHeader(doc, rowY);
        rowY += 20;
        doc.font("Helvetica").fontSize(9).fillColor("black");
      }

      const textY = rowY + 3;
      doc.text(String(idx + 1), COL.num.x, textY, { width: COL.num.w, align: "left" });
      doc.text(item.name, COL.name.x, textY, { width: COL.name.w, align: "left" });
      doc.text(descText, COL.desc.x, textY, { width: COL.desc.w, align: "left" });
      doc.text(String(item.quantity), COL.qty.x, textY, { width: COL.qty.w, align: "right" });
      doc.text(money(item.unitPrice), COL.unit.x, textY, {
        width: COL.unit.w,
        align: "right",
      });
      doc.text(money(item.total), COL.total.x, textY, {
        width: COL.total.w,
        align: "right",
      });
      rowY += rowHeight;
    });

    // ---- Totals (right aligned, kept inside the table right edge) ----
    rowY += 8;
    if (rowY + 70 > bottomLimit) {
      doc.addPage();
      rowY = PAGE_MARGIN;
    }
    const labelW = 90;
    const amountX = COL.total.x;
    const amountW = COL.total.w;
    const totalLabelX = amountX - labelW - 6;
    doc.font("Helvetica-Bold").fontSize(10).fillColor("black");
    doc.text("Subtotal:", totalLabelX, rowY, { width: labelW, align: "right" });
    doc.text(money(input.subtotal), amountX, rowY, { width: amountW, align: "right" });
    rowY += 16;
    doc.text("Tax:", totalLabelX, rowY, { width: labelW, align: "right" });
    doc.text(money(input.tax), amountX, rowY, { width: amountW, align: "right" });
    rowY += 16;
    doc.text("Total:", totalLabelX, rowY, { width: labelW, align: "right" });
    doc.text(money(input.total), amountX, rowY, { width: amountW, align: "right" });
    rowY += 24;

    // ---- Notes / Terms ----
    if (input.notes) {
      if (rowY + 40 > bottomLimit) {
        doc.addPage();
        rowY = PAGE_MARGIN;
      }
      doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .text(input.notesTitle ?? "Notes / Terms:", PAGE_MARGIN, rowY, {
          width: CONTENT_WIDTH,
        });
      doc.moveDown(0.4);
      doc
        .font("Helvetica")
        .fontSize(9)
        .text(input.notes, PAGE_MARGIN, doc.y, { width: CONTENT_WIDTH });
    }

    doc.end();
  });
}
