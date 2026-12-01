import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith, hasPermission, teamMemberIds } from "@/server/rbac";
import { taskCreateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";
import type { Prisma } from "@/generated/prisma/client";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.string().trim().max(30).optional(),
  type: z.string().trim().max(30).optional(),
  ownerId: z.string().trim().max(64).optional(),
  sort: z.enum(["recent", "due", "name"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("tasks:read");
  const q = parseQuery(req, listQuerySchema);
  const teamIds = hasPermission(user, "tasks:read_all")
    ? undefined
    : await teamMemberIds(user);

  const visibilityClause = hasPermission(user, "tasks:read_all")
    ? ({} as Prisma.TaskWhereInput)
    : ({
        OR: [
          { assignedUserId: { in: teamIds } },
          { assignedUserId: null },
          { createdById: { in: teamIds } },
          { createdById: null },
        ],
      } as Prisma.TaskWhereInput);

  const searchClause = q.q
    ? ({
        OR: [
          { title: { contains: q.q } },
          { description: { contains: q.q } },
        ],
      } as Prisma.TaskWhereInput)
    : ({} as Prisma.TaskWhereInput);

  const andClauses = [visibilityClause, searchClause].filter(
    (clause) => Object.keys(clause).length > 0
  );

  const where: Prisma.TaskWhereInput = {
    organizationId: user.organizationId,
    deletedAt: null,
    ...(q.status ? { status: q.status } : {}),
    ...(q.type ? { type: q.type } : {}),
    ...(q.ownerId ? { assignedUserId: q.ownerId } : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  };

  const [total, tasks] = await Promise.all([
    db.task.count({ where }),
    db.task.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        createdBy: { select: { id: true, name: true, avatarColor: true } },
        assignedUser: { select: { id: true, name: true, avatarColor: true } },
      },
    }),
  ]);
  return ok({ tasks, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("tasks:create");
  const body = await parseBody(req, taskCreateSchema);
  const task = await db.task.create({
    data: {
      organizationId: user.organizationId,
      title: body.title,
      description: body.description ?? "",
      type: body.type,
      priority: body.priority,
      status: "PENDING",
      dueAt: body.dueAt ?? null,
      relatedType: body.relatedType,
      relatedId: body.relatedId || null,
      createdById: user.id,
      assignedUserId: body.assignedUserId || user.id,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "TASK_CREATE",
    entityType: "task",
    entityId: task.id,
    ipAddress: clientIp(req),
  });
  return ok(task, { status: 201 });
});
