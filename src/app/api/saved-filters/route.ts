import { apiHandler, ok, fail, parseBody, parseQuery } from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { z } from "zod";
import { savedFilterCreateSchema } from "@/lib/schemas";

const listQuerySchema = z.object({
  entity: z.enum(["contacts", "companies", "leads", "deals"]).optional(),
});

export const GET = apiHandler(async (req) => {
  const user = await requireApiUserWith("contacts:read");
  const { entity } = parseQuery(req, listQuerySchema);

  const where: Record<string, unknown> = {
    organizationId: user.organizationId,
    userId: user.id,
  };
  if (entity) where.entity = entity;

  const filters = await db.savedFilter.findMany({
    where,
    orderBy: { createdAt: "desc" },
  });

  return ok({ savedFilters: filters });
});

export const POST = apiHandler(async (req) => {
  const user = await requireApiUserWith("contacts:read");
  const data = await parseBody(req, savedFilterCreateSchema);

  const filter = await db.savedFilter.create({
    data: {
      organizationId: user.organizationId,
      userId: user.id,
      name: data.name,
      entity: data.entity,
      filters: data.filters as unknown as Prisma.InputJsonValue,
    },
  });

  return ok({ savedFilter: filter }, { status: 201 });
});

const deleteParamsSchema = z.object({
  id: z.string().min(1),
});

export const DELETE = apiHandler(async (req) => {
  const user = await requireApiUserWith("contacts:read");
  const { id } = parseQuery(req, deleteParamsSchema);

  await db.savedFilter.deleteMany({
    where: {
      id,
      organizationId: user.organizationId,
      userId: user.id,
    },
  });

  return ok({ success: true });
});