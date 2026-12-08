import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { apiHandler, ok, parseBody, parseQuery, ApiNotFoundError, ApiValidationError, clientIp } from "@/server/api";
import { requireApiUserWith, hasPermission, canAccessTeamRecord } from "@/server/rbac";
import { dealCreateSchema, dealUpdateSchema, stageMoveSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { executeAutomationRules } from "@/server/automation";
import { dispatchEvent } from "@/server/webhooks";

type Ctx = { params: Promise<{ id: string }> };

async function resolveId(ctx: Ctx): Promise<string | null> {
  const parts = (await ctx.params) as unknown as { id?: string };
  const segs = parts.id;
  return segs ?? null;
}

function parseDate(v: string | undefined | null): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const listQuerySchema = z.object({
  pipelineId: z.string().trim().max(64).optional(),
  status: z.string().trim().max(20).optional(),
  ownerId: z.string().trim().max(64).optional(),
  teamId: z.string().trim().max(64).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const GET = apiHandler<Ctx>(async (req, ctx) => {
  const id = await resolveId(ctx);
  if (!id || id === "list") return listDeals(req);
  return getDeal(id);
});

async function listDeals(req: NextRequest) {
  const user = await requireApiUserWith("deals:read");
  const q = parseQuery(req, listQuerySchema);
  const where = {
    organizationId: user.organizationId,
    deletedAt: null,
    ...(q.pipelineId ? { pipelineId: q.pipelineId } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.ownerId ? { ownerId: q.ownerId } : {}),
    ...(q.teamId ? { teamId: q.teamId } : {}),
    ...(q.q ? { name: { contains: q.q } } : {}),
  };
  const [total, deals] = await Promise.all([
    db.deal.count({ where }),
    db.deal.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        stage: { select: { id: true, name: true, position: true, type: true, probability: true } },
        contact: { select: { id: true, firstName: true, lastName: true, avatarColor: true } },
        company: { select: { id: true, name: true } },
        owner: { select: { id: true, name: true, avatarColor: true } },
      },
    }),
  ]);
  return ok({ deals, total, page: q.page, pageSize: q.pageSize });
}

async function getDeal(id: string) {
  const user = await requireApiUserWith("deals:read");
  const deal = await db.deal.findFirst({
    where: { id, organizationId: user.organizationId, deletedAt: null },
    include: {
      stage: true,
      pipeline: { include: { stages: { orderBy: { position: "asc" } } } },
      contact: true,
      company: true,
      owner: { select: { id: true, name: true, avatarColor: true } },
      source: true,
      stageHistory: {
        orderBy: { at: "asc" },
        include: {
          fromStage: { select: { id: true, name: true } },
          toStage: { select: { id: true, name: true, type: true } },
          user: { select: { id: true, name: true, avatarColor: true } },
        },
      },
    },
  });
  if (!deal) throw new ApiNotFoundError("Deal not found");
  if (!(await canAccessTeamRecord(user, deal.ownerId))) {
    return NextResponse.json({ error: { code: "FORBIDDEN", message: "Forbidden" } }, { status: 403 });
  }
  return ok(deal);
}

export const POST = apiHandler<Ctx>(async (req, ctx) => {
  const id = await resolveId(ctx);
  if (!id || id === "list") return createDeal(req);
  return NextResponse.json({ error: { code: "NOT_FOUND", message: "Unknown route" } }, { status: 404 });
});

async function createDeal(req: NextRequest) {
  const user = await requireApiUserWith("deals:create");
  const body = await parseBody(req, dealCreateSchema);
  const stage = await db.stage.findFirst({
    where: { id: body.stageId },
    include: { pipeline: true },
  });
  if (!stage || stage.pipeline.organizationId !== user.organizationId) {
    throw new ApiNotFoundError("Stage not found");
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
      expectedCloseDate: parseDate(body.expectedCloseDate ?? undefined),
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
}

export const PATCH = apiHandler<Ctx>(async (req, ctx) => {
  const id = await resolveId(ctx);
  if (!id || id === "list") {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Missing id" } }, { status: 404 });
  }
  const url = new URL(req.url);
  const isMove = url.searchParams.get("action") === "move";
  if (isMove) return moveDeal(req, id);
  return updateDeal(req, id);
});

async function moveDeal(req: NextRequest, dealId: string) {
  const user = await requireApiUserWith("deals:update");
  const body = await parseBody(req, stageMoveSchema);
  const deal = await db.deal.findFirst({
    where: { id: dealId, organizationId: user.organizationId, deletedAt: null },
    include: { stage: true },
  });
  if (!deal) throw new ApiNotFoundError("Deal not found");
  if (deal.ownerId && deal.ownerId !== user.id && !hasPermission(user, "deals:update_all")) {
    return NextResponse.json({ error: { code: "FORBIDDEN", message: "Forbidden" } }, { status: 403 });
  }
  const stage = await db.stage.findFirst({
    where: { id: body.stageId },
    include: { pipeline: true },
  });
  if (!stage || stage.pipeline.organizationId !== user.organizationId) {
    throw new ApiNotFoundError("Target stage not found");
  }

  const isStageChange = deal.stageId !== stage.id;
  const now = new Date();
  const isWon = stage.type === "WON";
  const isLost = stage.type === "LOST";

  // Require lostReasonId when moving to LOST stage
  if (isLost && !body.lostReasonId) {
    throw new ApiValidationError([
      { path: ["lostReasonId"], message: "lostReasonId is required when moving to a LOST stage" },
    ]);
  }

  // Determine wonAt / lostAt / actualCloseDate with preserve-on-reopen semantics
  let wonAt: Date | null = null;
  let lostAt: Date | null = null;
  let actualCloseDate: Date | null = null;
  let lostReasonId: string | null = null;

  if (isWon) {
    wonAt = deal.wonAt ?? now;
    lostAt = null;
    actualCloseDate = deal.actualCloseDate ?? now;
  } else if (isLost) {
    wonAt = null;
    lostAt = deal.lostAt ?? now;
    actualCloseDate = deal.actualCloseDate ?? now;
    lostReasonId = body.lostReasonId ?? null;
  } else {
    // Moving to OPEN — preserve existing wonAt/lostAt/actualCloseDate on reopen
    wonAt = deal.wonAt;
    lostAt = deal.lostAt;
    actualCloseDate = deal.actualCloseDate;
  }

  const updated = await db.deal.update({
    where: { id: dealId },
    data: {
      stageId: stage.id,
      pipelineId: stage.pipelineId,
      probability: stage.probability,
      status: isWon ? "WON" : isLost ? "LOST" : "OPEN",
      ...(isStageChange || body.position !== undefined ? {} : {}),
      ...(wonAt !== undefined ? { wonAt } : {}),
      ...(lostAt !== undefined ? { lostAt } : {}),
      ...(actualCloseDate !== undefined ? { actualCloseDate } : {}),
      ...(lostReasonId !== null ? { lostReasonId } : {}),
    },
    include: { stage: true },
  });

  // Create StageHistory record on stage change
  if (isStageChange) {
    await db.stageHistory.create({
      data: {
        dealId: deal.id,
        fromStageId: deal.stageId,
        toStageId: stage.id,
        userId: user.id,
        at: now,
        wonAtSnapshot: deal.wonAt,
        lostAtSnapshot: deal.lostAt,
        actualCloseDateSnapshot: deal.actualCloseDate,
      },
    });

    await db.activity.create({
      data: {
        organizationId: user.organizationId,
        type: isWon ? "DEAL_WON" : isLost ? "DEAL_LOST" : "STAGE_CHANGE",
        title: isWon
          ? `Deal won: ${deal.name}`
          : isLost
            ? `Deal lost: ${deal.name}`
          : `${deal.name}: ${deal.stage.name} \u2192 ${stage.name}`,
        dealId: deal.id,
        userId: user.id,
      },
    });

    await executeAutomationRules({
      organizationId: user.organizationId,
      userId: user.id,
      trigger: "DEAL_STAGE_CHANGED",
      entities: {
        deal: {
          id: updated.id,
          name: updated.name,
          stageId: stage.id,
          status: updated.status,
          value: updated.value,
          probability: updated.probability,
        },
      },
      previous: { stageId: deal.stageId },
    }).catch((err) => console.error("Automation DEAL_STAGE_CHANGED failed:", err));
    await dispatchEvent(user.organizationId, "deal_stage_changed", {
      organizationId: user.organizationId,
      deal: {
        id: updated.id,
        name: updated.name,
        stageId: stage.id,
        status: updated.status,
        fromStageId: deal.stageId,
        value: updated.value,
        probability: updated.probability,
      },
    }).catch((err) => console.error("Webhook deal_stage_changed failed:", err));
  }

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "DEAL_STAGE_MOVE",
    entityType: "deal",
    entityId: dealId,
    ipAddress: clientIp(req),
    metadata: { from: deal.stage.name, to: stage.name },
  });
  return ok(updated);
}

async function updateDeal(req: NextRequest, dealId: string) {
  const user = await requireApiUserWith("deals:update");
  const deal = await db.deal.findFirst({
    where: { id: dealId, organizationId: user.organizationId, deletedAt: null },
    include: { stage: true },
  });
  if (!deal) throw new ApiNotFoundError("Deal not found");
  if (deal.ownerId && deal.ownerId !== user.id && !hasPermission(user, "deals:update_all")) {
    return NextResponse.json({ error: { code: "FORBIDDEN", message: "Forbidden" } }, { status: 403 });
  }
  const body = await parseBody(req, dealUpdateSchema);

  let stageUpdate: Record<string, unknown> = {};
  let stageHistoryData: Prisma.StageHistoryUncheckedCreateInput | null = null;
  let activityData: Prisma.ActivityUncheckedCreateInput | null = null;

  if (body.stageId) {
    const stage = await db.stage.findFirst({
      where: { id: body.stageId },
      include: { pipeline: true },
    });
    if (!stage || stage.pipeline.organizationId !== user.organizationId) {
      throw new ApiNotFoundError("Stage not found");
    }

    const isStageChange = deal.stageId !== stage.id;
    const now = new Date();
    const isWon = stage.type === "WON";
    const isLost = stage.type === "LOST";

    // Require lostReasonId when moving to LOST stage
    if (isLost && !body.lostReasonId) {
      throw new ApiValidationError([
        { path: ["lostReasonId"], message: "lostReasonId is required when moving to a LOST stage" },
      ]);
    }

    let wonAt: Date | null = null;
    let lostAt: Date | null = null;
    let actualCloseDate: Date | null = null;
    let lostReasonId: string | null = null;

    if (isWon) {
      wonAt = deal.wonAt ?? now;
      lostAt = null;
      actualCloseDate = deal.actualCloseDate ?? now;
    } else if (isLost) {
      wonAt = null;
      lostAt = deal.lostAt ?? now;
      actualCloseDate = deal.actualCloseDate ?? now;
      lostReasonId = body.lostReasonId ?? null;
    } else {
      wonAt = deal.wonAt;
      lostAt = deal.lostAt;
      actualCloseDate = deal.actualCloseDate;
    }

    stageUpdate = {
      stageId: stage.id,
      pipelineId: stage.pipelineId,
      probability: stage.probability,
      status: isWon ? "WON" : isLost ? "LOST" : "OPEN",
      ...(wonAt !== undefined ? { wonAt } : {}),
      ...(lostAt !== undefined ? { lostAt } : {}),
      ...(actualCloseDate !== undefined ? { actualCloseDate } : {}),
      ...(lostReasonId !== null ? { lostReasonId } : {}),
    };

    if (isStageChange) {
      stageHistoryData = {
        dealId: deal.id,
        fromStageId: deal.stageId,
        toStageId: stage.id,
        userId: user.id,
        at: now,
        wonAtSnapshot: deal.wonAt,
        lostAtSnapshot: deal.lostAt,
        actualCloseDateSnapshot: deal.actualCloseDate,
      };
      activityData = {
        organizationId: user.organizationId,
        type: isWon ? "DEAL_WON" : isLost ? "DEAL_LOST" : "STAGE_CHANGE",
        title: isWon
          ? `Deal won: ${deal.name}`
          : isLost
            ? `Deal lost: ${deal.name}`
            : `${deal.name}: ${deal.stage.name} → ${stage.name}`,
        dealId: deal.id,
        userId: user.id,
      };
    }
  } else if (body.status && body.status !== "OPEN") {
    // Status-only transition (no explicit stageId): mark WON or LOST.
    const now = new Date();
    const targetType = body.status; // "WON" | "LOST"
    const targetStage = await db.stage.findFirst({
      where: { pipelineId: deal.pipelineId, type: targetType },
      orderBy: { position: "asc" },
    });

    if (targetType === "LOST" && !body.lostReasonId) {
      throw new ApiValidationError([
        { path: ["lostReasonId"], message: "lostReasonId is required when marking a deal as lost" },
      ]);
    }

    const isStageChange = targetStage ? deal.stageId !== targetStage.id : false;
    const wonAt = targetType === "WON" ? deal.wonAt ?? now : null;
    const lostAt = targetType === "LOST" ? deal.lostAt ?? now : null;
    const actualCloseDate = deal.actualCloseDate ?? now;
    const lostReasonId = targetType === "LOST" ? body.lostReasonId ?? null : null;

    stageUpdate = {
      status: targetType,
      wonAt,
      lostAt,
      actualCloseDate,
      ...(lostReasonId !== null ? { lostReasonId } : {}),
      ...(targetStage
        ? { stageId: targetStage.id, pipelineId: targetStage.pipelineId, probability: targetStage.probability }
        : {}),
    };

    if ((isStageChange && targetStage) || !targetStage) {
      stageHistoryData = isStageChange && targetStage
        ? {
            dealId: deal.id,
            fromStageId: deal.stageId,
            toStageId: targetStage.id,
            userId: user.id,
            at: now,
            wonAtSnapshot: deal.wonAt,
            lostAtSnapshot: deal.lostAt,
            actualCloseDateSnapshot: deal.actualCloseDate,
          }
        : null;
      activityData = {
        organizationId: user.organizationId,
        type: targetType === "WON" ? "DEAL_WON" : "DEAL_LOST",
        title: targetType === "WON" ? `Deal won: ${deal.name}` : `Deal lost: ${deal.name}`,
        dealId: deal.id,
        userId: user.id,
      };
    }
  }

  const updated = await db.deal.update({
    where: { id: dealId },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.currency !== undefined ? { currency: body.currency } : {}),
      ...(body.probability !== undefined ? { probability: body.probability } : {}),
      ...(body.contactId !== undefined ? { contactId: body.contactId || null } : {}),
      ...(body.companyId !== undefined ? { companyId: body.companyId || null } : {}),
      ...(body.ownerId !== undefined ? { ownerId: body.ownerId || null } : {}),
      ...(body.sourceId !== undefined ? { sourceId: body.sourceId || null } : {}),
      ...(body.value !== undefined ? { value: body.value } : {}),
      ...(body.status !== undefined && !body.stageId ? { status: body.status } : {}),
      ...(body.expectedCloseDate !== undefined
        ? { expectedCloseDate: parseDate(body.expectedCloseDate ?? undefined) }
        : {}),
      ...(body.nextStep !== undefined ? { nextStep: body.nextStep } : {}),
      ...(body.notes !== undefined ? { summary: body.notes } : {}),
      ...(body.lostReason !== undefined ? { lostReason: body.lostReason } : {}),
      ...(body.tags !== undefined ? { tags: body.tags } : {}),
      ...(body.teamId !== undefined ? { teamId: body.teamId || null } : {}),
      ...stageUpdate,
    },
  });

  if (stageHistoryData) {
    await db.stageHistory.create({ data: stageHistoryData });
  }
  if (activityData) {
    await db.activity.create({ data: activityData });
  }
  const stageChanged = body.stageId !== undefined && body.stageId !== deal.stageId;
  if (stageChanged) {
    await executeAutomationRules({
      organizationId: user.organizationId,
      userId: user.id,
      trigger: "DEAL_STAGE_CHANGED",
      entities: {
        deal: {
          id: updated.id,
          name: updated.name,
          stageId: updated.stageId,
          status: updated.status,
          value: updated.value,
          probability: updated.probability,
        },
      },
      previous: { stageId: deal.stageId },
    }).catch((err) => console.error("Automation DEAL_STAGE_CHANGED failed:", err));
    await dispatchEvent(user.organizationId, "deal_stage_changed", {
      organizationId: user.organizationId,
      deal: {
        id: updated.id,
        name: updated.name,
        stageId: updated.stageId,
        status: updated.status,
        fromStageId: deal.stageId,
        value: updated.value,
        probability: updated.probability,
      },
    }).catch((err) => console.error("Webhook deal_stage_changed failed:", err));
  }

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: body.stageId ? "DEAL_STAGE_MOVE" : "DEAL_UPDATE",
    entityType: "deal",
    entityId: dealId,
    ipAddress: clientIp(req),
    metadata: body.stageId ? { from: deal.stage.name, to: (await db.stage.findUnique({ where: { id: body.stageId } }))?.name } : undefined,
  });
  return ok(updated);
}

export const DELETE = apiHandler<Ctx>(async (req, ctx) => {
  const id = await resolveId(ctx);
  if (!id || id === "list") {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Missing id" } }, { status: 404 });
  }
  const user = await requireApiUserWith("deals:delete");
  const deal = await db.deal.findFirst({
    where: { id, organizationId: user.organizationId, deletedAt: null },
    select: { ownerId: true },
  });
  if (!deal) throw new ApiNotFoundError("Deal not found");
  if (deal.ownerId && deal.ownerId !== user.id && !hasPermission(user, "deals:delete_all")) {
    return NextResponse.json({ error: { code: "FORBIDDEN", message: "Forbidden" } }, { status: 403 });
  }
  await db.deal.update({ where: { id }, data: { deletedAt: new Date() } });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "DEAL_DELETE",
    entityType: "deal",
    entityId: id,
    ipAddress: clientIp(req),
  });
  return ok({ deleted: true });
});
