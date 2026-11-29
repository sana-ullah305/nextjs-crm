"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Megaphone, Plus, Search, Pencil, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { EntityForm, type FieldDef, type FieldErrors } from "@/components/entity-form";
import { api, ApiError, validationDetails, type Campaign } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

const PAGE_SIZE = 20;

const STATUS_BADGES: Record<string, "default" | "success" | "warning" | "secondary" | "destructive"> = {
  PLANNING: "secondary",
  ACTIVE: "success",
  COMPLETED: "default",
  ON_HOLD: "warning",
};

export default function CampaignsPage() {
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) params.set("q", q);
      if (status) params.set("status", status);
      const data = await api.get<{ campaigns: Campaign[]; total: number }>(
        `/api/campaigns?${params.toString()}`
      );
      setCampaigns(data.campaigns);
      setTotal(data.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load campaigns");
    } finally {
      setLoading(false);
    }
  }, [page, q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setFormValues({
      name: "",
      description: "",
      startDate: "",
      endDate: "",
      status: "PLANNING",
      budget: "0",
      cost: "0",
    });
    setFormErrors({});
    setFormOpen(true);
  }

  function openEdit(c: Campaign) {
    setEditing(c);
    setFormValues({
      name: c.name,
      description: c.description ?? "",
      startDate: c.startDate ? c.startDate.slice(0, 10) : "",
      endDate: c.endDate ? c.endDate.slice(0, 10) : "",
      status: c.status,
      budget: String(c.budget),
      cost: String(c.cost),
    });
    setFormErrors({});
    setFormOpen(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormErrors({});
    const payload = {
      name: formValues.name,
      description: formValues.description || undefined,
      startDate: formValues.startDate || undefined,
      endDate: formValues.endDate || undefined,
      status: formValues.status,
      budget: Number(formValues.budget || 0),
      cost: Number(formValues.cost || 0),
    };
    try {
      if (editing) {
        await api.patch(`/api/campaigns/${editing.id}`, payload);
        toastSuccess({ description: "Campaign updated" });
      } else {
        await api.post("/api/campaigns", payload);
        toastSuccess({ description: "Campaign created" });
      }
      setFormOpen(false);
      await load();
      router.refresh();
    } catch (e) {
      setFormErrors(validationDetails(e));
      toastError({ description: e instanceof ApiError ? e.message : "Save failed" });
    } finally {
      setSubmitting(false);
    }
  }

  async function onDelete(c: Campaign) {
    confirm({
      title: "Delete campaign",
      description: `Delete ${c.name}? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/campaigns/${c.id}`);
          toastSuccess({ description: "Campaign deleted" });
          await load();
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  const fields = useMemo<FieldDef[]>(
    () => [
      { name: "name", label: "Name", required: true, placeholder: "Q4 Outreach" },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: [
          { label: "Planning", value: "PLANNING" },
          { label: "Active", value: "ACTIVE" },
          { label: "Completed", value: "COMPLETED" },
          { label: "On hold", value: "ON_HOLD" },
        ],
      },
      { name: "startDate", label: "Start date", type: "date" },
      { name: "endDate", label: "End date", type: "date" },
      { name: "budget", label: "Budget", type: "number", placeholder: "0.00" },
      { name: "cost", label: "Cost", type: "number", placeholder: "0.00" },
      { name: "description", label: "Description", type: "textarea", colSpan: 2, placeholder: "Notes" },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Campaigns</h1>
          <p className="text-sm text-muted-foreground">{total} campaigns</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" /> New campaign
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1 max-w-md">
          <Search className="absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search campaigns…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            aria-label="Search campaigns"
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
          <option value="PLANNING">Planning</option>
          <option value="ACTIVE">Active</option>
          <option value="COMPLETED">Completed</option>
          <option value="ON_HOLD">On hold</option>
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
          <EmptyState className="m-4 border-0" icon={Megaphone} title="Failed to load campaigns" description={error} />
        ) : campaigns.length === 0 ? (
          <EmptyState
            className="m-4 border-0"
            icon={Megaphone}
            title={q || status ? "No campaigns match your filters" : "No campaigns yet"}
            description={q || status ? "Try a different search or clear filters." : "Create a campaign to start tracking members."}
            action={
              !q && !status ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> New campaign
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Members</TableHead>
                <TableHead className="hidden lg:table-cell">Budget</TableHead>
                <TableHead className="hidden lg:table-cell">Dates</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaigns.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-muted-foreground">{c.description || "—"}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGES[c.status] ?? "outline"}>{c.status}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {c._count?.members ?? 0}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                    {c.budget ? `$${c.budget}` : "—"}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                    {c.startDate ? formatDate(c.startDate) : "—"} – {c.endDate ? formatDate(c.endDate) : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Edit ${c.name}`} onClick={() => openEdit(c)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Delete ${c.name}`} onClick={() => onDelete(c)}>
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
        title={editing ? "Edit campaign" : "New campaign"}
        description={editing ? `Editing ${editing.name}` : "Create a new campaign"}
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