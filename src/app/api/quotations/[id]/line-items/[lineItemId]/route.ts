import { NextRequest, NextResponse } from 'next/server';
import { apiHandler, ok, parseBody, ApiNotFoundError, clientIp } from '@/server/api';
import { requireApiUserWith } from '@/server/rbac';
import { quotationLineItemCreateSchema } from '@/lib/schemas';
import { db } from '@/server/db';
import { writeAudit } from '@/server/audit';

type Ctx = { params: Promise<{ id: string; lineItemId: string }> };

async function resolveIds(ctx: Ctx): Promise<{ quotationId: string | null; lineItemId: string | null }> {
  const parts = (await ctx.params) as unknown as { id?: string; lineItemId?: string };
  return { quotationId: parts.id ?? null, lineItemId: parts.lineItemId ?? null };
}

async function updateLineItem(req: NextRequest, quotationId: string, lineItemId: string) {
  const user = await requireApiUserWith('quotations:manage');

  const lineItem = await db.quotationLineItem.findFirst({
    where: { id: lineItemId, quotationId },
  });
  if (!lineItem) throw new ApiNotFoundError('Line item not found');

  const body = await parseBody(req, quotationLineItemCreateSchema.partial());

  // If productId provided, validate it belongs to the org
  if (body.productId) {
    const product = await db.product.findFirst({
      where: { id: body.productId, organizationId: user.organizationId },
      select: { id: true },
    });
    if (!product) {
      return NextResponse.json(
        { error: { code: 'INVALID_PRODUCT', message: 'Product not found' } },
        { status: 400 }
      );
    }
  }

  // Validate total if provided
  if (body.total !== undefined && body.quantity !== undefined && body.unitPrice !== undefined) {
    const expectedTotal = body.quantity * body.unitPrice;
    if (Math.abs(body.total - expectedTotal) > 0.01) {
      return NextResponse.json(
        { error: { code: 'INVALID_TOTAL', message: 'Total must equal quantity × unitPrice' } },
        { status: 400 }
      );
    }
  }

  const updated = await db.quotationLineItem.update({
    where: { id: lineItemId },
    data: {
      ...(body.productId !== undefined ? { productId: body.productId || null } : {}),
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.quantity !== undefined ? { quantity: body.quantity } : {}),
      ...(body.unitPrice !== undefined ? { unitPrice: body.unitPrice } : {}),
      ...(body.total !== undefined ? { total: body.total } : {}),
    },
    include: { product: { select: { id: true, name: true, sku: true, unitPrice: true, currency: true } } },
  });

  // Update quotation totals from line items
  await updateQuotationTotalsFromLineItems(quotationId);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: 'QUOTATION_LINE_ITEM_UPDATE',
    entityType: 'quotation_line_item',
    entityId: lineItem.id,
    ipAddress: clientIp(req),
  });

  return ok(updated);
}

async function deleteLineItem(req: NextRequest, quotationId: string, lineItemId: string) {
  const user = await requireApiUserWith('quotations:manage');

  const lineItem = await db.quotationLineItem.findFirst({
    where: { id: lineItemId, quotationId },
  });
  if (!lineItem) throw new ApiNotFoundError('Line item not found');

  await db.quotationLineItem.delete({ where: { id: lineItemId } });

  // Update quotation totals from line items
  await updateQuotationTotalsFromLineItems(quotationId);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: 'QUOTATION_LINE_ITEM_DELETE',
    entityType: 'quotation_line_item',
    entityId: lineItem.id,
    ipAddress: clientIp(req),
  });

  return ok({ deleted: true });
}

async function updateQuotationTotalsFromLineItems(quotationId: string) {
  const lineItems = await db.quotationLineItem.findMany({ where: { quotationId } });
  const subtotal = lineItems.reduce((sum, item) => sum + item.total, 0);
  const quotation = await db.quotation.findUnique({ where: { id: quotationId } });
  const taxRate = Number((quotation as Record<string, unknown>)?.taxRate ?? 10);
  const tax = subtotal * (taxRate / 100);
  const total = subtotal + tax;

  await db.quotation.update({
    where: { id: quotationId },
    data: { subtotal, tax, total },
  });
}

export const PATCH = apiHandler<Ctx>(async (req, ctx) => {
  const { quotationId, lineItemId } = await resolveIds(ctx);
  if (!quotationId || !lineItemId) {
    return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing quotation or line item id' } }, { status: 404 });
  }

  return updateLineItem(req, quotationId, lineItemId);
});

export const DELETE = apiHandler<Ctx>(async (req, ctx) => {
  const { quotationId, lineItemId } = await resolveIds(ctx);
  if (!quotationId || !lineItemId) {
    return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing quotation or line item id' } }, { status: 404 });
  }

  return deleteLineItem(req, quotationId, lineItemId);
});
