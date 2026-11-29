"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Building2, Pencil, Plus, Search, Trash, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { EntityForm, type FieldDef, type FieldErrors } from "@/components/entity-form";
import { api, ApiError, validationDetails } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { SavedFilters } from "@/components/saved-filters";

type Company = {
  id: string;
  name: string;
  domain: string;
  industry: string;
  size: string;
  phone: string;
  website: string;
  city: string;
  state: string;
  country: string;
  category: string;
  notes: string;
  parent: { id: string; name: string } | null;
  contactCount: number;
  dealCount: number;
  owner: { id: string; name: string; avatarColor: string } | null;
  createdAt: string;
};

type UserOption = { id: string; name: string };

export default function CompaniesPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [users, setUsers] = useState<UserOption[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Company | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [parentOptions, setParentOptions] = useState<{ id: string; name: string }[]>([]);

  const currentFilters = useMemo(() => {
    const filters: Record<string, unknown> = {};
    if (q) filters.q = q;
    return filters;
  }, [q]);

  function onLoadFilter(filters: Record<string, unknown>) {
    if (filters.q !== undefined) setQ(filters.q as string);
    setPage(1);
  }

  const pageSize = 20;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (q) params.set("q", q);
      const data = await api.get<{ companies: Company[]; total: number }>(
        `/api/companies?${params.toString()}`
      );
      setCompanies(data.companies);
      setTotal(data.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load companies");
    } finally {
      setLoading(false);
    }
  }, [page, q]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api
      .get<{ users: UserOption[] }>("/api/settings/users")
      .then((d) => setUsers(d.users))
      .catch(() => undefined);
  }, []);

  function openCreate() {
    setEditing(null);
    setFormValues({});
    setFormErrors({});
    setParentOptions([]);
    void loadParentOptions();
    setFormOpen(true);
  }

  function openEdit(c: Company) {
    setEditing(c);
    setFormValues({
      name: c.name,
      domain: c.domain,
      industry: c.industry,
      size: c.size,
      phone: c.phone,
      website: c.website,
      city: c.city,
      state: c.state,
      country: c.country,
      category: c.category,
      notes: c.notes,
      parentId: c.parent?.id ?? "",
    });
    setFormErrors({});
    void loadParentOptions(c.id);
    setFormOpen(true);
  }

  async function loadParentOptions(excludeId?: string) {
    try {
      const data = await api.get<{ companies: { id: string; name: string }[] }>(
        `/api/companies?q=&page=1&pageSize=100`
      );
      setParentOptions(data.companies.filter((c) => c.id !== excludeId));
    } catch {
      setParentOptions([]);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormErrors({});
    try {
      if (editing) {
        await api.patch(`/api/companies/${editing.id}`, formValues);
        toastSuccess({ description: "Company updated" });
      } else {
        await api.post("/api/companies", formValues);
        toastSuccess({ description: "Company created" });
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

  async function onDelete(c: Company) {
    confirm({
      title: "Delete company",
      description: `Delete ${c.name}?`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/companies/${c.id}`);
          toastSuccess({ description: "Company deleted" });
          await load();
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  const fields = useMemo<FieldDef[]>(
    () => [
      { name: "name", label: "Company name", required: true },
      { name: "domain", label: "Domain", placeholder: "acme.com" },
      { name: "industry", label: "Industry", placeholder: "Technology" },
      { name: "size", label: "Company size", placeholder: "200-500" },
      { name: "phone", label: "Phone" },
      { name: "website", label: "Website", placeholder: "https://…" },
      { name: "city", label: "City" },
      { name: "state", label: "State / Region" },
      { name: "country", label: "Country" },
      {
        name: "ownerId",
        label: "Account owner",
        type: "select",
        options: users.map((u) => ({ label: u.name, value: u.id })),
      },
      { name: "category", label: "Category", placeholder: "e.g. Customer, Vendor, Partner" },
      { name: "notes", label: "Notes", type: "textarea" },
      {
        name: "parentId",
        label: "Parent company",
        type: "select",
        placeholder: "None",
        options: parentOptions.map((p) => ({ label: p.name, value: p.id })),
      },
    ],
    [users]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Companies</h1>
          <p className="text-sm text-muted-foreground">{total} companies</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/companies/trash">
            <Button variant="outline" size="sm">
              <Trash className="h-4 w-4" /> Trash
            </Button>
          </Link>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" /> New company
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1 max-w-md">
          <Search className="absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search companies…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            aria-label="Search companies"
          />
        </div>
        <SavedFilters
          entity="companies"
          currentFilters={currentFilters}
          onLoadFilter={onLoadFilter}
        />
      </div>

      <Card>
        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />
            ))}
          </div>
        ) : companies.length === 0 ? (
          <EmptyState
            className="m-4 border-0"
            icon={Building2}
            title={q ? "No companies match your search" : "No companies yet"}
            description="Companies group contacts and deals."
            action={
              !q ? (
                <Button size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> Add company
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">Domain</TableHead>
                  <TableHead className="hidden lg:table-cell">Industry</TableHead>
                  <TableHead className="hidden xl:table-cell">Contacts</TableHead>
                  <TableHead className="hidden xl:table-cell">Deals</TableHead>
                  <TableHead className="hidden lg:table-cell">Owner</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companies.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <Link href={`/companies/${c.id}`} className="font-medium hover:underline">
                        {c.name}
                      </Link>
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {c.domain || "—"}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">{c.industry || "—"}</TableCell>
                    <TableCell className="hidden text-sm xl:table-cell">{c.contactCount}</TableCell>
                    <TableCell className="hidden text-sm xl:table-cell">{c.dealCount}</TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {c.owner ? (
                        <span className="flex items-center gap-1.5 text-sm">
                          <Avatar name={c.owner.name} color={c.owner.avatarColor} size="sm" />
                          {c.owner.name}
                        </span>
                      ) : (
                        "—"
                      )}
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

            {total > pageSize && (
              <div className="flex items-center justify-between border-t border-border p-4">
                <p className="text-sm text-muted-foreground">
                  Page {page} of {totalPages} · {total} total
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page === 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page === totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>

      <EntityForm
        open={formOpen}
        onOpenChange={setFormOpen}
        title={editing ? "Edit company" : "New company"}
        description={editing ? `Editing ${editing.name}` : "Create a new company record"}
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
