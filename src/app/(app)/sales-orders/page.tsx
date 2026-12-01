"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingCart, Plus, Search, Pencil, Trash2, Download, X, Clock, CheckCircle2, XCircle, Package, Truck, TrendingUp, Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { EntityForm, type FieldDef, type FieldErrors } from "@/components/entity-form";
import { api, ApiError, validationDetails, type SalesOrder, type Product, productApi } from "@/lib/api-client";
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

const STATUS_CONFIG: Record<string, { variant: "default" | "success" | "warning" | "secondary" | "destructive"; icon: typeof Clock; label: string }> = {
  PENDING: { variant: "warning", icon: Clock, label: "Pending" },
  CONFIRMED: { variant: "default", icon: CheckCircle2, label: "Confirmed" },
  COMPLETED: { variant: "success", icon: Package, label: "Completed" },
  CANCELLED: { variant: "destructive", icon: XCircle, label: "Cancelled" },
};

const INVOICE_CONFIG: Record<string, { variant: "default" | "success" | "warning" | "secondary" | "destructive"; label: string }> = {
  DRAFT: { variant: "secondary", label: "Draft" },
  PENDING: { variant: "warning", label: "Pending" },
  PAID: { variant: "success", label: "Paid" },
  OVERDUE: { variant: "destructive", label: "Overdue" },
};

function nextOrderNumber(): string {
  return `SO-${Date.now().toString().slice(-8)}`;
}

function calculateTotals(lineItems: LineItem[], taxRate: number = DEFAULT_TAX_RATE) {
  const subtotal = lineItems.reduce((sum, item) => sum + item.total, 0);
  const tax = subtotal * (taxRate / 100);
  const total = subtotal + tax;
  return { subtotal, tax, total };
}

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { variant: "secondary" as const, icon: Package, label: status };
  const Icon = cfg.icon;
  return (
    <Badge variant={cfg.variant} className="gap-1.5 py-1 pl-1.5 pr-2.5">
      <Icon className="h-3 w-3" />
      {cfg.label}
    </Badge>
  );
}

function InvoiceBadge({ status }: { status: string }) {
  const cfg = INVOICE_CONFIG[status] ?? { variant: "secondary" as const, label: status };
  return <Badge variant={cfg.variant} className="text-[10px] uppercase tracking-wide">{cfg.label}</Badge>;
}

export default function SalesOrdersPage() {
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [deals, setDeals] = useState<Option[]>([]);
  const [quotations, setQuotations] = useState<Option[]>([]);
  const [contacts, setContacts] = useState<Option[]>([]);
  const [companies, setCompanies] = useState<Option[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SalesOrder | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [taxRate, setTaxRate] = useState<number>(DEFAULT_TAX_RATE);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const totals = useMemo(() => calculateTotals(lineItems, taxRate), [lineItems, taxRate]);

  const stats = useMemo(() => {
    const totalValue = orders.reduce((s, o) => s + o.total, 0);
    const pending = orders.filter((o) => o.status === "PENDING").length;
    const completed = orders.filter((o) => o.status === "COMPLETED").length;
    return { totalValue, pending, completed };
  }, [orders]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) params.set("q", q);
      if (status) params.set("status", status);
      const data = await api.get<{ salesOrders: SalesOrder[]; total: number }>(
        `/api/sales-orders?${params.toString()}`
      );
      setOrders(data.salesOrders);
      setTotal(data.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load sales orders");
    } finally {
      setLoading(false);
    }
  }, [page, q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api.get<{ deals: Option[] }>("/api/deals?pageSize=200")
      .then((d) => setDeals(d.deals.map((x) => ({ id: x.id, name: (x as { name: string }).name }))))
      .catch(() => undefined);
    api.get<{ quotations: { id: string; quotationNumber: string }[] }>("/api/quotations?pageSize=200")
      .then((d) => setQuotations(d.quotations.map((x) => ({ id: x.id, name: x.quotationNumber }))))
      .catch(() => undefined);
    api.get<{ contacts: { id: string; firstName: string; lastName: string }[] }>("/api/contacts?pageSize=100")
      .then((d) => setContacts(d.contacts.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`.trim() }))))
      .catch(() => undefined);
    api.get<{ companies: Option[] }>("/api/companies?pageSize=100")
      .then((d) => setCompanies(d.companies.map((c) => ({ id: c.id, name: c.name }))))
      .catch(() => undefined);
    productApi.list({ pageSize: 200 }).then((d) => setProducts(d.products)).catch(() => undefined);
  }, []);

  function openCreate(fromQuotation?: Option) {
    setEditing(null);
    setLineItems([]);
    setTaxRate(DEFAULT_TAX_RATE);
    setFormValues({
      orderNumber: nextOrderNumber(),
      quotationId: fromQuotation?.id ?? "",
      dealId: "",
      contactId: "",
      companyId: "",
      status: "PENDING",
      invoiceStatus: "DRAFT",
      orderDate: new Date().toISOString().slice(0, 10),
      subtotal: "0",
      tax: "0",
      total: "0",
      shippingAddress: "",
      notes: "",
    });
    setFormErrors({});
    setFormOpen(true);
  }

  function openEdit(so: SalesOrder) {
    setEditing(so);
    const items: LineItem[] = (so.lineItems || []).map((li) => ({
      id: li.id,
      productId: li.productId || "",
      name: li.name,
      description: li.description,
      quantity: li.quantity,
      unitPrice: li.unitPrice,
      total: li.total,
    }));
    setLineItems(items);
    setTaxRate(so.taxRate || DEFAULT_TAX_RATE);
    setFormValues({
      orderNumber: so.orderNumber,
      quotationId: so.quotationId ?? "",
      dealId: so.dealId ?? "",
      contactId: so.contactId ?? "",
      companyId: so.companyId ?? "",
      status: so.status,
      invoiceStatus: so.invoiceStatus ?? "DRAFT",
      orderDate: so.orderDate ? so.orderDate.slice(0, 10) : "",
      subtotal: String(so.subtotal),
      tax: String(so.tax),
      total: String(so.total),
      shippingAddress: so.shippingAddress,
      notes: so.notes,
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
      orderNumber: formValues.orderNumber,
      quotationId: formValues.quotationId || undefined,
      dealId: formValues.dealId || undefined,
      contactId: formValues.contactId || undefined,
      companyId: formValues.companyId || undefined,
      status: formValues.status,
      invoiceStatus: formValues.invoiceStatus,
      orderDate: formValues.orderDate || undefined,
      subtotal: totals.subtotal,
      tax: totals.tax,
      taxRate: taxRate,
      total: totals.total,
      shippingAddress: formValues.shippingAddress,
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
        await api.patch(`/api/sales-orders/${editing.id}`, payload);
        toastSuccess({ description: "Sales order updated" });
      } else {
        await api.post("/api/sales-orders", payload);
        toastSuccess({ description: "Sales order created" });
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

  async function onDelete(so: SalesOrder) {
    confirm({
      title: "Delete sales order",
      description: `Delete ${so.orderNumber}? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/sales-orders/${so.id}`);
          toastSuccess({ description: "Sales order deleted" });
          await load();
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  const fields = useMemo<FieldDef[]>(
    () => [
      { name: "orderNumber", label: "Order number", required: true, placeholder: "SO-00000001" },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: [
          { label: "Pending", value: "PENDING" },
          { label: "Confirmed", value: "CONFIRMED" },
          { label: "Completed", value: "COMPLETED" },
          { label: "Cancelled", value: "CANCELLED" },
        ],
      },
      {
        name: "invoiceStatus",
        label: "Invoice status",
        type: "select",
        options: [
          { label: "Draft", value: "DRAFT" },
          { label: "Pending", value: "PENDING" },
          { label: "Paid", value: "PAID" },
          { label: "Overdue", value: "OVERDUE" },
        ],
      },
      {
        name: "quotationId",
        label: "From quotation",
        type: "select",
        options: [{ label: "— None —", value: "" }, ...quotations.map((q) => ({ label: q.name, value: q.id }))],
      },
      {
        name: "dealId",
        label: "Deal",
        type: "select",
        options: [{ label: "— None —", value: "" }, ...deals.map((d) => ({ label: d.name, value: d.id }))],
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
      { name: "orderDate", label: "Order date", type: "date" },
      { name: "shippingAddress", label: "Shipping address", type: "textarea", colSpan: 2, placeholder: "Address" },
      { name: "notes", label: "Notes", type: "textarea", colSpan: 2, placeholder: "Notes" },
    ],
    [deals, quotations, contacts, companies]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 ring-1 ring-primary/10">
            <ShoppingCart className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Sales Orders</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {total} sales order{total !== 1 ? "s" : ""} · Track fulfillment, invoicing, and delivery
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {quotations.length > 0 && (
            <select
              className="h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm transition-colors hover:bg-muted/50 focus:outline-none focus:ring-2 focus:ring-ring"
              aria-label="Create sales order from quotation"
              defaultValue=""
              onChange={(e) => {
                const q = quotations.find((x) => x.id === e.target.value);
                if (q) openCreate(q);
                e.target.value = "";
              }}
            >
              <option value="">From quotation…</option>
              {quotations.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name}
                </option>
              ))}
            </select>
          )}
          <Button size="sm" className="shadow-sm" onClick={() => openCreate()}>
            <Plus className="h-4 w-4" /> New sales order
          </Button>
        </div>
      </div>

      {!loading && orders.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:shadow-md">
            <div className="absolute right-0 top-0 h-24 w-24 translate-x-6 -translate-y-6 rounded-full bg-primary/5 transition-transform group-hover:scale-150" />
            <div className="relative flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Total Value</p>
                <p className="mt-1 text-2xl font-bold tracking-tight">{formatCurrency(stats.totalValue)}</p>
              </div>
              <div className="rounded-lg bg-primary/10 p-2.5">
                <TrendingUp className="h-4 w-4 text-primary" />
              </div>
            </div>
          </div>
          <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:shadow-md">
            <div className="absolute right-0 top-0 h-24 w-24 translate-x-6 -translate-y-6 rounded-full bg-warning/5 transition-transform group-hover:scale-150" />
            <div className="relative flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Pending</p>
                <p className="mt-1 text-2xl font-bold tracking-tight">{stats.pending}</p>
              </div>
              <div className="rounded-lg bg-warning/10 p-2.5">
                <Clock className="h-4 w-4 text-warning" />
              </div>
            </div>
          </div>
          <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-4 shadow-sm transition-all hover:shadow-md">
            <div className="absolute right-0 top-0 h-24 w-24 translate-x-6 -translate-y-6 rounded-full bg-success/5 transition-transform group-hover:scale-150" />
            <div className="relative flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Completed</p>
                <p className="mt-1 text-2xl font-bold tracking-tight">{stats.completed}</p>
              </div>
              <div className="rounded-lg bg-success/10 p-2.5">
                <Package className="h-4 w-4 text-success" />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1 max-w-md">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9 shadow-sm"
            placeholder="Search order number…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            aria-label="Search sales orders"
          />
        </div>
        <select
          className="h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm transition-colors hover:bg-muted/50 focus:outline-none focus:ring-2 focus:ring-ring"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by status"
        >
          <option value="">All statuses</option>
          <option value="PENDING">Pending</option>
          <option value="CONFIRMED">Confirmed</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </div>

      <Card className="overflow-hidden shadow-sm">
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="h-10 w-10 animate-pulse rounded-lg bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-32 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-20 animate-pulse rounded bg-muted" />
                </div>
                <div className="h-6 w-20 animate-pulse rounded-full bg-muted" />
              </div>
            ))}
          </div>
        ) : error ? (
          <EmptyState className="m-5 border-0" icon={ShoppingCart} title="Failed to load sales orders" description={error} />
        ) : orders.length === 0 ? (
          <EmptyState
            className="m-5 border-0"
            icon={ShoppingCart}
            title={q || status ? "No sales orders match your filters" : "No sales orders yet"}
            description={q || status ? "Try a different search or clear filters." : "Create your first sales order from a quotation or standalone to start tracking fulfillment."}
            action={
              !q && !status ? (
                <Button size="sm" onClick={() => openCreate()}>
                  <Plus className="h-4 w-4" /> New sales order
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-5">Order</TableHead>
                <TableHead className="hidden md:table-cell">Quotation / Company</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Invoice</TableHead>
                <TableHead className="pr-5 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((so) => (
                <TableRow key={so.id} className="group transition-colors hover:bg-muted/40">
                  <TableCell className="pl-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-primary/10 to-primary/5 ring-1 ring-primary/10">
                        <Receipt className="h-4 w-4 text-primary/70" />
                      </div>
                      <div>
                        <p className="font-semibold leading-tight">{so.orderNumber}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{formatDate(so.orderDate)}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <div className="flex flex-col">
                      {so.quotation?.quotationNumber && (
                        <span className="text-sm font-medium">{so.quotation.quotationNumber}</span>
                      )}
                      {so.company?.name && (
                        <span className="text-xs text-muted-foreground">{so.company.name}</span>
                      )}
                      {!so.quotation?.quotationNumber && !so.company?.name && (
                        <span className="text-sm text-muted-foreground">— standalone</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <span className="font-semibold tabular-nums">{formatCurrency(so.total)}</span>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge status={so.status} />
                    </div>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <InvoiceBadge status={so.invoiceStatus} />
                  </TableCell>
                  <TableCell className="pr-5">
                    <div className="flex items-center justify-end gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                      <a
                        href={`/api/sales-orders/${so.id}/pdf`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        aria-label={`Download PDF for ${so.orderNumber}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span className="hidden xl:inline">PDF</span>
                      </a>
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit ${so.orderNumber}`} onClick={() => openEdit(so)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" aria-label={`Delete ${so.orderNumber}`} onClick={() => onDelete(so)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {!loading && total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-border bg-muted/20 px-5 py-3">
            <p className="text-sm text-muted-foreground">
              Page <span className="font-medium text-foreground">{page}</span> of {totalPages} · {total} total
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
        title={editing ? "Edit sales order" : "New sales order"}
        description={editing ? `Editing ${editing.orderNumber}` : "Create a sales order from a quotation or standalone"}
        fields={fields}
        values={formValues}
        errors={formErrors}
        submitting={submitting}
        className="max-h-screen sm:max-w-3xl sm:h-screen sm:rounded-none sm:border-l"
        onChange={(name, value) => setFormValues((v) => ({ ...v, [name]: value }))}
        onSubmit={onSubmit}
      >
        <div className="space-y-5 pt-5 border-t border-border">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold">Line Items</h3>
              <p className="text-xs text-muted-foreground mt-0.5">Add products or custom items to this order</p>
            </div>
            <Button type="button" variant="outline" size="sm" className="shadow-sm" onClick={addLineItem}>
              <Plus className="h-3.5 w-3.5" /> Add Item
            </Button>
          </div>

          {lineItems.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-border shadow-sm">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead className="w-10 pl-4">#</TableHead>
                    <TableHead>Product / Item</TableHead>
                    <TableHead className="w-20">Qty</TableHead>
                    <TableHead className="w-28">Unit Price</TableHead>
                    <TableHead className="w-28 text-right">Total</TableHead>
                    <TableHead className="w-10"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lineItems.map((item, index) => (
                    <TableRow key={index} className="group">
                      <TableCell className="pl-4 text-xs font-medium text-muted-foreground">{index + 1}</TableCell>
                      <TableCell>
                        <select
                          className="w-full h-8 rounded-md border border-input bg-card px-2 text-sm shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-ring"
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
                          className="mt-1.5 h-8 text-sm shadow-sm"
                          placeholder="Item name"
                          value={item.name}
                          onChange={(e) => updateLineItem(index, "name", e.target.value)}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          className="h-8 text-sm shadow-sm tabular-nums"
                          min="0.0001"
                          step="0.0001"
                          value={item.quantity}
                          onChange={(e) => updateLineItem(index, "quantity", parseFloat(e.target.value) || 0)}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          className="h-8 text-sm shadow-sm tabular-nums"
                          min="0"
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) => updateLineItem(index, "unitPrice", parseFloat(e.target.value) || 0)}
                        />
                      </TableCell>
                      <TableCell className="text-right text-sm font-semibold tabular-nums">
                        {formatCurrency(item.total)}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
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

          {lineItems.length === 0 && (
            <div className="rounded-lg border border-dashed border-border bg-muted/20 py-8 text-center">
              <p className="text-sm text-muted-foreground">No line items yet. Add your first item above.</p>
            </div>
          )}

          <div className="flex flex-col items-end gap-4 rounded-lg bg-muted/30 p-4">
            <div className="flex items-center gap-2 text-sm">
              <label htmlFor="taxRate" className="font-medium text-muted-foreground">Tax Rate</label>
              <div className="flex items-center gap-1">
                <Input
                  id="taxRate"
                  type="number"
                  className="h-8 w-20 text-sm shadow-sm tabular-nums"
                  min="0"
                  max="100"
                  step="0.1"
                  value={taxRate}
                  onChange={(e) => setTaxRate(parseFloat(e.target.value) || 0)}
                />
                <span className="text-muted-foreground">%</span>
              </div>
            </div>

            <div className="w-full max-w-xs space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-medium tabular-nums">{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Tax ({taxRate}%)</span>
                <span className="font-medium tabular-nums">{formatCurrency(totals.tax)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-2">
                <span className="font-semibold">Total</span>
                <span className="text-lg font-bold tabular-nums">{formatCurrency(totals.total)}</span>
              </div>
            </div>
          </div>
        </div>
      </EntityForm>
    </div>
  );
}