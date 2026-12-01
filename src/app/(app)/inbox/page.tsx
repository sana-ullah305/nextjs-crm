"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Inbox, MailOpen, MailCheck, ChevronLeft, ChevronRight, CheckSquare, Square } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { api, ApiError } from "@/lib/api-client";
import { formatDateTime, timeAgo } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useToast } from "@/components/ui/toast";

type InboundRow = {
  id: string;
  fromName: string;
  fromEmail: string;
  subject: string;
  body: string;
  status: string;
  receivedAt: string;
  contact: { id: string; firstName: string; lastName: string } | null;
  lead: { id: string; firstName: string; lastName: string } | null;
};

type Filter = "UNREAD" | "READ" | "ALL";

const FILTERS: { label: string; value: Filter }[] = [
  { label: "Unread", value: "UNREAD" },
  { label: "Read", value: "READ" },
  { label: "All", value: "ALL" },
];

const PAGE_SIZE = 20;

export default function InboxPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [rows, setRows] = useState<InboundRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<Filter>("UNREAD");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [markingAll, setMarkingAll] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter !== "ALL") params.set("status", filter);
      params.set("page", String(page));
      params.set("pageSize", String(PAGE_SIZE));
      const data = await api.get<{ emails: InboundRow[]; total: number }>(
        "/api/inbound?" + params.toString()
      );
      setRows(data.emails);
      setTotal(data.total);
      setSelectedIds(new Set());
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Failed to load replies";
      setError(message);
      toastError({ description: message });
    } finally {
      setLoading(false);
    }
  }, [filter, page, toastError]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [filter]);

  async function markRead(ids: string[]) {
    if (ids.length === 0) return;
    try {
      await api.post("/api/inbound", { ids });
      toastSuccess({ description: `Marked ${ids.length} as read` });
      await load();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Failed to mark as read";
      setError(message);
      toastError({ description: message });
    }
  }

  async function markAllRead() {
    setMarkingAll(true);
    try {
      const unreadIds = rows.filter((r) => r.status === "UNREAD").map((r) => r.id);
      if (unreadIds.length === 0) {
        toastSuccess({ description: "No unread emails" });
        return;
      }
      await api.post("/api/inbound", { ids: unreadIds });
      toastSuccess({ description: `Marked ${unreadIds.length} as read` });
      await load();
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Failed to mark all as read";
      setError(message);
      toastError({ description: message });
    } finally {
      setMarkingAll(false);
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === rows.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(rows.map((r) => r.id)));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Inbox</h1>
          <p className="text-sm text-muted-foreground">
            Email replies from your contacts and leads
          </p>
        </div>
        <div className="flex gap-1.5" role="tablist" aria-label="Reply filters">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              role="tab"
              aria-selected={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium",
                filter === f.value
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground hover:bg-secondary/70"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <Card>
        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            className="m-4 border-0"
            icon={Inbox}
            title={filter === "UNREAD" ? "No unread replies" : "No replies here"}
            description="Replies to your follow-up emails are matched to their contact or lead automatically."
          />
        ) : (
          <>
            <div className="flex items-center gap-3 border-b border-border p-3">
              <button
                onClick={toggleSelectAll}
                className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
              >
                {selectedIds.size === rows.length ? (
                  <CheckSquare className="h-4 w-4" />
                ) : (
                  <Square className="h-4 w-4" />
                )}
                Select all
              </button>
              {selectedIds.size > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void markRead(Array.from(selectedIds))}
                >
                  <MailOpen className="h-3.5 w-3.5" /> Mark {selectedIds.size} as read
                </Button>
              )}
              {filter === "UNREAD" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void markAllRead()}
                  disabled={markingAll}
                >
                  {markingAll ? "Marking..." : "Mark all as read"}
                </Button>
              )}
              <span className="ml-auto text-xs text-muted-foreground">
                {rows.length} of {total} replies
              </span>
            </div>
            <ul className="divide-y divide-border">
              {rows.map((r) => {
                const linked = r.contact
                  ? { href: "/contacts/" + r.contact.id, label: r.contact.firstName + " " + r.contact.lastName }
                  : r.lead
                    ? {
                        href: "/leads?q=" + encodeURIComponent(r.lead.firstName + " " + r.lead.lastName),
                        label: r.lead.firstName + " " + r.lead.lastName,
                      }
                    : null;
                const isExpanded = expandedId === r.id;
                return (
                  <li key={r.id} className="p-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(r.id)}
                        onChange={() => toggleSelect(r.id)}
                        className="h-4 w-4 rounded border-input"
                        aria-label={"Select " + (r.fromName || r.fromEmail)}
                      />
                      <button
                        onClick={() => setExpandedId(isExpanded ? null : r.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <span className="flex items-center gap-2">
                          <span className={cn("truncate text-sm", r.status === "UNREAD" ? "font-semibold" : "font-medium")}>
                            {r.fromName || r.fromEmail}
                          </span>
                          {r.status === "UNREAD" && <Badge>Unread</Badge>}
                          {r.status !== "UNREAD" && <Badge variant="secondary">{r.status}</Badge>}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {r.subject || "(no subject)"}
                        </span>
                      </button>
                      <span className="text-xs text-muted-foreground" title={formatDateTime(r.receivedAt)}>
                        {timeAgo(r.receivedAt)}
                      </span>
                      {r.status === "UNREAD" ? (
                        <Button variant="outline" size="sm" onClick={() => void markRead([r.id])}>
                          <MailOpen className="h-3.5 w-3.5" /> Mark read
                        </Button>
                      ) : (
                        <Button variant="ghost" size="sm" disabled>
                          <MailCheck className="h-3.5 w-3.5" /> Read
                        </Button>
                      )}
                      {linked ? (
                        <Link href={linked.href}>
                          <Button variant="ghost" size="sm">
                            {r.contact ? "View contact" : "View lead"}
                          </Button>
                        </Link>
                      ) : (
                        <Button variant="ghost" size="sm" disabled>
                          Unmatched
                        </Button>
                      )}
                    </div>
                    {isExpanded && r.body && (
                      <div className="mt-3 rounded-md border border-border bg-muted/30 p-3 text-sm whitespace-pre-wrap">
                        {r.body}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-border p-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Previous
                </Button>
                <span className="text-xs text-muted-foreground">
                  Page {page} of {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
