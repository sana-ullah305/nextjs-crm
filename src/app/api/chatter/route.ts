import { NextRequest } from "next/server";
import { z } from "zod";
import { apiHandler, ok, parseBody, parseQuery } from "@/server/api";
import { requireApiUser } from "@/server/rbac";
import { db } from "@/server/db";

const listQuerySchema = z.object({
  entityType: z.string().trim().min(1).max(64),
  entityId: z.string().trim().min(1).max(64),
});

const createSchema = z.object({
  entityType: z.string().trim().min(1).max(64),
  entityId: z.string().trim().min(1).max(64),
  content: z.string().trim().min(1).max(4000),
});

export const GET = apiHandler(async (req) => {
  const user = await requireApiUser();
  const q = parseQuery(req, listQuerySchema);
  const items = await db.chatter.findMany({
    where: {
      organizationId: user.organizationId,
      entityType: q.entityType,
      entityId: q.entityId,
    },
    orderBy: { createdAt: "asc" },
    include: { author: { select: { id: true, name: true, avatarColor: true } } },
  });
  return ok({ items });
});

export const POST = apiHandler(async (req) => {
  const user = await requireApiUser();
  const body = await parseBody(req, createSchema);

  // Parse @mentions (regex @username) and resolve to userIds via organizationId.
  const mentionNames = Array.from(
    new Set((body.content.match(/@([A-Za-z0-9_.-]+)/g) || []).map((m) => m.slice(1)))
  );
  const users = mentionNames.length
    ? await db.user.findMany({
        where: {
          organizationId: user.organizationId,
          OR: mentionNames.map((n) => ({ name: { equals: n, mode: "insensitive" } })),
        },
        select: { id: true, name: true },
      })
    : [];
  const mentionIds = users.map((u) => u.id);

  const chatter = await db.chatter.create({
    data: {
      organizationId: user.organizationId,
      entityType: body.entityType,
      entityId: body.entityId,
      authorId: user.id,
      content: body.content,
      mentions: JSON.stringify(mentionIds),
    },
    include: { author: { select: { id: true, name: true, avatarColor: true } } },
  });

  // Create Notification for each mention.
  if (mentionIds.length) {
    await db.notification.createMany({
      data: mentionIds
        .filter((id) => id !== user.id)
        .map((uid) => ({
          organizationId: user.organizationId,
          userId: uid,
          title: "You were mentioned in chatter",
          body: body.content.slice(0, 200),
          type: "MENTION",
          link: `/${body.entityType}/${body.entityId}`,
        })),
    });
  }

  return ok(chatter, { status: 201 });
});
