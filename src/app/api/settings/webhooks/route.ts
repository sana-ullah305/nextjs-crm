import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiHandler, ok, parseBody, ApiNotFoundError, clientIp } from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";

type Ctx = { params: Promise<{ id?: string }> };

async function resolveId(ctx: Ctx): Promise<string | null> {
  const parts = (await ctx.params) as unknown as { id?: string };
  return parts.id ?? null;
}

const webhookCreateSchema = z.object({
  url: z.string().trim().url("A valid URL is required").max(500),
  event: z.string().trim().min(1, "Event is required").max(80),
  active: z.boolean().default(true),
});

const webhookUpdateSchema = webhookCreateSchema.partial();

// NOTE: This route only persists webhook configuration. Delivery is NOT
// implemented — no outbound HTTP request is ever made to `url`.
export const GET = apiHandler<Ctx>(async (req, ctx) => {
  void req;
  void ctx;
  const user = await requireApiUserWith("settings:read");
  const webhooks = await db.webhook.findMany({
    where: { organizationId: user.organizationId },
    orderBy: { createdAt: "desc" },
  });
  return ok({ webhooks, deliveryEnabled: false });
});

export const POST = apiHandler<Ctx>(async (req, ctx) => {
  void ctx;
  const user = await requireApiUserWith("settings:manage");
  const body = await parseBody(req, webhookCreateSchema);
  const webhook = await db.webhook.create({
    data: {
      organizationId: user.organizationId,
      url: body.url,
      event: body.event,
      active: body.active,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "WEBHOOK_CREATE",
    entityType: "webhook",
    entityId: webhook.id,
    ipAddress: clientIp(req),
    metadata: { event: body.event },
  });
  return ok(webhook, { status: 201 });
});

export const PATCH = apiHandler<Ctx>(async (req, ctx) => {
  const id = await resolveId(ctx);
  if (!id) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Missing id" } }, { status: 404 });
  }
  const user = await requireApiUserWith("settings:manage");
  const webhook = await db.webhook.findFirst({
    where: { id, organizationId: user.organizationId },
    select: { id: true },
  });
  if (!webhook) throw new ApiNotFoundError("Webhook not found");
  const body = await parseBody(req, webhookUpdateSchema);
  const updated = await db.webhook.update({
    where: { id },
    data: {
      ...(body.url !== undefined ? { url: body.url } : {}),
      ...(body.event !== undefined ? { event: body.event } : {}),
      ...(body.active !== undefined ? { active: body.active } : {}),
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "WEBHOOK_UPDATE",
    entityType: "webhook",
    entityId: id,
    ipAddress: clientIp(req),
  });
  return ok(updated);
});

export const DELETE = apiHandler<Ctx>(async (req, ctx) => {
  void req;
  const id = await resolveId(ctx);
  if (!id) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Missing id" } }, { status: 404 });
  }
  const user = await requireApiUserWith("settings:manage");
  const webhook = await db.webhook.findFirst({
    where: { id, organizationId: user.organizationId },
    select: { id: true },
  });
  if (!webhook) throw new ApiNotFoundError("Webhook not found");
  await db.webhook.delete({ where: { id } });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "WEBHOOK_DELETE",
    entityType: "webhook",
    entityId: id,
    ipAddress: clientIp(req),
  });
  return ok({ deleted: true });
});