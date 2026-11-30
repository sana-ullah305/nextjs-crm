import { NextResponse } from "next/server";
import { apiHandler, ApiNotFoundError, clientIp } from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { generateInvoicePdf, type PdfLineItem } from "@/server/pdf-invoice";

type Ctx = { params: Promise<{ id: string }> };

type QuotationPdfData = {
  id: string;
  quotationNumber: string;
  status: string;
  validUntil: Date | null;
  subtotal: number;
  tax: number;
  total: number;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
  organization: { name: string; address: string; phone: string; website: string };
  contact: { firstName: string; lastName: string; email: string; phone: string } | null;
  company: { name: string } | null;
  deal: { name: string } | null;
  lineItems: Array<{
    name: string;
    description: string;
    quantity: number;
    unitPrice: number;
    total: number;
  }>;
};

async function resolveId(ctx: Ctx): Promise<string | null> {
  const parts = (await ctx.params) as unknown as { id?: string };
  return parts.id ?? null;
}

export const GET = apiHandler<Ctx>(async (req, ctx) => {
  const id = await resolveId(ctx);
  if (!id) {
    throw new ApiNotFoundError("Quotation not found");
  }

  const user = await requireApiUserWith("quotations:read");
  const quotation = (await db.quotation.findFirst({
    where: { id, organizationId: user.organizationId },
    include: {
      lineItems: { include: { product: true } },
      contact: true,
      company: true,
      deal: true,
      organization: true,
    },
  })) as unknown as QuotationPdfData | null;
  if (!quotation) throw new ApiNotFoundError("Quotation not found");

  const pdfBuffer = await generateQuotationPdf(quotation);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "QUOTATION_PDF_DOWNLOAD",
    entityType: "quotation",
    entityId: id,
    ipAddress: clientIp(req),
  });

  return new NextResponse(pdfBuffer as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${quotation.quotationNumber}.pdf"`,
      "Content-Length": String(pdfBuffer.length),
    },
  });
});

async function generateQuotationPdf(quotation: QuotationPdfData): Promise<Buffer> {
  const org = quotation.organization;
  const contact = quotation.contact;
  const lineItems: PdfLineItem[] = quotation.lineItems.map((li) => ({
    name: li.name,
    description: li.description,
    quantity: li.quantity,
    unitPrice: li.unitPrice,
    total: li.total,
  }));

  return generateInvoicePdf({
    title: "QUOTATION",
    numberLabel: "Quotation #:",
    numberValue: quotation.quotationNumber,
    dateLabel: "Date:",
    dateValue: formatDate(quotation.createdAt),
    extraDate: quotation.validUntil
      ? { label: "Valid Until:", value: formatDate(quotation.validUntil) }
      : undefined,
    statusLabel: "Status:",
    statusValue: quotation.status,
    reference: quotation.deal ? { label: "Deal:", value: quotation.deal.name } : undefined,
    organization: {
      name: org.name,
      address: org.address || undefined,
      phone: org.phone || undefined,
      website: org.website || undefined,
    },
    partyTitle: "Bill To:",
    party: {
      contactName: contact ? `${contact.firstName} ${contact.lastName}`.trim() : undefined,
      email: contact?.email || undefined,
      phone: contact?.phone || undefined,
      companyName: quotation.company?.name || undefined,
    },
    lineItems,
    subtotal: quotation.subtotal || 0,
    tax: quotation.tax || 0,
    total: quotation.total || 0,
    notesTitle: "Notes / Terms:",
    notes: quotation.notes || undefined,
  });
}

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(d);
}
