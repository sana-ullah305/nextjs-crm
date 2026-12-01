import { z } from "zod";

export const ROLES = ["ADMIN", "MANAGER", "SALES_REP"] as const;
export const CONTACT_STATUSES = ["LEAD", "ACTIVE", "CUSTOMER", "INACTIVE", "CHURNED"] as const;
export const LEAD_STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "UNQUALIFIED", "CONVERTED"] as const;
export const TASK_TYPES = ["CALL", "MEETING", "FOLLOW_UP", "EMAIL", "TODO"] as const;
export const TASK_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "SKIPPED"] as const;
export const ACTIVITY_TYPES = [
  "CALL",
  "EMAIL",
  "MEETING",
  "NOTE",
  "CREATED",
  "UPDATED",
  "STAGE_CHANGE",
  "DEAL_WON",
  "DEAL_LOST",
  "CONVERTED",
  "TASK_COMPLETED",
] as const;
export const STAGE_TYPES = ["OPEN", "WON", "LOST"] as const;
export const DEAL_STATUSES = ["OPEN", "WON", "LOST"] as const;
export const CUSTOM_FIELD_TYPES = ["TEXT", "NUMBER", "DATE", "BOOLEAN", "SELECT"] as const;
export const MEETING_STATUSES = ["SCHEDULED", "COMPLETED", "CANCELLED"] as const;
export const MEETING_ATTENDEE_STATUSES = ["INVITED", "ACCEPTED", "DECLINED", "ATTENDED"] as const;
export const CALL_DIRECTIONS = ["INBOUND", "OUTBOUND"] as const;

// Automation rules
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

export const AUTOMATION_CONDITION_OPERATORS = [
  "equals",
  "notEquals",
  "contains",
  "gt",
  "gte",
  "lt",
  "lte",
  "isSet",
  "isNotSet",
] as const;

export const automationRuleCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  trigger: z.enum(AUTOMATION_TRIGGERS),
  condition: z.object({
    field: z.string().trim().min(1, "Field is required").max(100),
    operator: z.enum(AUTOMATION_CONDITION_OPERATORS),
    value: z.unknown(),
  }),
  action: z.object({
    type: z.enum(AUTOMATION_ACTION_TYPES),
    params: z.record(z.string(), z.unknown()).default({}),
  }),
  active: z.boolean().default(true),
});

export const automationRuleUpdateSchema = automationRuleCreateSchema.partial();

const emptyToUndefined = (v: string | null | undefined) =>
  (v === null || v === "" || v === undefined ? undefined : v);

const trimToDefault = (v: string | undefined) => (v === undefined ? "" : v.trim());
const optionalTrimmed = z
  .string()
  .optional()
  .transform(trimToDefault);

const email = z.string().trim().toLowerCase().email("Invalid email address");
const phone = z
  .string()
  .trim()
  .max(40)
  .regex(/^[+()\-.\s\d]*$/, "Invalid phone number")
  .optional()
  .transform(emptyToUndefined)
  .transform((v) => v ?? "");

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Password is required").max(200),
});

export const userCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(200),
  role: z.enum(ROLES),
  title: optionalTrimmed,
  phone,
  avatarColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export const userUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  title: optionalTrimmed,
  phone,
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8).max(200).optional(),
});

export const contactCreateSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  email: email.optional(),
  phone,
  mobile: phone,
  title: optionalTrimmed,
  companyId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  ownerId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  status: z.enum(CONTACT_STATUSES).default("ACTIVE"),
  address: optionalTrimmed,
  city: optionalTrimmed,
  state: optionalTrimmed,
  country: optionalTrimmed,
  tags: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  category: optionalTrimmed,
});

export const contactUpdateSchema = contactCreateSchema.partial();

export const companyCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(150),
  domain: z
    .string()
    .trim()
    .max(150)
    .optional()
    .transform((v) => (v ?? "").trim()),
  industry: optionalTrimmed,
  size: optionalTrimmed,
  phone,
  website: optionalTrimmed,
  address: optionalTrimmed,
  city: optionalTrimmed,
  state: optionalTrimmed,
  country: optionalTrimmed,
  ownerId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  summary: z.string().max(5000).optional(),
  category: optionalTrimmed,
  notes: z.string().max(5000).optional(),
  parentId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
});

export const companyUpdateSchema = companyCreateSchema.partial();

export const leadCreateSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  email: email,
  phone,
  companyName: optionalTrimmed,
  sourceId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  status: z.enum(LEAD_STATUSES).default("NEW"),
  estimatedValue: z.coerce.number().min(0).max(100_000_000).default(0),
  expectedCloseDate: z.string().trim().optional().nullable().transform(emptyToUndefined),
  followUpAt: z.string().trim().optional().nullable().transform(emptyToUndefined),
  notes: z.string().max(5000).optional().default(""),
  assignedUserId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
});

export const leadUpdateSchema = leadCreateSchema.partial();

// Public lead-capture payload for API-key callers. Strictly flat and
// allow-listed: no owner, assignment, status, or other internal fields are
// accepted (mass-assignment guard).
export const leadCaptureSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  email,
  phone,
  companyName: optionalTrimmed,
  source: z.string().trim().min(1).max(60).optional(),
});

export const apiKeyCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
});

// Sequence steps: a single omitted position defaults to its array index at
// insert time, but the route's unique-position guard maps every omitted
// position to a shared sentinel — so a payload with two or more omitted
// positions is 400-rejected. Send explicit positions (the UI always does).
export const sequenceStepSchema = z.object({
  position: z.coerce.number().int().min(0).max(14).optional(),
  delayHours: z.coerce.number().int().min(0).max(24 * 365).default(24),
  subjectTemplate: z.string().trim().min(1, "Subject template is required").max(200),
  bodyTemplate: z.string().trim().min(1, "Body template is required").max(20000),
});

export const sequenceCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  description: z.string().trim().max(2000).default(""),
  steps: z.array(sequenceStepSchema).min(1, "A sequence needs at least one step").max(15),
});

export const sequenceUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  isActive: z.boolean().optional(),
});

export const sequenceStepsReplaceSchema = z.object({
  steps: z.array(sequenceStepSchema).min(1).max(15),
});

// Exactly one of contactId / leadId, enforced at route level via refine.
export const sequenceEnrollSchema = z
  .object({
    contactId: z.string().trim().min(1).max(64).optional(),
    leadId: z.string().trim().min(1).max(64).optional(),
  })
  .refine((v) => Boolean(v.contactId) !== Boolean(v.leadId), {
    message: "Provide exactly one of contactId or leadId",
  });

export const leadConvertSchema = z.object({
  createDeal: z.boolean().default(true),
  dealName: z.string().trim().max(150).optional(),
  dealValue: z.coerce.number().min(0).optional(),
  pipelineId: z.string().trim().max(64).optional(),
  expectedCloseDate: z.string().trim().optional().nullable().transform(emptyToUndefined),
});

export const dealCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(150),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  companyId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  stageId: z.string().trim().min(1, "Stage is required").max(64),
  ownerId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  sourceId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  value: z.coerce.number().min(0).max(100_000_000).default(0),
  expectedCloseDate: z.string().trim().optional().nullable().transform(emptyToUndefined),
  nextStep: optionalTrimmed,
  notes: z.string().max(5000).optional().default(""),
  tags: z.array(z.string().trim().max(32)).max(20).optional().default([]),
  teamId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
});

export const dealUpdateSchema = dealCreateSchema.partial().extend({
  status: z.enum(DEAL_STATUSES).optional(),
  currency: z.string().trim().length(3).optional(),
  probability: z.coerce.number().min(0).max(100).optional(),
  lostReason: z.string().max(500).optional(),
  lostReasonId: z.string().trim().max(64).optional(),
  value: z.coerce.number().min(0).max(100_000_000).optional(),
});

export const stageMoveSchema = z.object({
  stageId: z.string().trim().min(1).max(64),
  position: z.coerce.number().int().min(0).optional(),
  lostReasonId: z.string().trim().max(64).optional(),
});

export const taskCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  description: z.string().max(5000).optional().default(""),
  type: z.enum(TASK_TYPES).default("TODO"),
  priority: z.enum(TASK_PRIORITIES).default("MEDIUM"),
  dueAt: z.string().trim().optional().nullable().transform(emptyToUndefined),
  reminderAt: z.string().trim().optional().nullable().transform(emptyToUndefined),
  recurInterval: z.enum(["daily", "weekly", "monthly"]).optional().nullable().transform(emptyToUndefined),
  recurUntil: z.string().trim().optional().nullable().transform(emptyToUndefined),
  relatedType: z.enum(["contact", "company", "lead", "deal"]).optional().nullable().transform(emptyToUndefined),
  relatedId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  assignedUserId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
});

export const taskUpdateSchema = taskCreateSchema.partial().extend({
  status: z.enum(TASK_STATUSES).optional(),
  completedAt: z.string().trim().nullable().optional(),
});

export const activityCreateSchema = z.object({
  type: z.enum(ACTIVITY_TYPES),
  customType: z.string().trim().max(60).optional().nullable().transform(emptyToUndefined),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).optional().default(""),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  companyId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  dealId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  leadId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  durationMinutes: z.coerce.number().int().min(0).max(24 * 60).optional(),
  occurredAt: z.string().trim().optional().nullable().transform(emptyToUndefined),
});

export const noteCreateSchema = z.object({
  body: z.string().trim().min(1, "Note cannot be empty").max(5000),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  companyId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  dealId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  leadId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
});

export const tagCreateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#6366f1"),
});

export const leadSourceCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: optionalTrimmed,
});

export const pipelineCreateSchema = z.object({
  name: z.string().trim().min(1).max(100),
  stages: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        probability: z.coerce.number().int().min(0).max(100).default(0),
        type: z.enum(STAGE_TYPES).default("OPEN"),
      })
    )
    .min(1)
    .max(15)
    .default([]),
});

export const stageCreateSchema = z.object({
  pipelineId: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(80),
  position: z.coerce.number().int().min(0).default(0),
  probability: z.coerce.number().int().min(0).max(100).default(0),
  type: z.enum(STAGE_TYPES).default("OPEN"),
});

export const stageUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  position: z.coerce.number().int().min(0).optional(),
  probability: z.coerce.number().int().min(0).max(100).optional(),
  type: z.enum(STAGE_TYPES).optional(),
});

export const stageReorderSchema = z.object({
  stageIds: z.array(z.string().trim().min(1).max(64)).min(1),
});

export const emailTemplateCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  subject: z.string().trim().min(1).max(200),
  body: z.string().min(1).max(20000),
  category: z.string().trim().max(60).default("GENERAL"),
});

export const customFieldCreateSchema = z.object({
  entityType: z.enum(["contact", "company", "lead", "deal"]),
  name: z.string().trim().min(1).max(80),
  dataType: z.enum(CUSTOM_FIELD_TYPES).default("TEXT"),
  options: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  isRequired: z.boolean().default(false),
});

export const organizationUpdateSchema = z.object({
  name: z.string().trim().min(1).max(150).optional(),
  industry: optionalTrimmed,
  website: optionalTrimmed,
  phone,
  address: optionalTrimmed,
  currency: z.string().trim().length(3).optional(),
});

export const notificationSettingsSchema = z.object({
  notificationsEnabled: z.boolean().optional(),
});

export const emailSendSchema = z.object({
  to: z.string().trim().toLowerCase().email("Invalid recipient email"),
  toName: z.string().trim().max(120).optional(),
  subject: z.string().trim().min(1, "Subject is required").max(200),
  body: z.string().trim().min(1, "Body is required").max(50000),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  leadId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  dealId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  templateId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
});

export const emailSettingsSchema = z.object({
  smtpHost: z.string().trim().max(255).optional(),
  smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
  smtpUser: z.string().trim().max(255).optional(),
  smtpPassword: z.string().optional(),
  fromAddress: z.string().trim().max(255).refine((v) => !v || /.+@.+\..+/.test(v), "Invalid from address").optional(),
  notificationsEnabled: z.boolean().optional(),
});

export const TEAM_ROLES = ["MEMBER", "LEAD"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export const teamCreateSchema = z.object({
  name: z.string().trim().min(1, "Team name is required").max(100),
  description: z.string().trim().max(1000).optional().transform((v) => v ?? ""),
});

export const teamUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(1000).optional(),
});

export const teamMemberAddSchema = z.object({
  userId: z.string().trim().min(1, "User is required").max(64),
  role: z.enum(TEAM_ROLES).default("MEMBER"),
});

export const teamMemberUpdateSchema = z.object({
  role: z.enum(TEAM_ROLES),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().min(2, "Search term must be at least 2 characters").max(120),
  limit: z.coerce.number().int().min(1).max(10).default(5),
});

export const contactImportSchema = z.object({
  contacts: z
    .array(
      z.object({
        firstName: z.string().trim().max(80),
        lastName: z.string().trim().max(80).default(""),
        email: z.string().trim().max(200).default(""),
        phone: z.string().trim().max(40).default(""),
        title: z.string().trim().max(100).default(""),
        company: z.string().trim().max(150).default(""),
      })
    )
    .min(1, "No contacts in file")
    .max(500, "Import limited to 500 contacts per batch"),
});


export const QUOTATION_STATUSES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"] as const;
export const SALES_ORDER_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED", "CANCELLED"] as const;
export const INVOICE_STATUSES = ["DRAFT", "PENDING", "PAID", "OVERDUE"] as const;

export const quotationLineItemCreateSchema = z.object({
  productId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  name: z.string().trim().min(1, "Name is required").max(200),
  description: z.string().max(5000).optional().default(""),
  quantity: z.coerce.number().min(0.0001).max(1_000_000).default(1),
  unitPrice: z.coerce.number().min(0).max(100_000_000),
  total: z.coerce.number().min(0).max(100_000_000),
});

export const quotationLineItemsReplaceSchema = z.object({
  items: z.array(quotationLineItemCreateSchema).max(100),
});

export const quotationCreateSchema = z.object({
  quotationNumber: z.string().trim().min(1, "Quotation number is required").max(64),
  dealId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  companyId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  status: z.enum(QUOTATION_STATUSES).default("DRAFT"),
  validUntil: z.string().trim().optional().nullable().transform(emptyToUndefined),
  subtotal: z.coerce.number().min(0).max(100_000_000).default(0),
  tax: z.coerce.number().min(0).max(100_000_000).default(0),
  taxRate: z.coerce.number().min(0).max(100).default(10),
  total: z.coerce.number().min(0).max(100_000_000).default(0),
  notes: z.string().max(5000).optional().default(""),
  lineItems: z.array(quotationLineItemCreateSchema).max(100).default([]),
});

export const quotationUpdateSchema = z.object({
  quotationNumber: z.string().trim().max(64).optional(),
  dealId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  companyId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  status: z.enum(QUOTATION_STATUSES).optional(),
  validUntil: z.string().trim().optional().nullable().transform(emptyToUndefined),
  subtotal: z.coerce.number().min(0).max(100_000_000).optional(),
  tax: z.coerce.number().min(0).max(100_000_000).optional(),
  taxRate: z.coerce.number().min(0).max(100).default(10),
  total: z.coerce.number().min(0).max(100_000_000).optional(),
  notes: z.string().max(5000).optional(),
  lineItems: z.array(quotationLineItemCreateSchema).max(100).optional(),
});

export const salesOrderLineItemCreateSchema = z.object({
  productId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  name: z.string().trim().min(1, "Name is required").max(200),
  description: z.string().max(5000).optional().default(""),
  quantity: z.coerce.number().min(0.0001).max(1_000_000).default(1),
  unitPrice: z.coerce.number().min(0).max(100_000_000),
  total: z.coerce.number().min(0).max(100_000_000),
});

export const salesOrderLineItemsReplaceSchema = z.object({
  items: z.array(salesOrderLineItemCreateSchema).max(100),
});

export const salesOrderCreateSchema = z.object({
  orderNumber: z.string().trim().min(1, "Order number is required").max(64),
  quotationId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  dealId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  companyId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  status: z.enum(SALES_ORDER_STATUSES).default("PENDING"),
  invoiceStatus: z.enum(INVOICE_STATUSES).default("DRAFT"),
  orderDate: z.string().trim().optional().nullable().transform(emptyToUndefined),
  subtotal: z.coerce.number().min(0).max(100_000_000).default(0),
  tax: z.coerce.number().min(0).max(100_000_000).default(0),
  taxRate: z.coerce.number().min(0).max(100).default(10),
  total: z.coerce.number().min(0).max(100_000_000).default(0),
  shippingAddress: z.string().max(2000).optional().default(""),
  notes: z.string().max(5000).optional().default(""),
  lineItems: z.array(salesOrderLineItemCreateSchema).max(100).default([]),
});

export const salesOrderUpdateSchema = z.object({
  orderNumber: z.string().trim().max(64).optional(),
  quotationId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  dealId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  companyId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  status: z.enum(SALES_ORDER_STATUSES).optional(),
  invoiceStatus: z.enum(INVOICE_STATUSES).optional(),
  orderDate: z.string().trim().optional().nullable().transform(emptyToUndefined),
  subtotal: z.coerce.number().min(0).max(100_000_000).optional(),
  tax: z.coerce.number().min(0).max(100_000_000).optional(),
  taxRate: z.coerce.number().min(0).max(100).default(10),
  total: z.coerce.number().min(0).max(100_000_000).optional(),
  shippingAddress: z.string().max(2000).optional(),
  notes: z.string().max(5000).optional(),
  lineItems: z.array(salesOrderLineItemCreateSchema).max(100).optional(),
});
export const meetingCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  description: z.string().max(5000).optional().default(""),
  startTime: z.string().trim().min(1, "Start time is required"),
  endTime: z.string().trim().optional().nullable().transform(emptyToUndefined),
  location: optionalTrimmed,
  meetingUrl: optionalTrimmed,
  status: z.enum(MEETING_STATUSES).default("SCHEDULED"),
  outcome: optionalTrimmed,
  recordingUrl: optionalTrimmed,
  attendeeUserIds: z.array(z.string().trim().max(64)).max(50).optional().default([]),
  attendeeContactIds: z.array(z.string().trim().max(64)).max(50).optional().default([]),
});

export const meetingUpdateSchema = meetingCreateSchema.partial();

export const meetingAttendeeCreateSchema = z.object({
  userId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  status: z.enum(MEETING_ATTENDEE_STATUSES).default("INVITED"),
});

export const meetingAttendeeUpdateSchema = z.object({
  status: z.enum(MEETING_ATTENDEE_STATUSES).optional(),
});

export const callCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  leadId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  dealId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  direction: z.enum(CALL_DIRECTIONS).default("OUTBOUND"),
  duration: z.coerce.number().int().min(0).max(24 * 60 * 60).default(0),
  outcome: optionalTrimmed,
  recordingUrl: optionalTrimmed,
  notes: z.string().max(5000).optional().default(""),
  calledAt: z.string().trim().optional().nullable().transform(emptyToUndefined),
});

export const callUpdateSchema = callCreateSchema.partial();

export type LoginInput = z.infer<typeof loginSchema>;
export type ContactCreateInput = z.infer<typeof contactCreateSchema>;
export type LeadCreateInput = z.infer<typeof leadCreateSchema>;
export type LeadCaptureInput = z.infer<typeof leadCaptureSchema>;
export type DealCreateInput = z.infer<typeof dealCreateSchema>;
export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export type ActivityCreateInput = z.infer<typeof activityCreateSchema>;
export type EmailSendInput = z.infer<typeof emailSendSchema>;
export type EmailSettingsInput = z.infer<typeof emailSettingsSchema>;
export type StageCreateInput = z.infer<typeof stageCreateSchema>;
export type StageUpdateInput = z.infer<typeof stageUpdateSchema>;

export const productCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(150),
  description: z.string().max(5000).optional().default(""),
  sku: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  unitPrice: z.coerce.number().min(0).max(100_000_000),
  currency: z.string().trim().length(3).default("USD"),
  isActive: z.boolean().default(true),
});

export const productUpdateSchema = productCreateSchema.partial();

export const priceListCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  description: z.string().max(2000).optional().default(""),
  isDefault: z.boolean().default(false),
});

export const priceListUpdateSchema = priceListCreateSchema.partial();

export const priceListItemCreateSchema = z.object({
  productId: z.string().trim().min(1).max(64),
  price: z.coerce.number().min(0).max(100_000_000),
  currency: z.string().trim().length(3).default("USD"),
});

export const priceListItemsReplaceSchema = z.object({
  items: z.array(priceListItemCreateSchema).max(200),
});

export const dealLineItemCreateSchema = z.object({
  productId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  name: z.string().trim().min(1, "Name is required").max(200),
  description: z.string().max(5000).optional().default(""),
  quantity: z.coerce.number().min(0.0001).max(1_000_000).default(1),
  unitPrice: z.coerce.number().min(0).max(100_000_000),
  total: z.coerce.number().min(0).max(100_000_000),
});

export const dealLineItemUpdateSchema = dealLineItemCreateSchema.partial();

export const dealLineItemsReplaceSchema = z.object({
  items: z.array(dealLineItemCreateSchema).max(100),
});

export type ProductCreateInput = z.infer<typeof productCreateSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
export type PriceListCreateInput = z.infer<typeof priceListCreateSchema>;
export type PriceListUpdateInput = z.infer<typeof priceListUpdateSchema>;
export type PriceListItemCreateInput = z.infer<typeof priceListItemCreateSchema>;
export type DealLineItemCreateInput = z.infer<typeof dealLineItemCreateSchema>;
export type DealLineItemUpdateInput = z.infer<typeof dealLineItemUpdateSchema>;


export type QuotationLineItemCreateInput = z.infer<typeof quotationLineItemCreateSchema>;
export type QuotationCreateInput = z.infer<typeof quotationCreateSchema>;
export type QuotationUpdateInput = z.infer<typeof quotationUpdateSchema>;
export type SalesOrderLineItemCreateInput = z.infer<typeof salesOrderLineItemCreateSchema>;
export type SalesOrderCreateInput = z.infer<typeof salesOrderCreateSchema>;
export type SalesOrderUpdateInput = z.infer<typeof salesOrderUpdateSchema>;

export type TeamCreateInput = z.infer<typeof teamCreateSchema>;
export type TeamUpdateInput = z.infer<typeof teamUpdateSchema>;
export type TeamMemberAddInput = z.infer<typeof teamMemberAddSchema>;
export type TeamMemberUpdateInput = z.infer<typeof teamMemberUpdateSchema>;

export const CAMPAIGN_STATUSES = ["PLANNING", "ACTIVE", "COMPLETED", "ON_HOLD"] as const;
export const CAMPAIGN_MEMBER_STATUSES = ["ADDED", "ENGAGED", "CONVERTED", "LOST"] as const;

const optionalDate = z.string().trim().optional().nullable().transform(emptyToUndefined);

export const campaignCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(150),
  description: optionalTrimmed,
  startDate: optionalDate,
  endDate: optionalDate,
  status: z.enum(CAMPAIGN_STATUSES).default("PLANNING"),
  budget: z.coerce.number().min(0).max(100_000_000).default(0),
  cost: z.coerce.number().min(0).max(100_000_000).default(0),
});

export const campaignUpdateSchema = campaignCreateSchema.partial();

export const campaignListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.string().trim().max(30).optional(),
  sort: z.enum(["recent", "name", "budget"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const campaignMemberCreateSchema = z.object({
  leadId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  contactId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  dealId: z.string().trim().max(64).optional().nullable().transform(emptyToUndefined),
  status: z.enum(CAMPAIGN_MEMBER_STATUSES).default("ADDED"),
}).refine((v) => Number(Boolean(v.leadId)) + Number(Boolean(v.contactId)) + Number(Boolean(v.dealId)) === 1, {
  message: "Provide exactly one of leadId, contactId, or dealId",
});

export const campaignMemberUpdateSchema = z.object({
  status: z.enum(CAMPAIGN_MEMBER_STATUSES),
});

export const campaignMemberListQuerySchema = z.object({
  status: z.string().trim().max(30).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export type CampaignCreateInput = z.infer<typeof campaignCreateSchema>;
export type CampaignUpdateInput = z.infer<typeof campaignUpdateSchema>;
export type CampaignMemberCreateInput = z.infer<typeof campaignMemberCreateSchema>;
export type CampaignMemberUpdateInput = z.infer<typeof campaignMemberUpdateSchema>;

// Roles and permissions (custom-roles RBAC system)
export const roleCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  description: z.string().trim().max(200).optional().default(""),
});

export const roleUpdateSchema = roleCreateSchema.partial();

export const permissionCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  description: z.string().trim().max(200).optional().default(""),
  category: z.string().trim().max(60).optional().default(""),
});

export const roleAssignmentSchema = z.object({
  roleId: z.string().trim().min(1, "Role is required"),
});

export type RoleCreateInput = z.infer<typeof roleCreateSchema>;
export type RoleUpdateInput = z.infer<typeof roleUpdateSchema>;
export type PermissionCreateInput = z.infer<typeof permissionCreateSchema>;
export type RoleAssignmentInput = z.infer<typeof roleAssignmentSchema>;

// Bulk actions payload. entityType + action + ids are required; params is
// action-specific (e.g. { assigneeId } for assign, { tagNames } for tag).
export const bulkActionSchema = z.object({
  entityType: z.enum(["contacts", "leads", "deals"]),
  ids: z.array(z.string().trim().min(1).max(64)).min(1, "No ids provided").max(200, "Bulk limited to 200 records"),
  action: z.enum(["delete", "assign", "addTag"]),
  params: z
    .object({
      assigneeId: z.string().trim().max(64).optional(),
      tagNames: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    })
    .optional(),
});

export type BulkActionInput = z.infer<typeof bulkActionSchema>;

// CSV import payload for leads. Mirrors contactImportSchema.
export const leadImportSchema = z.object({
  leads: z
    .array(
      z.object({
        firstName: z.string().trim().max(80),
        lastName: z.string().trim().max(80).default(""),
        email: z.string().trim().max(200).default(""),
        phone: z.string().trim().max(40).default(""),
        company: z.string().trim().max(150).default(""),
        source: z.string().trim().max(60).default(""),
        estimatedValue: z.coerce.number().min(0).max(100_000_000).default(0),
      })
    )
    .min(1, "No leads in file")
    .max(500, "Import limited to 500 leads per batch"),
});

export type LeadImportInput = z.infer<typeof leadImportSchema>;
export type MeetingCreateInput = z.infer<typeof meetingCreateSchema>;
export type CallCreateInput = z.infer<typeof callCreateSchema>;

export const savedFilterCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  entity: z.enum(["contacts", "companies", "leads", "deals"]),
  filters: z.record(z.string(), z.unknown()),
});

export const savedFilterUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  filters: z.record(z.string(), z.unknown()).optional(),
});

export type SavedFilterCreateInput = z.infer<typeof savedFilterCreateSchema>;
export type SavedFilterUpdateInput = z.infer<typeof savedFilterUpdateSchema>;

