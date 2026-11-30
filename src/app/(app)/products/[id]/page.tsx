"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Package, Save, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/ui/empty-state";
import { api, ApiError, productApi, type Product } from "@/lib/api-client";
import { formatCurrency, formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

type PriceListItem = {
  id: string;
  price: number;
  currency: string;
  priceList: { id: string; name: string };
};

type ProductDetail = Product & {
  priceListItems?: PriceListItem[];
  _count?: { dealLineItems: number };
};

export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", sku: "", unitPrice: "", currency: "USD", isActive: "true" });

  const load = useCallback(async () => {
    setError("");
    try {
      const p = await productApi.get(id);
      setProduct(p as ProductDetail);
      setForm({
        name: p.name,
        description: p.description,
        sku: p.sku ?? "",
        unitPrice: String(p.unitPrice),
        currency: p.currency,
        isActive: String(p.isActive),
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true);
      else setError(e instanceof ApiError ? e.message : "Failed to load product");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!product) return;
    setSaving(true);
    try {
      await productApi.update(product.id, {
        name: form.name,
        description: form.description,
        sku: form.sku || undefined,
        unitPrice: Number(form.unitPrice || 0),
        currency: form.currency || "USD",
        isActive: form.isActive === "true",
      });
      toastSuccess({ description: "Product updated" });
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
    if (!product) return;
    confirm({
      title: "Delete product",
      description: `Delete "${product.name}"? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await productApi.remove(product.id);
          toastSuccess({ description: "Product deleted" });
          router.push("/products");
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  if (notFound) {
    return (
      <EmptyState
        icon={Package}
        title="Product not found"
        action={
          <Link href="/products">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" /> Back to products
            </Button>
          </Link>
        }
      />
    );
  }

  if (!product) {
    return error ? (
      <EmptyState icon={Package} title="Failed to load product" description={error} />
    ) : (
      <div className="h-96 animate-pulse rounded-lg bg-muted" />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/products">
          <Button variant="ghost" size="icon" aria-label="Back to products">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{product.name}</h1>
          <p className="text-sm text-muted-foreground">{product.sku || "No SKU"}</p>
        </div>
        {!editing && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button variant="destructive" size="sm" onClick={onDelete}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>
        )}
      </div>

      {editing ? (
        <Card>
          <CardHeader>
            <CardTitle>Edit product</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSave} className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="p-name">Name</Label>
                <Input id="p-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="p-sku">SKU</Label>
                <Input id="p-sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="p-price">Unit price</Label>
                <Input id="p-price" type="number" value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="p-currency">Currency</Label>
                <select
                  id="p-currency"
                  className="h-9 rounded-md border border-input bg-card px-2 text-sm"
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="AED">AED</option>
                  <option value="SAR">SAR</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="p-active">Status</Label>
                <select
                  id="p-active"
                  className="h-9 rounded-md border border-input bg-card px-2 text-sm"
                  value={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.value })}
                >
                  <option value="true">Active</option>
                  <option value="false">Inactive</option>
                </select>
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="p-desc">Description</Label>
                <Textarea id="p-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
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
                <p className="text-xs text-muted-foreground uppercase">Unit price</p>
                <p className="font-medium">{formatCurrency(product.unitPrice, product.currency)}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase">Status</p>
                <Badge variant={product.isActive ? "success" : "secondary"}>{product.isActive ? "Active" : "Inactive"}</Badge>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase">SKU</p>
                <p className="font-medium">{product.sku || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground uppercase">Created</p>
                <p className="font-medium">{formatDate(product.createdAt)}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground uppercase">Description</p>
                <p className="font-medium">{product.description || "—"}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Price lists</CardTitle>
              <CardDescription>{product.priceListItems?.length ?? 0} price list entries</CardDescription>
            </CardHeader>
            <CardContent>
              {product.priceListItems && product.priceListItems.length > 0 ? (
                <ul className="divide-y divide-border">
                  {product.priceListItems.map((pli) => (
                    <li key={pli.id} className="flex items-center justify-between py-2 text-sm">
                      <span className="font-medium">{pli.priceList.name}</span>
                      <span>{formatCurrency(pli.price, pli.currency)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No price list entries.</p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
