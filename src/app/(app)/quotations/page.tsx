"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Plus, Search, Pencil, Trash2, Download, Package, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { EntityForm, type FieldDef, type FieldErrors } from "@/components/entity-form";
import { api, ApiError, validationDetails, type Quotation, type Product, productApi } from "@/lib/api-client";
import { formatCurrency, formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

const PAGE_SIZE = 20;
const DEFAULT_TAX_RATE = 10;

type Option = { id: string; name: string };
type LineItem = {
  id?: string;
  productId: string;
  name: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
};

const STATUS_BADGES: Record<string, "default" | "success" | "warning" | "secondary" | "destructive"> = {
  DRAFT: "secondary",
  SENT: "default",
  ACCEPTED: "success",
  REJECTED: "destructive",
  EXPIRED: "warning",
};

function nextQuotationNumber(): string {
  return `QT-${Date.now().toString().slice(-8)}`;
}

function calculateTotals(lineItems: LineItem[], taxRate: number = DEFAULT_TAX_RATE) {
  const subtotal = lineItems.reduce((sum, item) => sum + item.total, 0);
  const tax = subtotal * (taxRate / 100);
  const total = subtotal + tax;
  return { subtotal, tax, total };
}

export default function QuotationsPage() {
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [deals, setDeals] = useState<Option[]>([]);
  const [contacts, setContacts] = useState<Option[]>([]);
  const [companies, setCompanies] = useState<Option[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Quotation | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [taxRate, setTaxRate] = useState<number>(DEFAULT_TAX_RATE);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const totals = useMemo(() => calculateTotals(lineItems, taxRate), [lineItems, taxRate]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) params.set("q", q);
      if (status) params.set("status", status);
      const data = await api.get<{ quotations: Quotation[]; total: number }>(
        `/api/quotations?${params.toString()}`
      );
      setQuotations(data.quotations);
      setTotal(data.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load quotations");
    } finally {
      setLoading(false);
    }
  }, [page, q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api.get<{ deals: Option[] }>("/api/deals?pageSize=200").then((d) => setDeals(d.deals.map((x) => ({ id: x.id, name: (x as { name: string }).name })))).catch(() => undefined);
    api.get<{ contacts: { id: string; firstName: string; lastName: string }[] }>("/api/contacts?pageSize=100").then((d) => setContacts(d.contacts.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`.trim() })))).catch(() => undefined);
    api.get<{ companies: Option[] }>("/api/companies?pageSize=100").then((d) => setCompanies(d.companies.map((c) => ({ id: c.id, name: c.name })))).catch(() => undefined);
    productApi.list({ pageSize: 200 }).then((d) => setProducts(d.products)).catch(() => undefined);
  }, []);

  function applyDeal(dealId: string) {
    setFormValues((v) => ({ ...v, dealId }));
  }

  function openCreate(fromDeal?: Option) {
    setEditing(null);
    setLineItems([]);
    setTaxRate(DEFAULT_TAX_RATE);
    setFormValues({
      quotationNumber: nextQuotationNumber(),
      dealId: fromDeal?.id ?? "",
      contactId: "",
      companyId: "",
      status: "DRAFT",
      validUntil: "",
      subtotal: "0",
      tax: "0",
      total: "0",
      notes: "",
    });
    setFormErrors({});
    setFormOpen(true);
  }

  function openEdit(qt: Quotation) {
    setEditing(qt);
    const items: LineItem[] = (qt.lineItems || []).map((li) => ({
      id: li.id,
      productId: li.productId || "",
      name: li.name,
      description: li.description,
      quantity: li.quantity,
      unitPrice: li.unitPrice,
      total: li.total,
    }));
    setLineItems(items);
    setTaxRate(qt.taxRate || DEFAULT_TAX_RATE);
    setFormValues({
      quotationNumber: qt.quotationNumber,
      dealId: qt.dealId ?? "",
      contactId: qt.contactId ?? "",
      companyId: qt.companyId ?? "",
      status: qt.status,
      validUntil: qt.validUntil ? qt.validUntil.slice(0, 10) : "",
      subtotal: String(qt.subtotal),
      tax: String(qt.tax),
      total: String(qt.total),
      notes: qt.notes,
    });
    setFormErrors({});
    setFormOpen(true);
  }

  function addLineItem() {
    setLineItems((prev) => [
      ...prev,
      { productId: "", name: "", description: "", quantity: 1, unitPrice: 0, total: 0 },
    ]);
  }

  function removeLineItem(index: number) {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  }

  function updateLineItem(index: number, field: keyof LineItem, value: string | number) {
    setLineItems((prev) => {
      const updated = [...prev];
      const item = { ...updated[index] };
      if (field === "quantity" || field === "unitPrice") {
        (item as Record<string, unknown>)[field] = value;
        item.total = item.quantity * item.unitPrice;
      } else if (field === "productId") {
        const product = products.find((p) => p.id === value);
        if (product) {
          item.productId = product.id;
          item.name = product.name;
          item.unitPrice = product.unitPrice;
          item.total = item.quantity * item.unitPrice;
        } else {
          (item as Record<string, unknown>)[field] = value;
        }
      } else {
        (item as Record<string, unknown>)[field] = value;
      }
      updated[index] = item;
      return updated;
    });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setFormErrors({});
    const payload = {
      quotationNumber: formValues.quotationNumber,
      dealId: formValues.dealId || undefined,
      contactId: formValues.contactId || undefined,
      companyId: formValues.companyId || undefined,
      status: formValues.status,
      validUntil: formValues.validUntil || undefined,
      subtotal: totals.subtotal,
      tax: totals.tax,
      taxRate: taxRate,
      total: totals.total,
      notes: formValues.notes,
      lineItems: lineItems.filter((item) => item.name.trim() !== "").map((item) => ({
        productId: item.productId || undefined,
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: item.total,
      })),
    };
    try {
      if (editing) {
        await api.patch(`/api/quotations/${editing.id}`, payload);
        toastSuccess({ description: "Quotation updated" });
      } else {
        await api.post("/api/quotations", payload);
        toastSuccess({ description: "Quotation created" });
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

  async function onDelete(qt: Quotation) {
    confirm({
      title: "Delete quotation",
      description: `Delete ${qt.quotationNumber}? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/quotations/${qt.id}`);
          toastSuccess({ description: "Quotation deleted" });
          await load();
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  const fields = useMemo<FieldDef[]>(
    () => [
      { name: "quotationNumber", label: "Quotation number", required: true, placeholder: "QT-00000001" },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: [
          { label: "Draft", value: "DRAFT" },
          { label: "Sent", value: "SENT" },
          { label: "Accepted", value: "ACCEPTED" },
          { label: "Rejected", value: "REJECTED" },
          { label: "Expired", value: "EXPIRED" },
        ],
      },
      {
        name: "dealId",
        label: "From deal",
        type: "select",
        options: [{ label: "— Standalone —", value: "" }, ...deals.map((d) => ({ label: d.name, value: d.id }))],
      },
      {
        name: "contactId",
        label: "Contact",
        type: "select",
        options: [{ label: "— None —", value: "" }, ...contacts.map((c) => ({ label: c.name, value: c.id }))],
      },
      {
        name: "companyId",
        label: "Company",
        type: "select",
        options: [{ label: "— None —", value: "" }, ...companies.map((c) => ({ label: c.name, value: c.id }))],
      },
      { name: "validUntil", label: "Valid until", type: "date" },
      { name: "notes", label: "Notes", type: "textarea", colSpan: 2, placeholder: "Terms and conditions" },
    ],
    [deals, contacts, companies]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Quotations</h1>
          <p className="text-sm text-muted-foreground">{total} quotations</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {deals.length > 0 && (
            <select
              className="h-8 rounded-md border border-input bg-card px-2 text-xs"
              aria-label="Create quotation from deal"
              defaultValue=""
              onChange={(e) => {
                const d = deals.find((x) => x.id === e.target.value);
                if (d) openCreate(d);
                e.target.value = "";
              }}
            >
              <option value="">From deal…</option>
              {deals.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <Button size="sm" onClick={() => openCreate()}>
            <Plus className="h-4 w-4" /> New quotation
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1 max-w-md">
          <Search className="absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search quotation number…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            aria-label="Search quotations"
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
          <option value="DRAFT">Draft</option>
          <option value="SENT">Sent</option>
          <option value="ACCEPTED">Accepted</option>
          <option value="REJECTED">Rejected</option>
          <option value="EXPIRED">Expired</option>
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
          <EmptyState className="m-4 border-0" icon={FileText} title="Failed to load quotations" description={error} />
        ) : quotations.length === 0 ? (
          <EmptyState
            className="m-4 border-0"
            icon={FileText}
            title={q || status ? "No quotations match your filters" : "No quotations yet"}
            description={q || status ? "Try a different search or clear filters." : "Create a quotation from a deal or standalone."}
            action={
              !q && !status ? (
                <Button size="sm" onClick={() => openCreate()}>
                  <Plus className="h-4 w-4" /> New quotation
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead className="hidden md:table-cell">Deal / Company</TableHead>
                <TableHead>Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Valid until</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {quotations.map((qt) => (
                <TableRow key={qt.id}>
                  <TableCell>
                    <p className="font-medium">{qt.quotationNumber}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(qt.createdAt)}</p>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {qt.deal?.name || qt.company?.name || "—"}
                  </TableCell>
                  <TableCell className="text-sm">{formatCurrency(qt.total)}</TableCell>
                  <TableCell>
                    <Badge variant={STATUS_BADGES[qt.status] ?? "outline"}>{qt.status}</Badge>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                    {qt.validUntil ? formatDate(qt.validUntil) : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <a
                        href={`/api/quotations/${qt.id}/pdf`}
                        className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-xs font-medium hover:bg-muted"
                        aria-label={`Download PDF for ${qt.quotationNumber}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">PDF</span>
                      </a>
                      <Button variant="ghost" size="icon" aria-label={`Edit ${qt.quotationNumber}`} onClick={() => openEdit(qt)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Delete ${qt.quotationNumber}`} onClick={() => onDelete(qt)}>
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
        title={editing ? "Edit quotation" : "New quotation"}
        description={editing ? `Editing ${editing.quotationNumber}` : "Create a quotation from a deal or standalone"}
        fields={fields}
        values={formValues}
        errors={formErrors}
        submitting={submitting}
        onChange={(name, value) => {
          if (name === "dealId") applyDeal(value);
          else setFormValues((v) => ({ ...v, [name]: value }));
        }}
        onSubmit={onSubmit}
      >
        <div className="space-y-4 pt-4 border-t border-border">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">Line Items</h3>
            <Button type="button" variant="outline" size="sm" onClick={addLineItem}>
              <Plus className="h-3.5 w-3.5" /> Add Item
            </Button>
          </div>
          
          {lineItems.length > 0 && (
            <div className="border rounded-md overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">#</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="w-20">Qty</TableHead>
                    <TableHead className="w-28">Unit Price</TableHead>
                    <TableHead className="w-28">Total</TableHead>
                    <TableHead className="w-10"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lineItems.map((item, index) => (
                    <TableRow key={index}>
                      <TableCell className="text-sm text-muted-foreground">{index + 1}</TableCell>
                      <TableCell>
                        <select
                          className="w-full h-8 rounded-md border border-input bg-card px-2 text-sm"
                          value={item.productId}
                          onChange={(e) => updateLineItem(index, "productId", e.target.value)}
                        >
                          <option value="">Custom item…</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (${p.unitPrice})
                            </option>
                          ))}
                        </select>
                        <Input
                          className="mt-1 h-8 text-sm"
                          placeholder="Item name"
                          value={item.name}
                          onChange={(e) => updateLineItem(index, "name", e.target.value)}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          className="h-8 text-sm"
                          min="0.0001"
                          step="0.0001"
                          value={item.quantity}
                          onChange={(e) => updateLineItem(index, "quantity", parseFloat(e.target.value) || 0)}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          className="h-8 text-sm"
                          min="0"
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) => updateLineItem(index, "unitPrice", parseFloat(e.target.value) || 0)}
                        />
                      </TableCell>
                      <TableCell className="text-sm font-medium">
                        {formatCurrency(item.total)}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => removeLineItem(index)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          <div className="flex items-center justify-end gap-4 text-sm">
            <div className="flex items-center gap-2">
              <label htmlFor="taxRate" className="text-muted-foreground">Tax Rate:</label>
              <Input
                id="taxRate"
                type="number"
                className="h-8 w-20 text-sm"
                min="0"
                max="100"
                step="0.1"
                value={taxRate}
                onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)}
              />
              <span className="text-muted-foreground">%</span>
            </div>
          </div>

          <div className="flex justify-end gap-6 text-sm">
            <div className="space-y-1">
              <div className="flex justify-between gap-8">
                <span className="text-muted-foreground">Subtotal:</span>
                <span>{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between gap-8">
                <span className="text-muted-foreground">Tax ({taxRate}%):</span>
                <span>{formatCurrency(totals.tax)}</span>
              </div>
              <div className="flex justify-between gap-8 font-medium border-t pt-1">
                <span>Total:</span>
                <span>{formatCurrency(totals.total)}</span>
              </div>
            </div>
          </div>
        </div>
      </EntityForm>
    </div>
  );
}
