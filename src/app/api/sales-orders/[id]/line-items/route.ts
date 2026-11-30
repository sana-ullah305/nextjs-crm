import { NextRequest, NextResponse } from 'next/server';
import { apiHandler, ok, parseBody, ApiNotFoundError, clientIp } from '@/server/api';
import { requireApiUserWith } from '@/server/rbac';
import { salesOrderLineItemCreateSchema, salesOrderLineItemsReplaceSchema } from '@/lib/schemas';
import { db } from '@/server/db';
import { writeAudit } from '@/server/audit';

type Ctx = { params: Promise<{ id: string }> };

async function resolveIds(ctx: Ctx): Promise<{ salesOrderId: string | null }> {
  const parts = (await ctx.params) as unknown as { id?: string };
  const salesOrderId = parts.id ?? null;
  return { salesOrderId };
}

async function listLineItems(salesOrderId: string) {
  const user = await requireApiUserWith('salesOrders:read');
  const lineItems = await db.salesOrderLineItem.findMany({
    where: { salesOrderId },
    orderBy: { createdAt: 'asc' },
    include: {
      product: { select: { id: true, name: true, sku: true, unitPrice: true, currency: true } },
    },
  });
  return ok({ lineItems });
}

async function getLineItem(salesOrderId: string, lineItemId: string) {
  const user = await requireApiUserWith('salesOrders:read');
  const lineItem = await db.salesOrderLineItem.findFirst({
    where: { id: lineItemId, salesOrderId },
    include: {
      product: { select: { id: true, name: true, sku: true, unitPrice: true, currency: true } },
    },
  });
  if (!lineItem) throw new ApiNotFoundError('Line item not found');
  return ok(lineItem);
}

export const GET = apiHandler<Ctx>(async (req, ctx) => {
  const { salesOrderId } = await resolveIds(ctx);
  if (!salesOrderId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing sales order id' } }, { status: 404 });

  const user = await requireApiUserWith('salesOrders:read');

  // Verify sales order exists and belongs to org
  const salesOrder = await db.salesOrder.findFirst({
    where: { id: salesOrderId, organizationId: user.organizationId },
    select: { id: true },
  });
  if (!salesOrder) throw new ApiNotFoundError('Sales order not found');

  const url = new URL(req.url);
  const lineItemId = url.searchParams.get('lineItemId');
  if (!lineItemId) return listLineItems(salesOrderId);
  return getLineItem(salesOrderId, lineItemId);
});

async function createLineItem(req: NextRequest, salesOrderId: string) {
  const user = await requireApiUserWith('salesOrders:manage');

  const salesOrder = await db.salesOrder.findFirst({
    where: { id: salesOrderId, organizationId: user.organizationId },
    select: { id: true },
  });
  if (!salesOrder) throw new ApiNotFoundError('Sales order not found');

  const body = await parseBody(req, salesOrderLineItemCreateSchema);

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

  const lineItem = await db.salesOrderLineItem.create({
    data: {
      salesOrderId,
      productId: body.productId || null,
      name: body.name,
      description: body.description,
      quantity: body.quantity,
      unitPrice: body.unitPrice,
      total: body.total,
    },
    include: { product: { select: { id: true, name: true, sku: true, unitPrice: true, currency: true } } },
  });

  // Update sales order totals from line items
  await updateSalesOrderTotalsFromLineItems(salesOrderId);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: 'SALES_ORDER_LINE_ITEM_CREATE',
    entityType: 'sales_order_line_item',
    entityId: lineItem.id,
    ipAddress: clientIp(req),
  });

  return ok(lineItem, { status: 201 });
}

async function replaceLineItems(req: NextRequest, salesOrderId: string) {
  const user = await requireApiUserWith('salesOrders:manage');

  const salesOrder = await db.salesOrder.findFirst({
    where: { id: salesOrderId, organizationId: user.organizationId },
    select: { id: true },
  });
  if (!salesOrder) throw new ApiNotFoundError('Sales order not found');

  const body = await parseBody(req, salesOrderLineItemsReplaceSchema);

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
    await tx.salesOrderLineItem.deleteMany({ where: { salesOrderId } });
    if (body.items.length > 0) {
      await tx.salesOrderLineItem.createMany({
        data: body.items.map((item) => ({
          salesOrderId,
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

  // Update sales order totals from line items
  await updateSalesOrderTotalsFromLineItems(salesOrderId);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: 'SALES_ORDER_LINE_ITEMS_REPLACE',
    entityType: 'salesOrder',
    entityId: salesOrderId,
    ipAddress: clientIp(req),
    metadata: { itemCount: body.items.length },
  });

  const lineItems = await db.salesOrderLineItem.findMany({
    where: { salesOrderId },
    orderBy: { createdAt: 'asc' },
    include: { product: { select: { id: true, name: true, sku: true, unitPrice: true, currency: true } } },
  });

  return ok({ lineItems });
}

async function updateSalesOrderTotalsFromLineItems(salesOrderId: string) {
  const lineItems = await db.salesOrderLineItem.findMany({ where: { salesOrderId } });
  const subtotal = lineItems.reduce((sum, item) => sum + item.total, 0);
  const salesOrder = await db.salesOrder.findUnique({ where: { id: salesOrderId } });
  const taxRate = Number((salesOrder as Record<string, unknown>)?.taxRate ?? 10);
  const tax = subtotal * (taxRate / 100);
  const total = subtotal + tax;

  await db.salesOrder.update({
    where: { id: salesOrderId },
    data: { subtotal, tax, total },
  });
}

export const PATCH = apiHandler<Ctx>(async (req, ctx) => {
  const { salesOrderId } = await resolveIds(ctx);
  if (!salesOrderId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing sales order id' } }, { status: 404 });

  const url = new URL(req.url);
  const action = url.searchParams.get('action');
  if (action === 'replace') return replaceLineItems(req, salesOrderId);
  return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Unknown action' } }, { status: 404 });
});

async function updateLineItem(req: NextRequest, salesOrderId: string, lineItemId: string) {
  const user = await requireApiUserWith('salesOrders:manage');

  const lineItem = await db.salesOrderLineItem.findFirst({
    where: { id: lineItemId, salesOrderId },
  });
  if (!lineItem) throw new ApiNotFoundError('Line item not found');

  const body = await parseBody(req, salesOrderLineItemCreateSchema.partial());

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

  const updated = await db.salesOrderLineItem.update({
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

  // Update sales order totals from line items
  await updateSalesOrderTotalsFromLineItems(salesOrderId);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: 'SALES_ORDER_LINE_ITEM_UPDATE',
    entityType: 'sales_order_line_item',
    entityId: lineItem.id,
    ipAddress: clientIp(req),
  });

  return ok(updated);
}

async function deleteLineItem(req: NextRequest, salesOrderId: string, lineItemId: string) {
  const user = await requireApiUserWith('salesOrders:manage');

  const lineItem = await db.salesOrderLineItem.findFirst({
    where: { id: lineItemId, salesOrderId },
  });
  if (!lineItem) throw new ApiNotFoundError('Line item not found');

  await db.salesOrderLineItem.delete({ where: { id: lineItemId } });

  // Update sales order totals from line items
  await updateSalesOrderTotalsFromLineItems(salesOrderId);

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: 'SALES_ORDER_LINE_ITEM_DELETE',
    entityType: 'sales_order_line_item',
    entityId: lineItem.id,
    ipAddress: clientIp(req),
  });

  return ok({ deleted: true });
}

export const PUT = apiHandler<Ctx>(async (req, ctx) => {
  const { salesOrderId } = await resolveIds(ctx);
  if (!salesOrderId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing sales order id' } }, { status: 404 });

  const url = new URL(req.url);
  const lineItemId = url.searchParams.get('lineItemId');
  if (!lineItemId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing line item id' } }, { status: 404 });

  return updateLineItem(req, salesOrderId, lineItemId);
});

export const DELETE = apiHandler<Ctx>(async (req, ctx) => {
  const { salesOrderId } = await resolveIds(ctx);
  if (!salesOrderId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing sales order id' } }, { status: 404 });

  const url = new URL(req.url);
  const lineItemId = url.searchParams.get('lineItemId');
  if (!lineItemId) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Missing line item id' } }, { status: 404 });

  return deleteLineItem(req, salesOrderId, lineItemId);
});
