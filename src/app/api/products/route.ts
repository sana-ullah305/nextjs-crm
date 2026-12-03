import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { productCreateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  isActive: z.string().optional(),
  sort: z.enum(["recent", "name", "price"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  deleted: z.enum(["true", "false"]).optional(),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("products:read");
  const q = parseQuery(req, listQuerySchema);
  const where = {
    organizationId: user.organizationId,
    ...(q.deleted === "true" ? { deletedAt: { not: null } } : { deletedAt: null }),
    ...(q.isActive !== undefined ? { isActive: q.isActive === "true" } : {}),
    ...(q.q
      ? {
          OR: [
            { name: { contains: q.q } },
            { sku: { contains: q.q } },
          ],
        }
      : {}),
  };
  const [total, products] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy: q.sort === "recent" ? { createdAt: "desc" } : q.sort === "name" ? { name: "asc" } : { unitPrice: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  return ok({ products, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("products:create");
  const body = await parseBody(req, productCreateSchema);
  const product = await db.product.create({
    data: {
      organizationId: user.organizationId,
      name: body.name,
      sku: body.sku ?? null,
      description: body.description ?? null,
      unitPrice: body.unitPrice,
      currency: body.currency ?? "USD",
      isActive: body.isActive ?? true,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "PRODUCT_CREATE",
    entityType: "product",
    entityId: product.id,
    ipAddress: clientIp(req),
  });
  return ok(product, { status: 201 });
});
