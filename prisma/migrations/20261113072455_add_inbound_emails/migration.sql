-- CreateTable
CREATE TABLE "InboundEmail" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organizationId" TEXT NOT NULL,
    "fromEmail" TEXT NOT NULL,
    "fromName" TEXT NOT NULL DEFAULT '',
    "subject" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL DEFAULT '',
    "messageId" TEXT NOT NULL,
    "inReplyTo" TEXT NOT NULL DEFAULT '',
    "sentEmailId" TEXT,
    "contactId" TEXT,
    "leadId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UNREAD',
    "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InboundEmail_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InboundEmail_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "InboundEmail_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "InboundEmail_sentEmailId_fkey" FOREIGN KEY ("sentEmailId") REFERENCES "SentEmail" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

ALTER TABLE "SentEmail" ADD COLUMN "messageId" TEXT NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "InboundEmail_organizationId_receivedAt_idx" ON "InboundEmail"("organizationId", "receivedAt");

-- CreateIndex
CREATE INDEX "InboundEmail_contactId_idx" ON "InboundEmail"("contactId");

-- CreateIndex
CREATE INDEX "InboundEmail_leadId_idx" ON "InboundEmail"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "InboundEmail_organizationId_messageId_key" ON "InboundEmail"("organizationId", "messageId");
