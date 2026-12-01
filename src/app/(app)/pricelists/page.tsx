"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Tag, Plus, Search, Pencil, Trash2, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { EntityForm, type FieldDef, type FieldErrors } from "@/components/entity-form";
import { api, ApiError, validationDetails, type PriceList, type Product } from "@/lib/api-client";
import { formatCurrency, formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

const PAGE_SIZE = 20;

type PriceListItemRow = {
  id: string;
  productId: string;
  price: number;
  currency: string;
  product?: Product;
};

export default function PriceListsPage() {
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();
  const [priceLists, setPriceLists] = useState<PriceList[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PriceList | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  // Items editor
  const [itemsOpen, setItemsOpen] = useState(false);
  const [itemsList, setItemsList] = useState<PriceList | null>(null);
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [draftItems, setDraftItems] = useState<Record<string, string>>({});
  const [savingItems, setSavingItems] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (q) params.set("q", q);
      const data = await api.get<{ pricelists: PriceList[]; total: number }>(
        `/api/pricelists?${params.toString()}`
      );
      setPriceLists(data.pricelists);
      setTotal(data.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load price lists");
    } finally {
      setLoading(false);
    }
  }, [page, q]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api
      .get<{ products: Product[] }>("/api/products?pageSize=100")
      .then((d) => setAllProducts(d.products))
      .catch(() => undefined);
  }, []);

  function openCreate() {
    setEditing(null);
    setFormValues({ name: "", description: "", isDefault: "false" });
    setFormErrors({});
    setFormOpen(true);
  }

  function openEdit(pl: PriceList) {
    setEditing(pl);
    setFormValues({
      name: pl.name,
      description: pl.description,
      isDefault: String(pl.isDefault),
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
      description: formValues.description,
      isDefault: formValues.isDefault === "true",
    };
    try {
      if (editing) {
        await api.patch(`/api/pricelists/${editing.id}`, payload);
        toastSuccess({ description: "Price list updated" });
      } else {
        await api.post("/api/pricelists", payload);
        toastSuccess({ description: "Price list created" });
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

  async function onDelete(pl: PriceList) {
    confirm({
      title: "Delete price list",
      description: `Delete ${pl.name}? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/pricelists/${pl.id}`);
          toastSuccess({ description: "Price list deleted" });
          await load();
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  async function openItems(pl: PriceList) {
    setItemsList(pl);
    setDraftItems({});
    setItemsOpen(true);
    try {
      const data = await api.get<PriceList>(`/api/pricelists/${pl.id}?items=true`);
      setItemsList(data);
      const map: Record<string, string> = {};
      for (const it of data.items ?? []) {
        map[it.productId] = String(it.price);
      }
      setDraftItems(map);
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Failed to load items" });
    }
  }

  async function saveItems() {
    if (!itemsList) return;
    setSavingItems(true);
    try {
      const items = Object.entries(draftItems)
        .filter(([, price]) => price !== "")
        .map(([productId, price]) => {
          const prod = allProducts.find((p) => p.id === productId);
          return { productId, price: Number(price), currency: prod?.currency ?? "USD" };
        });
      await api.patch(`/api/pricelists/${itemsList.id}?action=items`, { items });
      toastSuccess({ description: "Price list items saved" });
      setItemsOpen(false);
      await load();
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Save failed" });
    } finally {
      setSavingItems(false);
    }
  }

  const fields = useMemo<FieldDef[]>(
    () => [
      { name: "name", label: "Name", required: true, placeholder: "Standard Price List" },
      {
        name: "isDefault",
        label: "Default",
        type: "select",
        options: [
          { label: "No", value: "false" },
          { label: "Yes", value: "true" },
        ],
      },
      { name: "description", label: "Description", type: "textarea", colSpan: 2, placeholder: "Optional notes" },
    ],
    []
  );

  const currentItems: PriceListItemRow[] = (itemsList?.items ?? []) as PriceListItemRow[];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Price Lists</h1>
          <p className="text-sm text-muted-foreground">{total} price lists</p>
        </div>
        <div className="flex gap-2">
          <Link href="/pricelists/trash"><Button variant="outline" size="sm"><Tag className="h-4 w-4" /> Trash</Button></Link>
          <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> New price list</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1 max-w-md">
          <Search className="absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search price lists…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            aria-label="Search price lists"
          />
        </div>
      </div>

      <Card>
        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />
            ))}
          </div>
        ) : error ? (
          <EmptyState className="m-4 border-0" icon={Tag} title="Failed to load price lists" description={error} />
        ) : priceLists.length === 0 ? (
          <EmptyState
            className="m-4 border-0"
            icon={Tag}
            title={q ? "No price lists match your search" : "No price lists yet"}
            description={q ? "Try a different search." : "Create a price list to associate product pricing."}
            action={
              !q ? (
                <div className="flex gap-2">
                  <Link href="/pricelists/trash"><Button variant="outline" size="sm"><Tag className="h-4 w-4" /> Trash</Button></Link>
                  <Button size="sm" onClick={openCreate}><Plus className="h-4 w-4" /> New price list</Button>
                </div>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Products</TableHead>
                <TableHead>Default</TableHead>
                <TableHead className="hidden lg:table-cell">Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {priceLists.map((pl) => (
                <TableRow key={pl.id}>
                  <TableCell>
                    <div>
                      <p className="font-medium">{pl.name}</p>
                      <p className="text-xs text-muted-foreground">{pl.description || "—"}</p>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {pl._count?.items ?? 0}
                  </TableCell>
                  <TableCell>
                    {pl.isDefault ? <Badge variant="success">Default</Badge> : <span className="text-sm text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                    {formatDate(pl.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openItems(pl)}>
                        <Package className="h-3.5 w-3.5" /> Items
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Edit ${pl.name}`} onClick={() => openEdit(pl)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Delete ${pl.name}`} onClick={() => onDelete(pl)}>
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
        title={editing ? "Edit price list" : "New price list"}
        description={editing ? `Editing ${editing.name}` : "Create a new price list"}
        fields={fields}
        values={formValues}
        errors={formErrors}
        submitting={submitting}
        onChange={(name, value) => setFormValues((v) => ({ ...v, [name]: value }))}
        onSubmit={onSubmit}
      />

      <Dialog open={itemsOpen} onOpenChange={setItemsOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Products in {itemsList?.name}</DialogTitle>
            <DialogDescription>
              Set a price for each product. Leave blank to exclude a product from this list.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {allProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No products available. Create products first.</p>
            ) : (
              allProducts.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 rounded-md border border-border p-2">
                  <div>
                    <p className="text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.sku || "—"} · base {formatCurrency(p.unitPrice, p.currency)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="sr-only" htmlFor={`price-${p.id}`}>
                      Price for {p.name}
                    </Label>
                    <Input
                      id={`price-${p.id}`}
                      type="number"
                      className="w-28"
                      placeholder={String(p.unitPrice)}
                      value={draftItems[p.id] ?? ""}
                      onChange={(e) =>
                        setDraftItems((prev) => {
                          const next = { ...prev };
                          if (e.target.value === "") delete next[p.id];
                          else next[p.id] = e.target.value;
                          return next;
                        })
                      }
                    />
                  </div>
                </div>
              ))
            )}
          </div>
          {currentItems.length > 0 && (
            <p className="text-xs text-muted-foreground">{currentItems.length} item(s) currently configured.</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setItemsOpen(false)}>
              Cancel
            </Button>
            <Button type="button" disabled={savingItems} onClick={saveItems}>
              {savingItems ? "Saving…" : "Save items"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}