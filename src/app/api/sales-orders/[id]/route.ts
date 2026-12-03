import { NextResponse } from "next/server";
import { apiHandler, ok, parseBody, ApiNotFoundError, clientIp } from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { salesOrderUpdateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";

type Ctx = { params: Promise<{ id: string }> };

async function resolveId(ctx: Ctx): Promise<string | null> {
  const parts = (await ctx.params) as unknown as { id: string };
  const segs = parts.id;
  return segs ?? null;
}

function parseDate(v: string | undefined | null): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["COMPLETED", "CANCELLED"],
};

export const GET = apiHandler<Ctx>(async (req, ctx) => {
  const id = await resolveId(ctx);
  if (!id || id === "list") {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Missing id" } }, { status: 404 });
  }
  return getSalesOrder(id);
});

async function getSalesOrder(id: string) {
  const user = await requireApiUserWith("salesOrders:read");
  const salesOrder = await db.salesOrder.findFirst({
    where: { id, organizationId: user.organizationId },
    include: {
      lineItems: true,
      contact: true,
      company: true,
      deal: true,
      quotation: true,
    },
  });
  if (!salesOrder) throw new ApiNotFoundError("Sales order not found");
  return ok(salesOrder);
}

export const PATCH = apiHandler<Ctx>(async (req, ctx) => {
  const id = await resolveId(ctx);
  if (!id || id === "list") {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Missing id" } }, { status: 404 });
  }
  const user = await requireApiUserWith("salesOrders:manage");
  const salesOrder = await db.salesOrder.findFirst({
    where: { id, organizationId: user.organizationId },
    include: { lineItems: true },
  });
  if (!salesOrder) throw new ApiNotFoundError("Sales order not found");

  const body = await parseBody(req, salesOrderUpdateSchema);

  if (body.status && body.status !== salesOrder.status) {
    const allowed = ALLOWED_TRANSITIONS[salesOrder.status as keyof typeof ALLOWED_TRANSITIONS] || [];
    if (!allowed.includes(body.status)) {
      return NextResponse.json(
        { error: { code: "INVALID_TRANSITION", message: "Cannot transition from " + salesOrder.status + " to " + body.status } },
        { status: 400 }
      );
    }
  }

  // If lineItems are provided, replace them and recalculate totals
  let lineItemsUpdate: Record<string, unknown> = {};
  if (body.lineItems !== undefined) {
    lineItemsUpdate = {
      lineItems: {
        deleteMany: {},
        create: body.lineItems.map((item) => ({
          productId: item.productId || null,
          name: item.name,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
        })),
      },
    };
    // Recalculate totals from new line items
    const subtotal = body.lineItems.reduce((sum, item) => sum + item.total, 0);
    const taxRate = body.taxRate ?? (salesOrder as Record<string, unknown>).taxRate ?? 10;
    const tax = subtotal * (taxRate / 100);
    const total = subtotal + tax;
    lineItemsUpdate.subtotal = subtotal;
    lineItemsUpdate.tax = tax;
    lineItemsUpdate.total = total;
  }

  const updateData: Record<string, unknown> = {
    ...(body.orderNumber !== undefined ? { orderNumber: body.orderNumber } : {}),
    ...(body.quotationId !== undefined ? { quotationId: body.quotationId || null } : {}),
    ...(body.dealId !== undefined ? { dealId: body.dealId || null } : {}),
    ...(body.contactId !== undefined ? { contactId: body.contactId || null } : {}),
    ...(body.companyId !== undefined ? { companyId: body.companyId || null } : {}),
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.invoiceStatus !== undefined ? { invoiceStatus: body.invoiceStatus } : {}),
    ...(body.orderDate !== undefined ? { orderDate: parseDate(body.orderDate ?? undefined) } : {}),
    ...(body.subtotal !== undefined && body.lineItems === undefined ? { subtotal: body.subtotal } : {}),
    ...(body.tax !== undefined && body.lineItems === undefined ? { tax: body.tax } : {}),
    ...(body.total !== undefined && body.lineItems === undefined ? { total: body.total } : {}),
    ...(body.shippingAddress !== undefined ? { shippingAddress: body.shippingAddress } : {}),
    ...(body.notes !== undefined ? { notes: body.notes } : {}),
    ...lineItemsUpdate,
  };

  const updated = await db.salesOrder.update({
    where: { id },
    data: updateData,
    include: { lineItems: true },
  });

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "SALES_ORDER_UPDATE",
    entityType: "salesOrder",
    entityId: id,
    ipAddress: clientIp(req),
    metadata: { statusChange: body.status && body.status !== salesOrder.status },
  });
  return ok(updated);
});

export const DELETE = apiHandler<Ctx>(async (req, ctx) => {
  const id = await resolveId(ctx);
  if (!id || id === "list") {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Missing id" } }, { status: 404 });
  }
  const user = await requireApiUserWith("salesOrders:manage");
  const salesOrder = await db.salesOrder.findFirst({
    where: { id, organizationId: user.organizationId },
  });
  if (!salesOrder) throw new ApiNotFoundError("Sales order not found");

  await db.salesOrder.delete({ where: { id } });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "SALES_ORDER_DELETE",
    entityType: "salesOrder",
    entityId: id,
    ipAddress: clientIp(req),
  });
  return ok({ deleted: true });
});
