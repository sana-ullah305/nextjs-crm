"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Download, Save, ShoppingCart, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { api, ApiError, salesOrderApi, type SalesOrder } from "@/lib/api-client";
import { formatCurrency, formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

const STATUS_BADGES: Record<string, "default" | "success" | "warning" | "secondary" | "destructive"> = {
  PENDING: "warning",
  CONFIRMED: "default",
  COMPLETED: "success",
  CANCELLED: "destructive",
};

const INVOICE_BADGES: Record<string, "default" | "success" | "warning" | "secondary" | "destructive"> = {
  DRAFT: "secondary",
  PENDING: "warning",
  PAID: "success",
  OVERDUE: "destructive",
};

export default function SalesOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();

  const [order, setOrder] = useState<SalesOrder | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ orderNumber: "", status: "PENDING", invoiceStatus: "DRAFT", orderDate: "", shippingAddress: "", notes: "" });

  const load = useCallback(async () => {
    setError("");
    try {
      const o = await salesOrderApi.get(id);
      setOrder(o);
      setForm({
        orderNumber: o.orderNumber,
        status: o.status,
        invoiceStatus: o.invoiceStatus,
        orderDate: o.orderDate ? o.orderDate.slice(0, 10) : "",
        shippingAddress: o.shippingAddress,
        notes: o.notes,
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true);
      else setError(e instanceof ApiError ? e.message : "Failed to load sales order");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;
    setSaving(true);
    try {
      await salesOrderApi.update(order.id, {
        orderNumber: form.orderNumber,
        status: form.status,
        invoiceStatus: form.invoiceStatus,
        orderDate: form.orderDate || undefined,
        shippingAddress: form.shippingAddress,
        notes: form.notes,
      });
      toastSuccess({ description: "Sales order updated" });
      setEditing(false);
      await load();
      router.refresh();
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!order) return;
    confirm({
      title: "Delete sales order",
      description: `Delete ${order.orderNumber}? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await salesOrderApi.remove(order.id);
          toastSuccess({ description: "Sales order deleted" });
          router.push("/sales-orders");
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  if (notFound) {
    return (
      <EmptyState
        icon={ShoppingCart}
        title="Sales order not found"
        action={
          <Link href="/sales-orders">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" /> Back to sales orders
            </Button>
          </Link>
        }
      />
    );
  }

  if (!order) {
    return error ? (
      <EmptyState icon={ShoppingCart} title="Failed to load sales order" description={error} />
    ) : (
      <div className="h-96 animate-pulse rounded-lg bg-muted" />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/sales-orders">
          <Button variant="ghost" size="icon" aria-label="Back to sales orders">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{order.orderNumber}</h1>
          <p className="text-sm text-muted-foreground">Order date {formatDate(order.orderDate)}</p>
        </div>
        <div className="flex gap-2">
          <a
            href={`/api/sales-orders/${order.id}/pdf`}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted"
          >
            <Download className="h-3.5 w-3.5" /> PDF
          </a>
          {!editing && (
            <>
              <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button variant="destructive" size="sm" onClick={onDelete}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            </>
          )}
        </div>
      </div>

      {editing ? (
        <Card>
          <CardHeader>
            <CardTitle>Edit sales order</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSave} className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="so-number">Order number</Label>
                <Input id="so-number" value={form.orderNumber} onChange={(e) => setForm({ ...form, orderNumber: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="so-status">Status</Label>
                <select id="so-status" className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="PENDING">Pending</option>
                  <option value="CONFIRMED">Confirmed</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="CANCELLED">Cancelled</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="so-invoice">Invoice status</Label>
                <select id="so-invoice" className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={form.invoiceStatus} onChange={(e) => setForm({ ...form, invoiceStatus: e.target.value })}>
                  <option value="DRAFT">Draft</option>
                  <option value="PENDING">Pending</option>
                  <option value="PAID">Paid</option>
                  <option value="OVERDUE">Overdue</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="so-date">Order date</Label>
                <Input id="so-date" type="date" value={form.orderDate} onChange={(e) => setForm({ ...form, orderDate: e.target.value })} />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="so-shipping">Shipping address</Label>
                <Textarea id="so-shipping" value={form.shippingAddress} onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })} />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="so-notes">Notes</Label>
                <Textarea id="so-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save"}
                </Button>
                <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground uppercase">Status</p>
                <Badge variant={STATUS_BADGES[order.status] ?? "outline"}>{order.status}</Badge>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase">Invoice status</p>
                <Badge variant={INVOICE_BADGES[order.invoiceStatus] ?? "outline"}>{order.invoiceStatus}</Badge>
              </div>
              {order.quotation && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase">Quotation</p>
                  <Link href={`/quotations/${order.quotation.id}`} className="font-medium text-primary hover:underline">
                    {order.quotation.quotationNumber}
                  </Link>
                </div>
              )}
              {order.deal && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase">Deal</p>
                  <p className="font-medium">{order.deal.name}</p>
                </div>
              )}
              {order.company && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase">Company</p>
                  <p className="font-medium">{order.company.name}</p>
                </div>
              )}
              {order.contact && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase">Contact</p>
                  <p className="font-medium">{order.contact.firstName} {order.contact.lastName}</p>
                </div>
              )}
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground uppercase">Shipping address</p>
                <p className="font-medium whitespace-pre-wrap">{order.shippingAddress || "—"}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground uppercase">Notes</p>
                <p className="font-medium whitespace-pre-wrap">{order.notes || "—"}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Line items</CardTitle>
              <CardDescription>{order.lineItems?.length ?? 0} items</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {order.lineItems && order.lineItems.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Qty</TableHead>
                      <TableHead>Unit price</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {order.lineItems.map((li) => (
                      <TableRow key={li.id}>
                        <TableCell>
                          <p className="font-medium">{li.name}</p>
                          {li.description && <p className="text-xs text-muted-foreground">{li.description}</p>}
                        </TableCell>
                        <TableCell className="text-sm">{li.quantity}</TableCell>
                        <TableCell className="text-sm">{formatCurrency(li.unitPrice)}</TableCell>
                        <TableCell className="text-right text-sm font-medium">{formatCurrency(li.total)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">No line items.</p>
              )}

              <div className="flex justify-end gap-6 text-sm">
                <div className="space-y-1">
                  <div className="flex justify-between gap-8">
                    <span className="text-muted-foreground">Subtotal:</span>
                    <span>{formatCurrency(order.subtotal)}</span>
                  </div>
                  <div className="flex justify-between gap-8">
                    <span className="text-muted-foreground">Tax ({order.taxRate ?? 10}%):</span>
                    <span>{formatCurrency(order.tax)}</span>
                  </div>
                  <div className="flex justify-between gap-8 border-t pt-1 font-medium">
                    <span>Total:</span>
                    <span>{formatCurrency(order.total)}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
