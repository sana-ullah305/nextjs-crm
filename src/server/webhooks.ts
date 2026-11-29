import crypto from "node:crypto";
import { db } from "@/server/db";

export type WebhookPayload = Record<string, unknown>;

function getSigningSecret(): string {
  return process.env.WEBHOOK_SIGNING_SECRET ?? process.env.ENCRYPTION_KEY ?? "dev-secret";
}

export async function deliverWebhook(webhookId: string, payload: WebhookPayload): Promise<boolean> {
  const webhook = await db.webhook.findUnique({ where: { id: webhookId } });
  if (!webhook || !webhook.active) return false;

  const body = JSON.stringify(payload);
  const secret = getSigningSecret();
  const signature = crypto.createHmac("sha256", secret).update(body).digest("hex");

  try {
    const res = await fetch(webhook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Event": webhook.event,
        "X-Webhook-Signature": `sha256=${signature}`,
      },
      body,
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function dispatchEvent(organizationId: string, event: string, payload: WebhookPayload): Promise<void> {
  const webhooks = await db.webhook.findMany({
    where: { organizationId, event, active: true },
  });
  await Promise.all(webhooks.map((w) => deliverWebhook(w.id, { event, ...payload })));
}

export function registerWebhookHandlers(): Record<string, (payload: WebhookPayload) => Promise<void>> {
  const handlers: Record<string, (payload: WebhookPayload) => Promise<void>> = {};
  const events = ["lead_created", "lead_assigned", "lead_converted", "deal_stage_changed", "activity_completed", "task_completed"];
  for (const ev of events) {
    handlers[ev] = async (payload) => {
      const orgId = String(payload.organizationId ?? "");
      if (orgId) await dispatchEvent(orgId, ev, payload);
    };
  }
  return handlers;
}

export const webhookHandlers = registerWebhookHandlers();

export async function processWebhookQueue(): Promise<{ processed: number; succeeded: number; failed: number }> {
  const webhooks = await db.webhook.findMany({ where: { active: true } });
  let succeeded = 0;
  let failed = 0;
  for (const w of webhooks) {
    const ok = await deliverWebhook(w.id, { event: w.event, ping: true });
    if (ok) succeeded++;
    else failed++;
  }
  return { processed: webhooks.length, succeeded, failed };
}
