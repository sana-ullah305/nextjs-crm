import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith, hasPermission, teamMemberIds } from "@/server/rbac";
import { leadCreateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.string().trim().max(30).optional(),
  sourceId: z.string().trim().max(64).optional(),
  assignedUserId: z.string().trim().max(64).optional(),
  sort: z.enum(["recent", "score", "name"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("leads:read");
  const q = parseQuery(req, listQuerySchema);
  const teamIds = hasPermission(user, "leads:read_all")
    ? undefined
    : await teamMemberIds(user);

  const visibilityClause = hasPermission(user, "leads:read_all")
    ? {}
    : {
        OR: [
          { ownerId: { in: teamIds } },
          { ownerId: null },
          { assignedUserId: { in: teamIds } },
          { assignedUserId: null },
        ],
      };

  const searchClause = q.q
    ? {
        OR: [
          { firstName: { contains: q.q } },
          { lastName: { contains: q.q } },
          { email: { contains: q.q } },
        ],
      }
    : {};

  const andClauses = [visibilityClause, searchClause].filter(
    (clause) => Object.keys(clause).length > 0
  );

  const where = {
    organizationId: user.organizationId,
    deletedAt: null,
    ...(q.status ? { status: q.status } : {}),
    ...(q.sourceId ? { sourceId: q.sourceId } : {}),
    ...(q.assignedUserId ? { assignedUserId: q.assignedUserId } : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  };

  const orderBy = q.sort === "recent"
    ? { createdAt: "desc" as const }
    : q.sort === "score"
      ? { score: "desc" as const }
      : { firstName: "asc" as const };

  const [total, leads] = await Promise.all([
    db.lead.count({ where }),
    db.lead.findMany({
      where,
      orderBy,
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        source: { select: { id: true, name: true } },
        assignedUser: { select: { id: true, name: true, avatarColor: true } },
        owner: { select: { id: true, name: true, avatarColor: true } },
      },
    }),
  ]);
  return ok({ leads, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("leads:create");
  const body = await parseBody(req, leadCreateSchema);
  const lead = await db.lead.create({
    data: {
      organizationId: user.organizationId,
      firstName: body.firstName,
      lastName: body.lastName,
      email: body.email ?? "",
      phone: body.phone ?? "",
      companyName: body.companyName ?? "",
      sourceId: body.sourceId || null,
      status: body.status,
      estimatedValue: body.estimatedValue ?? 0,
      expectedCloseDate: body.expectedCloseDate ?? null,
      followUpAt: body.followUpAt ?? null,
      summary: body.notes ?? "",
      assignedUserId: body.assignedUserId || user.id,
      ownerId: user.id,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "LEAD_CREATE",
    entityType: "lead",
    entityId: lead.id,
    ipAddress: clientIp(req),
  });
  return ok(lead, { status: 201 });
});
