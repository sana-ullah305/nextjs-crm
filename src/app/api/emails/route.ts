import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  apiHandler,
  ok,
  parseBody,
  parseQuery,
} from "@/server/api";
import { requireApiUserWith } from "@/server/rbac";
import { emailSendSchema } from "@/lib/schemas";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { clientIp } from "@/server/api";

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.string().trim().max(30).optional(),
  sort: z.enum(["recent", "sentAt"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const GET = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("activities:read");
  const q = parseQuery(req, listQuerySchema);
  const where = {
    organizationId: user.organizationId,
    ...(q.status ? { status: q.status } : {}),
    ...(q.q
      ? {
          OR: [
            { subject: { contains: q.q } },
            { body: { contains: q.q } },
          ],
        }
      : {}),
  };
  const [total, emails] = await Promise.all([
    db.sentEmail.count({ where }),
    db.sentEmail.findMany({
      where,
      orderBy: q.sort === "recent" ? { createdAt: "desc" } : { sentAt: "desc" },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        contact: { select: { id: true, firstName: true, lastName: true } },
        user: { select: { id: true, name: true, avatarColor: true } },
      },
    }),
  ]);
  return ok({ emails, total, page: q.page, pageSize: q.pageSize });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const user = await requireApiUserWith("email:send");
  const body = await parseBody(req, emailSendSchema);
  const email = await db.sentEmail.create({
    data: {
      organizationId: user.organizationId,
      subject: body.subject,
      body: body.body,
      recipientEmail: body.to,
      recipientName: body.toName ?? "",
      contactId: body.contactId || null,
      leadId: body.leadId || null,
      dealId: body.dealId || null,
      templateId: body.templateId || null,
      userId: user.id,
      status: "QUEUED",
    },
  });
  await writeAudit({
    organizationId: user.organizationId,
    userId: user.id,
    action: "EMAIL_CREATE",
    entityType: "email",
    entityId: email.id,
    ipAddress: clientIp(req),
  });
  return ok(email, { status: 201 });
});
