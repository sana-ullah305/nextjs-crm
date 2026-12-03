import { NextRequest } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
  ApiNotFoundError,
  clientIp,
} from "@/server/api";
import { requireApiUser, requireApiUserWith } from "@/server/rbac";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";

/**
 * Trash / restore API for soft-deleted records.
 *
 *   GET    /api/trash?type=company|contact|lead|deal|task|product|pricelist  — list soft-deleted rows
 *   POST   /api/trash  { type, id, action: "restore" | "hard_delete" }
 *
 * Permissions:
 *   - listing requires `contacts:read` (covers companies too);
 *   - restore requires `record:restore` (manager/admin);
 *   - hard_delete requires `record:hard_delete` (admin only) and is
 *     irreversible — related rows cascade via the schema's onDelete rules.
 */

const trashQuerySchema = z.object({
  type: z.enum(["company", "contact", "lead", "deal", "task", "product", "pricelist"]).default("company"),
});

const trashBodySchema = z.object({
  type: z.enum(["company", "contact", "lead", "deal", "task", "product", "pricelist"]),
  id: z.string().trim().min(1),
  action: z.enum(["restore", "hard_delete"]),
});

type TrashType = "company" | "contact" | "lead" | "deal" | "task" | "product" | "pricelist";

type TrashRow = {
  id: string;
  title: string;
  subtitle: string;
  deletedAt: Date | null;
  summary: string;
  owner: string | null;
};

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("contacts:read");
  const q = parseQuery(req, trashQuerySchema);
  return ok(await listTrash(q.type, user.organizationId));
});

async function listTrash(type: TrashType, organizationId: string): Promise<TrashRow[]> {
  if (type === "company") {
    const rows = await db.company.findMany({
      where: { organizationId, deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      take: 200,
      select: {
        id: true,
        name: true,
        domain: true,
        deletedAt: true,
        summary: true,
        owner: { select: { name: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.name,
      subtitle: r.domain,
      deletedAt: r.deletedAt,
      summary: r.summary,
      owner: r.owner?.name ?? null,
    }));
  }
  if (type === "contact") {
    const rows = await db.contact.findMany({
      where: { organizationId, deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      take: 200,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        deletedAt: true,
        summary: true,
        owner: { select: { name: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      title: `${r.firstName} ${r.lastName}`.trim() || r.email,
      subtitle: r.email,
      deletedAt: r.deletedAt,
      summary: r.summary,
      owner: r.owner?.name ?? null,
    }));
  }
  if (type === "lead") {
    const rows = await db.lead.findMany({
      where: { organizationId, deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      take: 200,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        deletedAt: true,
        summary: true,
        owner: { select: { name: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      title: `${r.firstName} ${r.lastName}`.trim() || r.email,
      subtitle: r.email,
      deletedAt: r.deletedAt,
      summary: r.summary,
      owner: r.owner?.name ?? null,
    }));
  }
  if (type === "deal") {
    const rows = await db.deal.findMany({
      where: { organizationId, deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      take: 200,
      select: {
        id: true,
        name: true,
        value: true,
        currency: true,
        deletedAt: true,
        summary: true,
        owner: { select: { name: true } },
        stage: { select: { name: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.name,
      subtitle: r.stage?.name ?? "—",
      deletedAt: r.deletedAt,
      summary: r.summary,
      owner: r.owner?.name ?? null,
    }));
  }
  if (type === "task") {
    const rows = await db.task.findMany({
      where: { organizationId, deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      take: 200,
      select: {
        id: true,
        title: true,
        type: true,
        status: true,
        deletedAt: true,
        description: true,
        assignedUser: { select: { name: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: `${r.type} / ${r.status}`,
      deletedAt: r.deletedAt,
      summary: r.description,
      owner: r.assignedUser?.name ?? null,
    }));
  }
  if (type === "product") {
    const rows = await db.product.findMany({
      where: { organizationId, deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
      take: 200,
      select: {
        id: true,
        name: true,
        sku: true,
        unitPrice: true,
        currency: true,
        isActive: true,
        deletedAt: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.name,
      subtitle: r.sku ?? "—",
      deletedAt: r.deletedAt,
      summary: `Price: ${r.unitPrice} ${r.currency}`,
      owner: null,
    }));
  }
  const rows = await db.priceList.findMany({
    where: { organizationId, deletedAt: { not: null } },
    orderBy: { deletedAt: "desc" },
    take: 200,
    select: {
      id: true,
      name: true,
      isDefault: true,
      deletedAt: true,
    },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.name,
    subtitle: r.isDefault ? "Default" : "Custom",
    deletedAt: r.deletedAt,
    summary: "",
    owner: null,
  }));
}

export const POST = apiHandler(async (req: NextRequest) => {
  const body = await parseBody(req, trashBodySchema);
  const user = await requireApiUser();

  if (body.action === "restore") {
    const actor = await requireApiUserWith("record:restore");
    return ok(await restoreRecord(body.type, body.id, actor));
  }
  const actor = await requireApiUserWith("record:hard_delete");
  return ok(await hardDeleteRecord(req, body.type, body.id, actor));
});

async function restoreRecord(
  type: TrashType,
  id: string,
  user: { id: string; organizationId: string }
) {
  const where = { id, organizationId: user.organizationId, deletedAt: { not: null } };
  const existing = await findExisting(type, where);
  if (!existing) throw new ApiNotFoundError("Deleted record not found");

  switch (type) {
    case "company":
      await db.company.update({ where: { id }, data: { deletedAt: null } });
      break;
    case "contact":
      await db.contact.update({ where: { id }, data: { deletedAt: null } });
      break;
    case "lead":
      await db.lead.update({ where: { id }, data: { deletedAt: null } });
      break;
    case "deal":
      await db.deal.update({ where: { id }, data: { deletedAt: null } });
      break;
    case "task":
      await db.task.update({ where: { id }, data: { deletedAt: null } });
      break;
    case "product":
      await db.product.update({ where: { id }, data: { deletedAt: null } });
      break;
    case "pricelist":
      await db.priceList.update({ where: { id }, data: { deletedAt: null } });
      break;
  }

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "RECORD_RESTORE",
    entityType: type,
    entityId: id,
  });
  return { restored: true, id };
}

async function hardDeleteRecord(
  req: NextRequest,
  type: TrashType,
  id: string,
  user: { id: string; organizationId: string }
) {
  const where = { id, organizationId: user.organizationId, deletedAt: { not: null } };
  const existing = await findExisting(type, where);
  if (!existing) throw new ApiNotFoundError("Deleted record not found");

  switch (type) {
    case "company":
      await db.company.delete({ where: { id } });
      break;
    case "contact":
      await db.contact.delete({ where: { id } });
      break;
    case "lead":
      await db.lead.delete({ where: { id } });
      break;
    case "deal":
      await db.deal.delete({ where: { id } });
      break;
    case "task":
      await db.task.delete({ where: { id } });
      break;
    case "product":
      await db.product.delete({ where: { id } });
      break;
    case "pricelist":
      await db.priceList.delete({ where: { id } });
      break;
  }

  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "RECORD_HARD_DELETE",
    entityType: type,
    entityId: id,
    ipAddress: clientIp(req),
  });
  return { deleted: true, id };
}

async function findExisting(
  type: TrashType,
  where: { id: string; organizationId: string; deletedAt: { not: null } }
): Promise<{ id: string } | null> {
  switch (type) {
    case "company":
      return db.company.findFirst({ where, select: { id: true } });
    case "contact":
      return db.contact.findFirst({ where, select: { id: true } });
    case "lead":
      return db.lead.findFirst({ where, select: { id: true } });
    case "deal":
      return db.deal.findFirst({ where, select: { id: true } });
    case "task":
      return db.task.findFirst({ where, select: { id: true } });
    case "product":
      return db.product.findFirst({ where, select: { id: true } });
    case "pricelist":
      return db.priceList.findFirst({ where, select: { id: true } });
  }
}
