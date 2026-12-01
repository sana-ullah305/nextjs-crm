import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith, hasPermission, teamMemberIds, ROLES } from "@/server/rbac";
import { activityCreateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";
import type { Prisma } from "@/generated/prisma/client";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  type: z.string().trim().max(30).optional(),
  ownerId: z.string().trim().max(64).optional(),
  sort: z.enum(["recent", "occurred"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("activities:read");
  const q = parseQuery(req, listQuerySchema);
  const isPrivileged = user.role === ROLES.ADMIN || user.role === ROLES.MANAGER;
  const teamIds = isPrivileged ? undefined : await teamMemberIds(user);

  const visibilityClause = isPrivileged
    ? ({} as Prisma.ActivityWhereInput)
    : ({
        OR: [
          { userId: { in: teamIds } },
          { userId: null },
        ],
      } as Prisma.ActivityWhereInput);

  const searchClause = q.q
    ? ({
        OR: [
          { title: { contains: q.q } },
          { description: { contains: q.q } },
        ],
      } as Prisma.ActivityWhereInput)
    : ({} as Prisma.ActivityWhereInput);

  const andClauses = [visibilityClause, searchClause].filter(
    (clause) => Object.keys(clause).length > 0
  );

  const where: Prisma.ActivityWhereInput = {
    organizationId: user.organizationId,
    deletedAt: null,
    ...(q.type ? { type: q.type } : {}),
    ...(q.ownerId ? { userId: q.ownerId } : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  };

  const [total, activities] = await Promise.all([
    db.activity.count({ where }),
    db.activity.findMany({
      where,
      orderBy: q.sort === "recent" ? { createdAt: "desc" } : { occurredAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        user: { select: { id: true, name: true, avatarColor: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
        company: { select: { id: true, name: true } },
        deal: { select: { id: true, name: true } },
        lead: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
  ]);
  return ok({ activities, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("activities:create");
  const body = await parseBody(req, activityCreateSchema);
  const activity = await db.activity.create({
    data: {
      organizationId: user.organizationId,
      type: body.type,
      title: body.title,
      description: body.description ?? "",
      contactId: body.contactId || null,
      companyId: body.companyId || null,
      dealId: body.dealId || null,
      leadId: body.leadId || null,
      userId: user.id,
      durationMinutes: body.durationMinutes ?? null,
      occurredAt: body.occurredAt ?? new Date(),
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "ACTIVITY_CREATE",
    entityType: "activity",
    entityId: activity.id,
    ipAddress: clientIp(req),
  });
  return ok(activity, { status: 201 });
});
