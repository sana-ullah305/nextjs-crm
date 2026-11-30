"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarPlus, Plus, Search, Trash2, Pencil, Video } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { EntityForm, type FieldDef, type FieldErrors } from "@/components/entity-form";
import { api, ApiError, validationDetails } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

const PAGE_SIZE = 20;

type Attendee = {
  id: string;
  status: string;
  user: { id: string; name: string } | null;
  contact: { id: string; firstName: string; lastName: string } | null;
};

type Meeting = {
  id: string;
  title: string;
  description: string;
  startTime: string;
  endTime: string | null;
  location: string;
  meetingUrl: string;
  status: string;
  outcome: string;
  recordingUrl: string;
  attendees: Attendee[];
  createdBy: { id: string; name: string; avatarColor: string } | null;
};

const STATUS_BADGES: Record<string, "default" | "success" | "warning" | "secondary" | "destructive"> = {
  SCHEDULED: "default",
  COMPLETED: "success",
  CANCELLED: "destructive",
};

export default function MeetingsPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Meeting | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (status) params.set("status", status);
      const data = await api.get<{ meetings: Meeting[]; total: number }>(`/api/meetings?${params.toString()}`);
      setMeetings(data.meetings);
      setTotal(data.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load meetings");
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setFormValues({ title: "", description: "", startTime: "", endTime: "", location: "", meetingUrl: "", status: "SCHEDULED", outcome: "" });
    setFormErrors({});
    setFormOpen(true);
  }

  function openEdit(m: Meeting) {
    setEditing(m);
    setFormValues({
      title: m.title,
      description: m.description,
      startTime: m.startTime ? m.startTime.slice(0, 16) : "",
      endTime: m.endTime ? m.endTime.slice(0, 16) : "",
      location: m.location,
      meetingUrl: m.meetingUrl,
      status: m.status,
      outcome: m.outcome,
    });
    setFormErrors({});
    setFormOpen(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormErrors({});
    const payload = {
      title: formValues.title,
      description: formValues.description || undefined,
      startTime: formValues.startTime ? new Date(formValues.startTime).toISOString() : undefined,
      endTime: formValues.endTime ? new Date(formValues.endTime).toISOString() : undefined,
      location: formValues.location || undefined,
      meetingUrl: formValues.meetingUrl || undefined,
      status: formValues.status,
      outcome: formValues.outcome || undefined,
    };
    try {
      if (editing) {
        await api.patch(`/api/meetings/${editing.id}`, payload);
        toastSuccess({ description: "Meeting updated" });
      } else {
        await api.post("/api/meetings", payload);
        toastSuccess({ description: "Meeting scheduled" });
      }
      setFormOpen(false);
      await load();
    } catch (e) {
      setFormErrors(validationDetails(e));
      toastError({ description: e instanceof ApiError ? e.message : "Save failed" });
    } finally {
      setSubmitting(false);
    }
  }

  async function onDelete(m: Meeting) {
    confirm({
      title: "Delete meeting",
      description: `Delete "${m.title}"? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/meetings/${m.id}`);
          toastSuccess({ description: "Meeting deleted" });
          await load();
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  const filtered = useMemo(
    () => meetings.filter((m) => (q ? m.title.toLowerCase().includes(q.toLowerCase()) : true)),
    [meetings, q]
  );

  const fields = useMemo<FieldDef[]>(
    () => [
      { name: "title", label: "Title", required: true, colSpan: 2, placeholder: "Product demo" },
      { name: "startTime", label: "Start time", type: "date", required: true },
      { name: "endTime", label: "End time", type: "date" },
      { name: "location", label: "Location", placeholder: "Room / address" },
      { name: "meetingUrl", label: "Meeting URL", placeholder: "https://…" },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: [
          { label: "Scheduled", value: "SCHEDULED" },
          { label: "Completed", value: "COMPLETED" },
          { label: "Cancelled", value: "CANCELLED" },
        ],
      },
      { name: "outcome", label: "Outcome", colSpan: 2, placeholder: "Notes" },
      { name: "description", label: "Description", type: "textarea", colSpan: 2 },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Meetings</h1>
          <p className="text-sm text-muted-foreground">{total} meetings</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <CalendarPlus className="h-4 w-4" /> Schedule meeting
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1 max-w-md">
          <Search className="absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search meetings…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search meetings"
          />
        </div>
        <select
          className="h-9 rounded-md border border-input bg-card px-2 text-sm"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="SCHEDULED">Scheduled</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      <Card>
        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />
            ))}
          </div>
        ) : error ? (
          <EmptyState className="m-4 border-0" icon={Video} title="Failed to load meetings" description={error} />
        ) : filtered.length === 0 ? (
          <EmptyState
            className="m-4 border-0"
            icon={Video}
            title={q || status ? "No meetings match your filters" : "No meetings scheduled"}
            description={q || status ? "Try a different search or clear filters." : "Schedule your first meeting."}
            action={
              !q && !status ? (
                <Button size="sm" onClick={openCreate}>
                  <CalendarPlus className="h-4 w-4" /> Schedule meeting
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead className="hidden md:table-cell">Start</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Attendees</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>
                    <p className="font-medium">{m.title}</p>
                    {m.location && <p className="text-xs text-muted-foreground">{m.location}</p>}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{formatDateTime(m.startTime)}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGES[m.status] ?? "outline"}>{m.status}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{m.attendees.length}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Edit ${m.title}`} onClick={() => openEdit(m)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Delete ${m.title}`} onClick={() => onDelete(m)}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {!loading && total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-border p-4">
            <p className="text-sm text-muted-foreground">
              Page {page} of {totalPages} · {total} total
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page === totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      <EntityForm
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing ? "Edit meeting" : "Schedule meeting"}
        description={editing ? `Editing ${editing.title}` : "Create a new meeting"}
        fields={fields}
        values={formValues}
        errors={formErrors}
        submitting={submitting}
        onChange={(name, value) => setFormValues((v) => ({ ...v, [name]: value }))}
        onSubmit={onSubmit}
      />
    </div>
  );
}
