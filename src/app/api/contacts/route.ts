import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith, hasPermission, teamMemberIds } from "@/server/rbac";
import { contactCreateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.string().trim().max(30).optional(),
  companyId: z.string().trim().max(64).optional(),
  ownerId: z.string().trim().max(64).optional(),
  sort: z.enum(["recent", "name", "lastContacted"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

async function resolveTags(organizationId: string, tagNames: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of tagNames) {
    const tag = await db.tag.upsert({
      where: { organizationId_name: { organizationId, name } },
      create: { organizationId, name },
      update: {},
    });
    ids.push(tag.id);
  }
  return ids;
}

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("contacts:read");
  const q = parseQuery(req, listQuerySchema);
  const teamIds = hasPermission(user, "contacts:read_all")
    ? undefined
    : await teamMemberIds(user);

  const visibilityClause = hasPermission(user, "contacts:read_all")
    ? {}
    : { OR: [{ ownerId: { in: teamIds } }, { ownerId: null }] };

  const searchClause = q.q
    ? {
        OR: [
          { firstName: { contains: q.q } },
          { lastName: { contains: q.q } },
          { email: { contains: q.q } },
          { phone: { contains: q.q } },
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
    ...(q.companyId ? { companyId: q.companyId } : {}),
    ...(q.ownerId ? { ownerId: q.ownerId } : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  };

  const [total, contacts] = await Promise.all([
    db.contact.count({ where }),
    db.contact.findMany({
      where,
      orderBy:
        q.sort === "name"
          ? { lastName: "asc" }
          : q.sort === "lastContacted"
            ? [{ lastContactedAt: "desc" }, { createdAt: "desc" }]
            : { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        company: { select: { id: true, name: true } },
        owner: { select: { id: true, name: true, avatarColor: true } },
        tags: true,
      },
    }),
  ]);
  return ok({ contacts, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("contacts:create");
  const body = await parseBody(req, contactCreateSchema);
  const tagIds = await resolveTags(user.organizationId, body.tags ?? []);
  const contact = await db.contact.create({
    data: {
      organizationId: user.organizationId,
      firstName: body.firstName,
      lastName: body.lastName,
      email: body.email ?? "",
      phone: body.phone,
      mobile: body.mobile ?? "",
      title: body.title,
      companyId: body.companyId || null,
      ownerId: body.ownerId || user.id,
      status: body.status,
      address: body.address,
      city: body.city,
      state: body.state,
      country: body.country,
      category: body.category ?? "",
      tags: { connect: tagIds.map((id) => ({ id })) },
    },
    include: { tags: true },
  });
  await db.activity.create({
    data: {
      organizationId: user.organizationId,
      type: "CREATED",
      title: `Contact created: ${contact.firstName} ${contact.lastName}`,
      contactId: contact.id,
      userId: user.id,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "CONTACT_CREATE",
    entityType: "contact",
    entityId: contact.id,
    ipAddress: clientIp(req),
  });
  return ok(contact, { status: 201 });
});
