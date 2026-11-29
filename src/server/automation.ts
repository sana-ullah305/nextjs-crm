import { db } from "@/server/db";

/**
 * Automation rules engine.
 *
 * Active AutomationRule rows are matched against a triggering event. When a
 * rule's condition evaluates to true, its action is executed. Execution is
 * intentionally simple and dependency-free: no background job processor —
 * rules are evaluated inline from route handlers (and from the reminders
 * scheduler for time-based triggers such as TASK_OVERDUE).
 *
 * A single failing rule never blocks other rules or the request that
 * triggered them; errors are logged and returned in the result.
 */

export const AUTOMATION_TRIGGERS = [
  "LEAD_CREATED",
  "LEAD_ASSIGNED",
  "LEAD_CONVERTED",
  "DEAL_STAGE_CHANGED",
  "ACTIVITY_COMPLETED",
  "TASK_OVERDUE",
] as const;

export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];

export const AUTOMATION_ACTION_TYPES = [
  "CREATE_NOTIFICATION",
  "CREATE_TASK",
  "ADD_TAG",
  "UPDATE_LEAD_STATUS",
  "SEND_EMAIL",
] as const;

export type AutomationActionType = (typeof AUTOMATION_ACTION_TYPES)[number];

export type ConditionOperator =
  | "equals"
  | "notEquals"
  | "contains"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "isSet"
  | "isNotSet";

export interface RuleCondition {
  field: string; // dotted path into event.entities, e.g. "lead.status"
  operator: ConditionOperator;
  value: unknown;
}

export interface RuleAction {
  type: string;
  params: Record<string, unknown>;
}

export interface AutomationEvent {
  organizationId: string;
  userId?: string;
  trigger: AutomationTrigger;
  entities: Record<string, unknown>; // current snapshot, keyed by entity name (lead, deal, task, ...)
  previous?: Record<string, unknown>;
}

export type AutomationResult = {
  evaluated: number;
  matched: number;
  executed: number;
  errors: string[];
};

function getByPath(obj: unknown, path: string): unknown {
  let current: unknown = obj;
  for (const part of String(path).split(".")) {
    if (current === null || current === undefined || typeof current !== "object") {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

function compare(operator: ConditionOperator, actual: unknown, expected: unknown): boolean {
  switch (operator) {
    case "isSet":
      return actual !== undefined && actual !== null;
    case "isNotSet":
      return actual === undefined || actual === null;
    case "equals":
      return String(actual) === String(expected);
    case "notEquals":
      return String(actual) !== String(expected);
    case "contains":
      return typeof actual === "string" && typeof expected === "string" && actual.includes(expected);
    case "gt":
      return Number(actual) > Number(expected);
    case "gte":
      return Number(actual) >= Number(expected);
    case "lt":
      return Number(actual) < Number(expected);
    case "lte":
      return Number(actual) <= Number(expected);
    default:
      return false;
  }
}

/**
 * Evaluate a single rule condition against an event.
 * Exported so it can be unit-tested without touching the database.
 */
export function evaluateCondition(condition: RuleCondition, event: AutomationEvent): boolean {
  const actual = getByPath(event.entities, condition.field);
  return compare(condition.operator, actual, condition.value);
}

function asRuleCondition(value: unknown): RuleCondition | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.field !== "string" || !raw.field.trim()) return null;
  return {
    field: raw.field,
    operator: typeof raw.operator === "string" ? (raw.operator as ConditionOperator) : "equals",
    value: raw.value,
  };
}

function asRuleAction(value: unknown): RuleAction | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.type !== "string") return null;
  return { type: raw.type, params: typeof raw.params === "object" && raw.params !== null && !Array.isArray(raw.params) ? (raw.params as Record<string, unknown>) : {} };
}

async function createNotification(action: RuleAction, event: AutomationEvent): Promise<void> {
  if (!event.userId) return;
  const title = String(action.params.title ?? "Automation rule triggered");
  const body = String(action.params.body ?? "");
  const type = String(action.params.type ?? "INFO");
  const link = typeof action.params.link === "string" ? action.params.link : undefined;
  await db.notification.create({
    data: {
      organizationId: event.organizationId,
      userId: event.userId,
      title,
      body,
      type,
      ...(link ? { link } : {}),
    },
  });
}

async function createTask(action: RuleAction, event: AutomationEvent): Promise<void> {
  if (!event.userId) return;
  const title = String(action.params.title ?? "Automation task");
  const dueInHours = Number(action.params.dueInHours || 0);
  const dueAt = dueInHours > 0 ? new Date(Date.now() + dueInHours * 60 * 60 * 1000) : null;
  await db.task.create({
    data: {
      organizationId: event.organizationId,
      title,
      description: typeof action.params.description === "string" ? action.params.description : "",
      type: typeof action.params.type === "string" ? action.params.type : "TODO",
      priority: typeof action.params.priority === "string" ? action.params.priority : "MEDIUM",
      ...(dueAt ? { dueAt } : {}),
      createdById: event.userId,
      assignedUserId: event.userId,
    },
  });
}

async function addTag(action: RuleAction, event: AutomationEvent): Promise<void> {
  const tagName = String(action.params.tagName ?? "").trim();
  const contactId = typeof action.params.contactId === "string" ? action.params.contactId : null;
  if (!tagName || !contactId) return;
  let tag = await db.tag.findFirst({ where: { organizationId: event.organizationId, name: tagName } });
  if (!tag) {
    tag = await db.tag.create({ data: { organizationId: event.organizationId, name: tagName } });
  }
  await db.contact.update({
    where: { id: contactId },
    data: { tags: { connect: [{ id: tag.id }] } },
  });
}

async function updateLeadStatus(action: RuleAction, event: AutomationEvent): Promise<void> {
  const leadId =
    typeof action.params.leadId === "string"
      ? action.params.leadId
      : typeof event.entities.lead === "object" && event.entities.lead !== null && "id" in (event.entities.lead as Record<string, unknown>)
        ? String((event.entities.lead as Record<string, unknown>).id)
        : null;
  const status = typeof action.params.status === "string" ? action.params.status : null;
  if (!leadId || !status) return;
  await db.lead.update({ where: { id: leadId }, data: { status } });
}

async function sendEmailAction(action: RuleAction, event: AutomationEvent): Promise<void> {
  // Best-effort secondary channel: never fail a rule execution because of SMTP.
  const { sendEmail } = await import("@/server/mailer");
  const userId = event.userId;
  if (!userId) return;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, role: true, avatarColor: true },
  });
  if (!user) return;
  const to = typeof action.params.to === "string" ? action.params.to : user.email;
  if (!to) return;
  void sendEmail({
    user: {
      id: user.id,
      organizationId: event.organizationId,
      email: user.email,
      name: user.name,
      role: user.role,
      avatarColor: user.avatarColor,
      title: "",
    },
    to: { email: to, name: user.name },
    subject: String(action.params.subject ?? "Automation notification"),
    body: String(action.params.body ?? ""),
    leadId: null,
    contactId: null,
    dealId: null,
  }).catch((err) => {
    console.error("Automation SEND_EMAIL action failed", err);
  });
}

async function executeAction(action: RuleAction, event: AutomationEvent): Promise<void> {
  switch (action.type) {
    case "CREATE_NOTIFICATION":
      await createNotification(action, event);
      break;
    case "CREATE_TASK":
      await createTask(action, event);
      break;
    case "ADD_TAG":
      await addTag(action, event);
      break;
    case "UPDATE_LEAD_STATUS":
      await updateLeadStatus(action, event);
      break;
    case "SEND_EMAIL":
      await sendEmailAction(action, event);
      break;
    default:
      throw new Error(`Unknown action type: ${action.type}`);
  }
}

/**
 * Evaluate every active rule for the organization/trigger and execute the
 * actions of the matching rules.
 */
export async function executeAutomationRules(event: AutomationEvent): Promise<AutomationResult> {
  const rules = await db.automationRule.findMany({
    where: { organizationId: event.organizationId, trigger: event.trigger, active: true },
    orderBy: { createdAt: "asc" },
  });

  let matched = 0;
  let executed = 0;
  const errors: string[] = [];

  for (const rule of rules) {
    const condition = asRuleCondition(rule.condition);
    if (!condition) continue;
    if (!evaluateCondition(condition, event)) continue;

    matched++;
    const action = asRuleAction(rule.action);
    if (!action) {
      errors.push(`Rule "${rule.name}": invalid action`);
      continue;
    }
    try {
      await executeAction(action, event);
      executed++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`Rule "${rule.name}": ${message}`);
      console.error(`Automation rule ${rule.id} failed:`, err);
    }
  }

  return { evaluated: rules.length, matched, executed, errors };
}

/**
 * Time-based trigger: evaluate TASK_OVERDUE rules for every overdue task.
 * Intended to be invoked from the reminders scheduler
 * (POST /api/reminders/run) on a fixed interval.
 */
export async function runOverdueTaskAutomation(now: Date = new Date()): Promise<{
  organizations: number;
  tasks: number;
  executed: number;
  errors: string[];
}> {
  const orgs = await db.organization.findMany({ select: { id: true } });
  let tasks = 0;
  let executed = 0;
  const errors: string[] = [];

  for (const org of orgs) {
    const overdue = await db.task.findMany({
      where: {
        organizationId: org.id,
        status: { not: "COMPLETED" },
        dueAt: { lt: now },
      },
      select: { id: true, title: true, status: true, type: true, priority: true, dueAt: true },
      take: 200,
    });
    tasks += overdue.length;
    for (const task of overdue) {
      const result = await executeAutomationRules({
        organizationId: org.id,
        trigger: "TASK_OVERDUE",
        entities: { task },
      });
      executed += result.executed;
      errors.push(...result.errors);
    }
  }

  return { organizations: orgs.length, tasks, executed, errors };
}
