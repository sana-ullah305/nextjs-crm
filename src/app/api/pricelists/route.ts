import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { priceListCreateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  sort: z.enum(["recent", "name"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  deleted: z.enum(["true", "false"]).optional(),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("pricelists:read");
  const q = parseQuery(req, listQuerySchema);
  const where = {
    organizationId: user.organizationId,
    ...(q.deleted === "true" ? { deletedAt: { not: null } } : { deletedAt: null }),
    ...(q.q
      ? {
          OR: [
            { name: { contains: q.q } },
          ],
        }
      : {}),
  };
  const [total, pricelists] = await Promise.all([
    db.priceList.count({ where }),
    db.priceList.findMany({
      where,
      orderBy: q.sort === "recent" ? { createdAt: "desc" } : { name: "asc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  return ok({ pricelists, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("pricelists:create");
  const body = await parseBody(req, priceListCreateSchema);
  const pricelist = await db.priceList.create({
    data: {
      organizationId: user.organizationId,
      name: body.name,
      description: body.description ?? null,
      isDefault: body.isDefault ?? false,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "PRICELIST_CREATE",
    entityType: "priceList",
    entityId: pricelist.id,
    ipAddress: clientIp(req),
  });
  return ok(pricelist, { status: 201 });
});
