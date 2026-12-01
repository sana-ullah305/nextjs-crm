import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiHandler, ok, parseBody, parseQuery, ApiNotFoundError, ApiValidationError, clientIp } from "@/server/api";
import { requireApiUserWith, type Permission } from "@/server/rbac";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";

type Ctx = { params: Promise<Record<string, never>> };

const entityTypes = ["contact", "company", "lead", "deal"] as const;

const listQuerySchema = z.object({
  entityType: z.enum(entityTypes),
  entityId: z.string().trim().min(1).max(64),
});

// GET /api/settings/custom-field-values?entityType=contact&entityId=...
// Returns the field definitions for the entity type plus the stored values.
export const GET = apiHandler<Ctx>(async (req) => {
  const user = await requireApiUserWith("settings:read");
  const q = parseQuery(req, listQuerySchema);
  const [fields, values] = await Promise.all([
    db.customField.findMany({
      where: { organizationId: user.organizationId, entityType: q.entityType },
      orderBy: { position: "asc" },
    }),
    db.customFieldValue.findMany({
      where: { organizationId: user.organizationId, entityId: q.entityId },
    }),
  ]);
  const valueMap: Record<string, string> = {};
  for (const v of values) valueMap[v.fieldId] = v.value;
  return ok({ fields, values: valueMap });
});

const updateSchema = z.object({
  entityType: z.enum(entityTypes),
  entityId: z.string().trim().min(1).max(64),
  values: z.record(z.string(), z.string()),
});

// PUT /api/settings/custom-field-values
// Upserts the provided field values for an entity.
export const PUT = apiHandler<Ctx>(async (req) => {
  const body = await parseBody(req, updateSchema);

  // Gate writes behind the relevant entity update permission.
  const permByEntity: Record<(typeof entityTypes)[number], Permission> = {
    contact: "contacts:update",
    company: "companies:update",
    lead: "leads:update",
    deal: "deals:update",
  };
  const user = await requireApiUserWith(permByEntity[body.entityType]);

  const fields = await db.customField.findMany({
    where: { organizationId: user.organizationId, entityType: body.entityType },
  });
  const fieldIds = new Set(fields.map((f) => f.id));

  const entries = Object.entries(body.values).filter(([fid, val]) => {
    if (!fieldIds.has(fid)) return false;
    return val !== "";
  });

  await db.$transaction(async (tx) => {
    for (const [fieldId, value] of entries) {
      await tx.customFieldValue.upsert({
        where: { fieldId_entityId: { fieldId, entityId: body.entityId } },
        create: {
          fieldId,
          entityId: body.entityId,
          value,
          organizationId: user.organizationId,
        },
        update: { value },
      });
    }
  });

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "CUSTOM_FIELD_VALUE_UPDATE",
    entityType: body.entityType,
    entityId: body.entityId,
    ipAddress: clientIp(req),
  });

  return ok({ updated: entries.length });
});

export const POST = PUT;