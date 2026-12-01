import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith, hasPermission, teamMemberIds } from "@/server/rbac";
import { dealCreateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  stageId: z.string().trim().max(64).optional(),
  pipelineId: z.string().trim().max(64).optional(),
  ownerId: z.string().trim().max(64).optional(),
  status: z.string().trim().max(30).optional(),
  sort: z.enum(["recent", "value", "name"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("deals:read");
  const q = parseQuery(req, listQuerySchema);
  const teamIds = hasPermission(user, "deals:read_all")
    ? undefined
    : await teamMemberIds(user);

  const visibilityClause = hasPermission(user, "deals:read_all")
    ? {}
    : { OR: [{ ownerId: { in: teamIds } }, { ownerId: null }] };

  const searchClause = q.q
    ? {
        OR: [
          { name: { contains: q.q } },
          { companyId: { contains: q.q } },
        ],
      }
    : {};

  const andClauses = [visibilityClause, searchClause].filter(
    (clause) => Object.keys(clause).length > 0
  );

  const where = {
    organizationId: user.organizationId,
    deletedAt: null,
    ...(q.stageId ? { stageId: q.stageId } : {}),
    ...(q.pipelineId ? { pipelineId: q.pipelineId } : {}),
    ...(q.ownerId ? { ownerId: q.ownerId } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  };

  const [total, deals] = await Promise.all([
    db.deal.count({ where }),
    db.deal.findMany({
      where,
      orderBy: q.sort === "recent" ? { createdAt: "desc" } : q.sort === "value" ? { value: "desc" } : { name: "asc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        stage: { select: { id: true, name: true } },
        pipeline: { select: { id: true, name: true } },
        owner: { select: { id: true, name: true, avatarColor: true } },
        company: { select: { id: true, name: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
        lineItems: true,
      },
    }),
  ]);
  return ok({ deals, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("deals:create");
  const body = await parseBody(req, dealCreateSchema);
  const stage = await db.stage.findFirst({
    where: { id: body.stageId },
    include: { pipeline: true },
  });
  if (!stage || stage.pipeline.organizationId !== user.organizationId) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Stage not found" } }, { status: 404 });
  }
  const deal = await db.deal.create({
    data: {
      organizationId: user.organizationId,
      name: body.name,
      contactId: body.contactId || null,
      companyId: body.companyId || null,
      stageId: stage.id,
      pipelineId: stage.pipelineId,
      ownerId: body.ownerId || user.id,
      sourceId: body.sourceId || null,
      value: body.value,
      expectedCloseDate: body.expectedCloseDate ?? null,
      nextStep: body.nextStep,
      summary: body.notes,
      probability: stage.probability,
      tags: body.tags ?? [],
      teamId: body.teamId || null,
    },
    include: { stage: true },
  });
  await db.activity.create({
    data: {
      organizationId: user.organizationId,
      type: "CREATED",
      title: `Deal created: ${deal.name}`,
      dealId: deal.id,
      userId: user.id,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "DEAL_CREATE",
    entityType: "deal",
    entityId: deal.id,
    ipAddress: clientIp(req),
  });
  return ok(deal, { status: 201 });
});
