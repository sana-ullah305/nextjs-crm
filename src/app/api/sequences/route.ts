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
  isActive: z.coerce.boolean().optional(),
  sort: z.enum(["recent", "name"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("sequences:run");
  const q = parseQuery(req, listQuerySchema);
  const where = {
    organizationId: user.organizationId,
    ...(q.isActive !== undefined ? { isActive: q.isActive } : {}),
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
        createdBy: { select: { id: true, name: true, avatarColor: true } },
        steps: { orderBy: { position: "asc" } },
        _count: { select: { enrollments: true } },
      },
    }),
  ]);
  return ok({ sequences, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("sequences:run");
  const body = await parseBody(req, sequenceCreateSchema);
  const sequence = await db.$transaction(async (tx) => {
    const created = await tx.sequence.create({
      data: {
        organizationId: user.organizationId,
        name: body.name,
        description: body.description ?? "",
        isActive: true,
        createdById: user.id,
      },
    });
    if (body.steps && body.steps.length > 0) {
      await tx.sequenceStep.createMany({
        data: body.steps.map((step, index) => ({
          sequenceId: created.id,
          position: step.position ?? index,
          delayHours: step.delayHours ?? 24,
          subjectTemplate: step.subjectTemplate,
          bodyTemplate: step.bodyTemplate,
        })),
      });
    }
    return tx.sequence.findUniqueOrThrow({
      where: { id: created.id },
      include: {
        steps: { orderBy: { position: "asc" } },
        createdBy: { select: { id: true, name: true, avatarColor: true } },
      },
    });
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
