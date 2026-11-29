import { apiHandler, ok } from "@/server/api";
import { verifySchedulerSecret } from "@/server/scheduler-auth";
import { requireApiUserWith } from "@/server/rbac";
import { processWebhookQueue } from "@/server/webhooks";

export const POST = apiHandler(async (_req, _ctx, _user) => {
  const isScheduler = await verifySchedulerSecret();
  if (!isScheduler) {
    await requireApiUserWith("settings:manage");
  }
  const result = await processWebhookQueue();
  return ok(result);
}, { auth: "optional" });
