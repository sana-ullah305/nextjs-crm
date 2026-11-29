import { NextResponse } from "next/server";
import { apiHandler, ok, parseBody, ApiNotFoundError, clientIp } from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import {
  automationRuleCreateSchema,
  automationRuleUpdateSchema,
} from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import type { Prisma } from "@/generated/prisma/client";

type Ctx = { params: Promise<{ id?: string }> };

async function resolveId(ctx: Ctx): Promise<string | null> {
  const parts = (await ctx.params) as unknown as { id?: string };
  return parts.id ?? null;
}

async function getRuleOr404(user: { organizationId: string }, id: string) {
  const rule = await db.automationRule.findFirst({
    where: { id, organizationId: user.organizationId },
  });
  if (!rule) throw new ApiNotFoundError("Automation rule not found");
  return rule;
}

/**
 * GET    /api/settings/automation         — list rules for the org
 * GET    /api/settings/automation/:id     — get a single rule
 * POST   /api/settings/automation         — create a rule (settings:manage)
 * PATCH  /api/settings/automation/:id     — update a rule (settings:manage)
 * DELETE /api/settings/automation/:id     — delete a rule (settings:manage)
 */
export const GET = apiHandler<Ctx>(async (_req, ctx) => {
  const user = await requireApiUserWith("settings:read");
  const id = await resolveId(ctx);
  if (id) {
    const rule = await getRuleOr404(user, id);
    return ok({ rule });
  }
  const rules = await db.automationRule.findMany({
    where: { organizationId: user.organizationId },
    orderBy: { createdAt: "desc" },
  });
  return ok({ rules });
});

export const POST = apiHandler<Ctx>(async (req, _ctx) => {
  const user = await requireApiUserWith("settings:manage");
  const body = await parseBody(req, automationRuleCreateSchema);
  const rule = await db.automationRule.create({
    data: {
      organizationId: user.organizationId,
      name: body.name,
      trigger: body.trigger,
      condition: body.condition as unknown as Prisma.InputJsonValue,
      action: body.action as unknown as Prisma.InputJsonValue,
      active: body.active,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "AUTOMATION_RULE_CREATE",
    entityType: "automationRule",
    entityId: rule.id,
    ipAddress: clientIp(req),
  });
  return ok({ rule }, { status: 201 });
});

export const PATCH = apiHandler<Ctx>(async (req, ctx) => {
  const user = await requireApiUserWith("settings:manage");
  const id = await resolveId(ctx);
  if (!id) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Missing id" } }, { status: 404 });
  }
  await getRuleOr404(user, id);
  const body = await parseBody(req, automationRuleUpdateSchema);
  const data: Record<string, unknown> = {};
  if (body.name !== undefined) data.name = body.name;
  if (body.trigger !== undefined) data.trigger = body.trigger;
  if (body.condition !== undefined) data.condition = body.condition;
  if (body.action !== undefined) data.action = body.action;
  if (body.active !== undefined) data.active = body.active;
  const rule = await db.automationRule.update({ where: { id }, data });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "AUTOMATION_RULE_UPDATE",
    entityType: "automationRule",
    entityId: id,
    ipAddress: clientIp(req),
  });
  return ok({ rule });
});

export const DELETE = apiHandler<Ctx>(async (req, ctx) => {
  const user = await requireApiUserWith("settings:manage");
  const id = await resolveId(ctx);
  if (!id) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Missing id" } }, { status: 404 });
  }
  await getRuleOr404(user, id);
  await db.automationRule.delete({ where: { id } });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "AUTOMATION_RULE_DELETE",
    entityType: "automationRule",
    entityId: id,
    ipAddress: clientIp(req),
  });
  return ok({ deleted: true });
});
