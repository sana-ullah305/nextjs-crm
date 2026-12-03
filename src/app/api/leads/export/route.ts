import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiHandler, parseQuery, clientIp } from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";

const exportQuerySchema = z.object({
  status: z.string().trim().max(20).optional(),
  sourceId: z.string().trim().max(64).optional(),
  assignedUserId: z.string().trim().max(64).optional(),
  q: z.string().trim().max(120).optional(),
});

function csvEscape(v: string): string {
  const cell = /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  return /^[=+\-@]/.test(cell) ? `'${cell}` : cell;
}

export const GET = apiHandler<Record<string, unknown>>(async (req: NextRequest) => {
  const user = await requireApiUserWith("leads:export");
  const q = parseQuery(req, exportQuerySchema);
  const where = {
    organizationId: user.organizationId,
    deletedAt: null,
    ...(q.status ? { status: q.status } : {}),
    ...(q.sourceId ? { sourceId: q.sourceId } : {}),
    ...(q.assignedUserId ? { assignedUserId: q.assignedUserId } : {}),
    ...(q.q
      ? {
          OR: [
            { firstName: { contains: q.q } },
            { lastName: { contains: q.q } },
            { email: { contains: q.q } },
            { companyName: { contains: q.q } },
          ],
        }
      : {}),
  };
  const leads = await db.lead.findMany({
    where,
    include: {
      source: { select: { name: true } },
      assignedUser: { select: { name: true } },
      company: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 10000,
  });
  const header =
    "First Name,Last Name,Email,Phone,Company,Source,Status,Score,Estimated Value,Assigned To,Expected Close,Follow Up";
  const rows = leads.map((l) =>
    [
      l.firstName,
      l.lastName,
      l.email,
      l.phone,
      l.companyName || l.company?.name || "",
      l.source?.name ?? "",
      l.status,
      String(l.score),
      String(l.estimatedValue),
      l.assignedUser?.name ?? "",
      l.expectedCloseDate ? l.expectedCloseDate.toISOString().slice(0, 10) : "",
      l.followUpAt ? l.followUpAt.toISOString().slice(0, 10) : "",
    ]
      .map((x) => csvEscape(String(x ?? "")))
      .join(",")
  );
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "LEAD_EXPORT",
    ipAddress: clientIp(req),
    metadata: { count: leads.length },
  });
  return new NextResponse([header, ...rows].join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${Date.now()}.csv"`,
    },
  });
});