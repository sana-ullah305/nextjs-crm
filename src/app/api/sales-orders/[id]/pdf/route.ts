import { NextResponse } from "next/server";
import { apiHandler, ApiNotFoundError, clientIp } from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { generateInvoicePdf, type PdfLineItem } from "@/server/pdf-invoice";

type Ctx = { params: Promise<{ id: string }> };

type SalesOrderPdfData = {
  id: string;
  orderNumber: string;
  status: string;
  invoiceStatus: string;
  orderDate: Date;
  subtotal: number;
  tax: number;
  total: number;
  shippingAddress: string;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
  organization: { name: string; address: string; phone: string; website: string };
  contact: { firstName: string; lastName: string; email: string; phone: string } | null;
  company: { name: string } | null;
  deal: { name: string } | null;
  quotation: { quotationNumber: string } | null;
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
    throw new ApiNotFoundError("Sales order not found");
  }

  const user = await requireApiUserWith("salesOrders:read");
  const salesOrder = (await db.salesOrder.findFirst({
    where: { id, organizationId: user.organizationId },
    include: {
      lineItems: true,
      contact: true,
      company: true,
      deal: true,
      quotation: true,
      organization: true,
    },
  })) as unknown as SalesOrderPdfData | null;
  if (!salesOrder) throw new ApiNotFoundError("Sales order not found");

  const pdfBuffer = await generateSalesOrderPdf(salesOrder);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "SALES_ORDER_PDF_DOWNLOAD",
    entityType: "salesOrder",
    entityId: id,
    ipAddress: clientIp(req),
  });

  return new NextResponse(pdfBuffer as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${salesOrder.orderNumber}.pdf"`,
      "Content-Length": String(pdfBuffer.length),
    },
  });
});

async function generateSalesOrderPdf(salesOrder: SalesOrderPdfData): Promise<Buffer> {
  const org = salesOrder.organization;
  const contact = salesOrder.contact;
  const lineItems: PdfLineItem[] = salesOrder.lineItems.map((li) => ({
    name: li.name,
    description: li.description,
    quantity: li.quantity,
    unitPrice: li.unitPrice,
    total: li.total,
  }));

  return generateInvoicePdf({
    title: "SALES ORDER",
    numberLabel: "Order #:",
    numberValue: salesOrder.orderNumber,
    dateLabel: "Order Date:",
    dateValue: formatDate(salesOrder.orderDate),
    statusLabel: "Status:",
    statusValue: `${salesOrder.status} · Invoice: ${salesOrder.invoiceStatus}`,
    reference: salesOrder.quotation
      ? { label: "Quotation:", value: salesOrder.quotation.quotationNumber }
      : salesOrder.deal
        ? { label: "Deal:", value: salesOrder.deal.name }
        : undefined,
    organization: {
      name: org.name,
      address: org.address || undefined,
      phone: org.phone || undefined,
      website: org.website || undefined,
    },
    partyTitle: "Ship To:",
    party: {
      contactName: contact ? `${contact.firstName} ${contact.lastName}`.trim() : undefined,
      email: contact?.email || undefined,
      phone: contact?.phone || undefined,
      companyName: salesOrder.company?.name || undefined,
      address: salesOrder.shippingAddress || undefined,
    },
    lineItems,
    subtotal: salesOrder.subtotal || 0,
    tax: salesOrder.tax || 0,
    total: salesOrder.total || 0,
    notesTitle: "Notes:",
    notes: salesOrder.notes || undefined,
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
