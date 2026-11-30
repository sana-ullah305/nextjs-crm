"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Download, FileText, Save, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { api, ApiError, quotationApi, type Quotation } from "@/lib/api-client";
import { formatCurrency, formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

const STATUS_BADGES: Record<string, "default" | "success" | "warning" | "secondary" | "destructive"> = {
  DRAFT: "secondary",
  SENT: "default",
  ACCEPTED: "success",
  REJECTED: "destructive",
  EXPIRED: "warning",
};

export default function QuotationDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();

  const [quotation, setQuotation] = useState<Quotation | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ quotationNumber: "", status: "DRAFT", validUntil: "", notes: "" });

  const load = useCallback(async () => {
    setError("");
    try {
      const q = await quotationApi.get(id);
      setQuotation(q);
      setForm({
        quotationNumber: q.quotationNumber,
        status: q.status,
        validUntil: q.validUntil ? q.validUntil.slice(0, 10) : "",
        notes: q.notes,
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true);
      else setError(e instanceof ApiError ? e.message : "Failed to load quotation");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!quotation) return;
    setSaving(true);
    try {
      await quotationApi.update(quotation.id, {
        quotationNumber: form.quotationNumber,
        status: form.status,
        validUntil: form.validUntil || undefined,
        notes: form.notes,
      });
      toastSuccess({ description: "Quotation updated" });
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
    if (!quotation) return;
    confirm({
      title: "Delete quotation",
      description: `Delete ${quotation.quotationNumber}? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await quotationApi.remove(quotation.id);
          toastSuccess({ description: "Quotation deleted" });
          router.push("/quotations");
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  if (notFound) {
    return (
      <EmptyState
        icon={FileText}
        title="Quotation not found"
        action={
          <Link href="/quotations">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" /> Back to quotations
            </Button>
          </Link>
        }
      />
    );
  }

  if (!quotation) {
    return error ? (
      <EmptyState icon={FileText} title="Failed to load quotation" description={error} />
    ) : (
      <div className="h-96 animate-pulse rounded-lg bg-muted" />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/quotations">
          <Button variant="ghost" size="icon" aria-label="Back to quotations">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{quotation.quotationNumber}</h1>
          <p className="text-sm text-muted-foreground">Created {formatDate(quotation.createdAt)}</p>
        </div>
        <div className="flex gap-2">
          <a
            href={`/api/quotations/${quotation.id}/pdf`}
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
            <CardTitle>Edit quotation</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSave} className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="q-number">Quotation number</Label>
                <Input id="q-number" value={form.quotationNumber} onChange={(e) => setForm({ ...form, quotationNumber: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="q-status">Status</Label>
                <select id="q-status" className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="DRAFT">Draft</option>
                  <option value="SENT">Sent</option>
                  <option value="ACCEPTED">Accepted</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="EXPIRED">Expired</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="q-valid">Valid until</Label>
                <Input id="q-valid" type="date" value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="q-notes">Notes</Label>
                <Textarea id="q-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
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
                <Badge variant={STATUS_BADGES[quotation.status] ?? "outline"}>{quotation.status}</Badge>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase">Valid until</p>
                <p className="font-medium">{quotation.validUntil ? formatDate(quotation.validUntil) : "—"}</p>
              </div>
              {quotation.deal && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase">Deal</p>
                  <p className="font-medium">{quotation.deal.name}</p>
                </div>
              )}
              {quotation.company && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase">Company</p>
                  <p className="font-medium">{quotation.company.name}</p>
                </div>
              )}
              {quotation.contact && (
                <div>
                  <p className="text-xs text-muted-foreground uppercase">Contact</p>
                  <p className="font-medium">{quotation.contact.firstName} {quotation.contact.lastName}</p>
                </div>
              )}
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground uppercase">Notes</p>
                <p className="font-medium whitespace-pre-wrap">{quotation.notes || "—"}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Line items</CardTitle>
              <CardDescription>{quotation.lineItems?.length ?? 0} items</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {quotation.lineItems && quotation.lineItems.length > 0 ? (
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
                    {quotation.lineItems.map((li) => (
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
                    <span>{formatCurrency(quotation.subtotal)}</span>
                  </div>
                  <div className="flex justify-between gap-8">
                    <span className="text-muted-foreground">Tax ({quotation.taxRate ?? 10}%):</span>
                    <span>{formatCurrency(quotation.tax)}</span>
                  </div>
                  <div className="flex justify-between gap-8 border-t pt-1 font-medium">
                    <span>Total:</span>
                    <span>{formatCurrency(quotation.total)}</span>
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
