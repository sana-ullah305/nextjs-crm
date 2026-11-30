import { NextRequest, NextResponse } from 'next/server';
import { apiHandler, ok, parseBody, ApiNotFoundError, clientIp } from '@/server/api';
import { requireApiUserWith } from '@/server/rbac';
import { quotationLineItemCreateSchema, quotationLineItemsReplaceSchema } from '@/lib/schemas';
import { db } from '@/server/db';
import { writeAudit } from '@/server/audit';

type Ctx = { params: Promise<{ id: string }> };

async function resolveIds(ctx: Ctx): Promise<{ quotationId: string | null }> {
  const parts = (await ctx.params) as unknown as { id?: string };
  const quotationId = parts.id ?? null;
  return { quotationId };
}

async function listLineItems(quotationId: string) {
  const user = await requireApiUserWith('quotations:read');
  const lineItems = await db.quotationLineItem.findMany({
    where: { quotationId },
    orderBy: { createdAt: 'asc' },
    include: {
      product: { select: { id: true, name: true, sku: true, unitPrice: true, currency: true } },
    },
  });
  return ok({ lineItems });
}

async function getLineItem(quotationId: string, lineItemId: string) {
  const user = await requireApiUserWith('quotations:read');
  const lineItem = await db.quotationLineItem.findFirst({
    where: { id: lineItemId, quotationId },
    include: {
      product: { select: { id: true, name: true, sku: true, unitPrice: true, currency: true } },
    },
  });
  if (!lineItem) throw new ApiNotFoundError('Line item not found');
  return ok(lineItem);
}

export const GET = apiHandler<Ctx>(async (req, ctx) => {
  const { quotationId } = await resolveIds(ctx);
  if (!quotationId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing quotation id' } }, { status: 404 });

  const user = await requireApiUserWith('quotations:read');

  // Verify quotation exists and belongs to org
  const quotation = await db.quotation.findFirst({
    where: { id: quotationId, organizationId: user.organizationId },
    select: { id: true },
  });
  if (!quotation) throw new ApiNotFoundError('Quotation not found');

  const url = new URL(req.url);
  const lineItemId = url.searchParams.get('lineItemId');
  if (!lineItemId) return listLineItems(quotationId);
  return getLineItem(quotationId, lineItemId);
});

async function createLineItem(req: NextRequest, quotationId: string) {
  const user = await requireApiUserWith('quotations:manage');

  const quotation = await db.quotation.findFirst({
    where: { id: quotationId, organizationId: user.organizationId },
    select: { id: true },
  });
  if (!quotation) throw new ApiNotFoundError('Quotation not found');

  const body = await parseBody(req, quotationLineItemCreateSchema);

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

  // Validate total = quantity * unitPrice (allow small floating point variance)
  const expectedTotal = body.quantity * body.unitPrice;
  if (Math.abs(body.total - expectedTotal) > 0.01) {
    return NextResponse.json(
      { error: { code: 'INVALID_TOTAL', message: 'Total must equal quantity × unitPrice' } },
      { status: 400 }
    );
  }

  const lineItem = await db.quotationLineItem.create({
    data: {
      quotationId,
      productId: body.productId || null,
      name: body.name,
      description: body.description,
      quantity: body.quantity,
      unitPrice: body.unitPrice,
      total: body.total,
    },
    include: { product: { select: { id: true, name: true, sku: true, unitPrice: true, currency: true } } },
  });

  // Update quotation totals from line items
  await updateQuotationTotalsFromLineItems(quotationId);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: 'QUOTATION_LINE_ITEM_CREATE',
    entityType: 'quotation_line_item',
    entityId: lineItem.id,
    ipAddress: clientIp(req),
  });

  return ok(lineItem, { status: 201 });
}

async function replaceLineItems(req: NextRequest, quotationId: string) {
  const user = await requireApiUserWith('quotations:manage');

  const quotation = await db.quotation.findFirst({
    where: { id: quotationId, organizationId: user.organizationId },
    select: { id: true },
  });
  if (!quotation) throw new ApiNotFoundError('Quotation not found');

  const body = await parseBody(req, quotationLineItemsReplaceSchema);

  // Validate all products belong to the same organization
  const productIds = body.items.filter((i) => i.productId).map((i) => i.productId!);
  if (productIds.length > 0) {
    const products = await db.product.findMany({
      where: { id: { in: productIds }, organizationId: user.organizationId },
      select: { id: true },
    });
    if (products.length !== productIds.length) {
      return NextResponse.json(
        { error: { code: 'INVALID_PRODUCT', message: 'One or more products not found' } },
        { status: 400 }
      );
    }
  }

  // Validate totals for all items
  for (const item of body.items) {
    const expectedTotal = item.quantity * item.unitPrice;
    if (Math.abs(item.total - expectedTotal) > 0.01) {
      return NextResponse.json(
        { error: { code: 'INVALID_TOTAL', message: 'Total must equal quantity × unitPrice for all items' } },
        { status: 400 }
      );
    }
  }

  // Replace all items in a transaction
  await db.$transaction(async (tx) => {
    await tx.quotationLineItem.deleteMany({ where: { quotationId } });
    if (body.items.length > 0) {
      await tx.quotationLineItem.createMany({
        data: body.items.map((item) => ({
          quotationId,
          productId: item.productId || null,
          name: item.name,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
        })),
      });
    }
  });

  // Update quotation totals from line items
  await updateQuotationTotalsFromLineItems(quotationId);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: 'QUOTATION_LINE_ITEMS_REPLACE',
    entityType: 'quotation',
    entityId: quotationId,
    ipAddress: clientIp(req),
    metadata: { itemCount: body.items.length },
  });

  const lineItems = await db.quotationLineItem.findMany({
    where: { quotationId },
    orderBy: { createdAt: 'asc' },
    include: { product: { select: { id: true, name: true, sku: true, unitPrice: true, currency: true } } },
  });

  return ok({ lineItems });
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
  const { quotationId } = await resolveIds(ctx);
  if (!quotationId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing quotation id' } }, { status: 404 });

  const url = new URL(req.url);
  const action = url.searchParams.get('action');
  if (action === 'replace') return replaceLineItems(req, quotationId);
  return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Unknown action' } }, { status: 404 });
});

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

export const PUT = apiHandler<Ctx>(async (req, ctx) => {
  const { quotationId } = await resolveIds(ctx);
  if (!quotationId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing quotation id' } }, { status: 404 });

  const url = new URL(req.url);
  const lineItemId = url.searchParams.get('lineItemId');
  if (!lineItemId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing line item id' } }, { status: 404 });

  return updateLineItem(req, quotationId, lineItemId);
});

export const DELETE = apiHandler<Ctx>(async (req, ctx) => {
  const { quotationId } = await resolveIds(ctx);
  if (!quotationId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing quotation id' } }, { status: 404 });

  const url = new URL(req.url);
  const lineItemId = url.searchParams.get('lineItemId');
  if (!lineItemId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing line item id' } }, { status: 404 });

  return deleteLineItem(req, quotationId, lineItemId);
});
