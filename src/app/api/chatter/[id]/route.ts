import { NextRequest } from "next/server";
import { apiHandler, ok } from "@/server/api";
import { requireApiUser } from "@/server/rbac";
import { db } from "@/server/db";

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = apiHandler<Ctx>(async (req, ctx) => {
  const user = await requireApiUser();
  const { id } = await ctx.params;
  await db.chatter.deleteMany({
    where: { id, organizationId: user.organizationId },
  });
  return ok({ ok: true });
});
