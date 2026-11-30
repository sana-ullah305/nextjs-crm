import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { sequenceCreateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.string().trim().max(30).optional(),
  ownerId: z.string().trim().max(64).optional(),
  sort: z.enum(["recent", "name"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("sequences:read");
  const q = parseQuery(req, listQuerySchema);
  const where = {
    organizationId: user.organizationId,
    deletedAt: null,
    ...(q.status ? { status: q.status } : {}),
    ...(q.ownerId ? { ownerId: q.ownerId } : {}),
    ...(q.q
      ? {
          OR: [
            { name: { contains: q.q } },
            { description: { contains: q.q } },
          ],
        }
      : {}),
  };
  const [total, sequences] = await Promise.all([
    db.sequence.count({ where }),
    db.sequence.findMany({
      where,
      orderBy: q.sort === "recent" ? { createdAt: "desc" } : { name: "asc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        user: { select: { id: true, name: true, avatarColor: true } },
        steps: { orderBy: { position: "asc" } },
        _count: { select: { enrollments: true } },
      },
    }),
  ]);
  return ok({ sequences, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("sequences:create");
  const body = await parseBody(req, sequenceCreateSchema);
  const sequence = await db.sequence.create({
    data: {
      organizationId: user.organizationId,
      name: body.name,
      description: body.description ?? "",
      status: body.status,
      ownerId: body.ownerId || user.id,
      steps: {
        create: body.steps?.map((step, index) => ({
          stepTemplateId: step.stepTemplateId,
          position: step.position ?? index,
          delayHours: step.delayHours ?? 0,
          delayType: step.delayType ?? "days",
          messageTemplate: step.messageTemplate ?? "",
        })) || [],
      },
    },
    include: {
      steps: true,
      user: { select: { id: true, name: true, avatarColor: true } },
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "SEQUENCE_CREATE",
    entityType: "sequence",
    entityId: sequence.id,
    ipAddress: clientIp(req),
  });
  return ok(sequence, { status: 201 });
});
