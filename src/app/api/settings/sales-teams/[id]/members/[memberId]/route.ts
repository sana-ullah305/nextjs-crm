import { NextRequest } from "next/server";
import { apiHandler, ok, fail, parseBody, ApiNotFoundError } from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { teamMemberUpdateSchema } from "@/lib/schemas";

type Ctx = { params: Promise<{ id: string; memberId: string }> };

const userFields = {
  select: { id: true, name: true, email: true, role: true, avatarColor: true, isActive: true },
};

async function resolveIds(ctx: Ctx): Promise<{ teamId: string | null; memberId: string | null }> {
  const parts = (await ctx.params) as unknown as { id?: string; memberId?: string };
  const teamId = typeof parts.id === "string" && parts.id.length > 0 ? parts.id : null;
  const memberId = typeof parts.memberId === "string" && parts.memberId.length > 0 ? parts.memberId : null;
  return { teamId, memberId };
}

async function findMembership(organizationId: string, teamId: string, memberId: string) {
  return db.teamMember.findFirst({
    where: { id: memberId, teamId, team: { organizationId } },
    include: { team: { select: { organizationId: true } } },
  });
}

export const GET = apiHandler<Ctx>(async (_req, ctx) => {
  const user = await requireApiUserWith("salesTeams:read");
  const { teamId, memberId } = await resolveIds(ctx);
  if (!teamId || !memberId) {
    return fail(404, "NOT_FOUND", "Not found");
  }
  const membership = await findMembership(user.organizationId, teamId, memberId);
  if (!membership) throw new ApiNotFoundError("Team membership not found");
  return ok(membership);
});

export const PATCH = apiHandler<Ctx>(async (req, ctx) => {
  const user = await requireApiUserWith("salesTeams:manage");
  const { teamId, memberId } = await resolveIds(ctx);
  if (!teamId || !memberId) {
    return fail(404, "NOT_FOUND", "Not found");
  }
  const membership = await findMembership(user.organizationId, teamId, memberId);
  if (!membership) throw new ApiNotFoundError("Team membership not found");
  const body = await parseBody(req, teamMemberUpdateSchema);
  const updated = await db.teamMember.update({
    where: { id: memberId },
    data: { role: body.role },
    include: { user: userFields },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "TEAM_MEMBER_UPDATE",
    entityType: "teamMember",
    entityId: memberId,
    metadata: { teamId, role: body.role },
  });
  return ok(updated);
});

export const DELETE = apiHandler<Ctx>(async (_req, ctx) => {
  const user = await requireApiUserWith("salesTeams:manage");
  const { teamId, memberId } = await resolveIds(ctx);
  if (!teamId || !memberId) {
    return fail(404, "NOT_FOUND", "Not found");
  }
  const membership = await findMembership(user.organizationId, teamId, memberId);
  if (!membership) throw new ApiNotFoundError("Team membership not found");
  await db.teamMember.delete({ where: { id: memberId } });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "TEAM_MEMBER_REMOVE",
    entityType: "teamMember",
    entityId: memberId,
    metadata: { removedUserId: membership.userId, teamId },
  });
  return ok({ deleted: true });
});
