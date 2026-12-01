import { NextRequest } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith, hasPermission, teamMemberIds } from "@/server/rbac";
import { companyCreateSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  industry: z.string().trim().max(60).optional(),
  ownerId: z.string().trim().max(64).optional(),
  sort: z.enum(["recent", "name"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("companies:read");
  const q = parseQuery(req, listQuerySchema);
  const teamIds = hasPermission(user, "companies:read_all")
    ? undefined
    : await teamMemberIds(user);

  const visibilityClause = hasPermission(user, "companies:read_all")
    ? {}
    : { OR: [{ ownerId: { in: teamIds } }, { ownerId: null }] };

  const searchClause = q.q
    ? {
        OR: [
          { name: { contains: q.q } },
          { domain: { contains: q.q } },
          { industry: { contains: q.q } },
        ],
      }
    : {};

  const andClauses = [visibilityClause, searchClause].filter(
    (clause) => Object.keys(clause).length > 0
  );

  const where = {
    organizationId: user.organizationId,
    deletedAt: null,
    ...(q.industry ? { industry: q.industry } : {}),
    ...(q.ownerId ? { ownerId: q.ownerId } : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  };

  const [total, companies] = await Promise.all([
    db.company.count({ where }),
    db.company.findMany({
      where,
      orderBy: q.sort === "name" ? { name: "asc" } : { createdAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        owner: { select: { id: true, name: true, avatarColor: true } },
        _count: { select: { contacts: true, deals: true } },
      },
    }),
  ]);
  return ok({
    companies: companies.map((c) => ({ ...c, contactCount: c._count.contacts, dealCount: c._count.deals })),
    total,
    page: q.page,
    pageSize: q.pageSize,
  });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("companies:create");
  const body = await parseBody(req, companyCreateSchema);
  const company = await db.company.create({
    data: {
      organizationId: user.organizationId,
      name: body.name,
      domain: body.domain ?? "",
      industry: body.industry,
      size: body.size,
      phone: body.phone,
      website: body.website,
      address: body.address,
      city: body.city,
      state: body.state,
      country: body.country,
      ownerId: body.ownerId || user.id,
      summary: body.summary ?? "",
      category: body.category ?? "",
      notes: body.notes ?? "",
      parentId: body.parentId || null,
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "COMPANY_CREATE",
    entityType: "company",
    entityId: company.id,
    ipAddress: clientIp(req),
  });
  return ok(company, { status: 201 });
});
