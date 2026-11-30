"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Phone, Plus, Search, Trash2, Pencil } from "lucide-react";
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

type Call = {
  id: string;
  title: string;
  direction: string;
  duration: number;
  outcome: string;
  recordingUrl: string;
  notes: string;
  calledAt: string;
  contact: { id: string; firstName: string; lastName: string } | null;
  lead: { id: string; firstName: string; lastName: string } | null;
  deal: { id: string; name: string } | null;
  createdBy: { id: string; name: string; avatarColor: string } | null;
};

type Option = { id: string; name: string };

export default function CallsPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();
  const [calls, setCalls] = useState<Call[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [direction, setDirection] = useState("");
  const [page, setPage] = useState(1);

  const [contacts, setContacts] = useState<Option[]>([]);
  const [leads, setLeads] = useState<Option[]>([]);
  const [deals, setDeals] = useState<Option[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Call | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (direction) params.set("direction", direction);
      const data = await api.get<{ calls: Call[]; total: number }>(`/api/calls?${params.toString()}`);
      setCalls(data.calls);
      setTotal(data.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load calls");
    } finally {
      setLoading(false);
    }
  }, [page, direction]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api.get<{ contacts: { id: string; firstName: string; lastName: string }[] }>("/api/contacts?pageSize=100")
      .then((d) => setContacts(d.contacts.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`.trim() }))))
      .catch(() => undefined);
    api.get<{ leads: { id: string; firstName: string; lastName: string }[] }>("/api/leads?pageSize=100")
      .then((d) => setLeads(d.leads.map((l) => ({ id: l.id, name: `${l.firstName} ${l.lastName}`.trim() }))))
      .catch(() => undefined);
    api.get<{ deals: Option[] }>("/api/deals?pageSize=200")
      .then((d) => setDeals(d.deals.map((x) => ({ id: x.id, name: (x as { name: string }).name }))))
      .catch(() => undefined);
  }, []);

  function openCreate() {
    setEditing(null);
    setFormValues({ title: "", direction: "OUTBOUND", duration: "0", outcome: "", contactId: "", leadId: "", dealId: "", calledAt: "" });
    setFormErrors({});
    setFormOpen(true);
  }

  function openEdit(c: Call) {
    setEditing(c);
    setFormValues({
      title: c.title,
      direction: c.direction,
      duration: String(c.duration),
      outcome: c.outcome,
      contactId: c.contact?.id ?? "",
      leadId: c.lead?.id ?? "",
      dealId: c.deal?.id ?? "",
      calledAt: c.calledAt ? c.calledAt.slice(0, 16) : "",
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
      direction: formValues.direction,
      duration: Number(formValues.duration || 0),
      outcome: formValues.outcome || undefined,
      contactId: formValues.contactId || undefined,
      leadId: formValues.leadId || undefined,
      dealId: formValues.dealId || undefined,
      calledAt: formValues.calledAt || undefined,
    };
    try {
      if (editing) {
        await api.patch(`/api/calls/${editing.id}`, payload);
        toastSuccess({ description: "Call updated" });
      } else {
        await api.post("/api/calls", payload);
        toastSuccess({ description: "Call logged" });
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

  async function onDelete(c: Call) {
    confirm({
      title: "Delete call",
      description: `Delete "${c.title}"? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/calls/${c.id}`);
          toastSuccess({ description: "Call deleted" });
          await load();
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  const filtered = useMemo(
    () => calls.filter((c) => (q ? c.title.toLowerCase().includes(q.toLowerCase()) : true)),
    [calls, q]
  );

  const fields = useMemo<FieldDef[]>(
    () => [
      { name: "title", label: "Title", required: true, colSpan: 2, placeholder: "Discovery call" },
      {
        name: "direction",
        label: "Direction",
        type: "select",
        options: [
          { label: "Outbound", value: "OUTBOUND" },
          { label: "Inbound", value: "INBOUND" },
        ],
      },
      { name: "duration", label: "Duration (seconds)", type: "number", placeholder: "0" },
      {
        name: "contactId",
        label: "Contact",
        type: "select",
        options: [{ label: "— None —", value: "" }, ...contacts.map((c) => ({ label: c.name, value: c.id }))],
      },
      {
        name: "leadId",
        label: "Lead",
        type: "select",
        options: [{ label: "— None —", value: "" }, ...leads.map((l) => ({ label: l.name, value: l.id }))],
      },
      {
        name: "dealId",
        label: "Deal",
        type: "select",
        options: [{ label: "— None —", value: "" }, ...deals.map((d) => ({ label: d.name, value: d.id }))],
      },
      { name: "calledAt", label: "Called at", type: "date" },
      { name: "outcome", label: "Outcome", colSpan: 2, placeholder: "e.g. Interested, follow up next week" },
    ],
    [contacts, leads, deals]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Calls</h1>
          <p className="text-sm text-muted-foreground">{total} calls logged</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Log call
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1 max-w-md">
          <Search className="absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search calls…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search calls"
          />
        </div>
        <select
          className="h-9 rounded-md border border-input bg-card px-2 text-sm"
          value={direction}
          onChange={(e) => {
            setDirection(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by direction"
        >
          <option value="">All directions</option>
          <option value="OUTBOUND">Outbound</option>
          <option value="INBOUND">Inbound</option>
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
          <EmptyState className="m-4 border-0" icon={Phone} title="Failed to load calls" description={error} />
        ) : filtered.length === 0 ? (
          <EmptyState
            className="m-4 border-0"
            icon={Phone}
            title={q || direction ? "No calls match your filters" : "No calls logged yet"}
            description={q || direction ? "Try a different search or clear filters." : "Log your first call to keep a record of conversations."}
            action={
              !q && !direction ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> Log call
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead className="hidden md:table-cell">Contact / Lead / Deal</TableHead>
                <TableHead>Direction</TableHead>
                <TableHead className="hidden lg:table-cell">Duration</TableHead>
                <TableHead className="hidden lg:table-cell">Called at</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <p className="font-medium">{c.title}</p>
                    {c.outcome && <p className="text-xs text-muted-foreground">{c.outcome}</p>}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {c.contact ? `${c.contact.firstName} ${c.contact.lastName}`.trim() : c.lead ? `${c.lead.firstName} ${c.lead.lastName}`.trim() : c.deal?.name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant={c.direction === "INBOUND" ? "success" : "default"}>{c.direction}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{c.duration}s</TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">{formatDateTime(c.calledAt)}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Edit ${c.title}`} onClick={() => openEdit(c)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Delete ${c.title}`} onClick={() => onDelete(c)}>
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
        title={editing ? "Edit call" : "Log call"}
        description={editing ? `Editing ${editing.title}` : "Record a phone call"}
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
