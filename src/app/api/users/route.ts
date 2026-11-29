import { apiHandler, ok } from "@/server/api";
import { requireApiUser } from "@/server/rbac";
import { db } from "@/server/db";

export const GET = apiHandler(async (req) => {
  const user = await requireApiUser();
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const where: Record<string, unknown> = { organizationId: user.organizationId, isActive: true };
  if (q) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
    ];
  }
  const users = await db.user.findMany({
    where,
    orderBy: { name: "asc" },
    take: 20,
    select: { id: true, name: true, email: true, avatarColor: true, role: true },
  });
  return ok({ users });
});
