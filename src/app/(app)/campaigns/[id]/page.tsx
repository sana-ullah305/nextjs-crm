"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Megaphone, Plus, Save, Trash2, Users, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { api, ApiError, type Campaign } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

const STATUS_BADGES: Record<string, "default" | "success" | "warning" | "secondary" | "destructive"> = {
  PLANNING: "secondary",
  ACTIVE: "success",
  COMPLETED: "default",
  ON_HOLD: "warning",
};

const MEMBER_STATUS_BADGES: Record<string, "default" | "success" | "warning" | "secondary" | "destructive"> = {
  ADDED: "secondary",
  ENGAGED: "default",
  CONVERTED: "success",
  LOST: "destructive",
};

type Member = {
  id: string;
  status: string;
  lead: { id: string; firstName: string; lastName: string; email: string } | null;
  contact: { id: string; firstName: string; lastName: string; email: string } | null;
  deal: { id: string; name: string; value: number } | null;
};

type CampaignDetail = Campaign & { _count?: { members: number } };

type Option = { id: string; name: string };

export default function CampaignDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();

  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", startDate: "", endDate: "", status: "PLANNING", budget: "0", cost: "0" });

  const [leads, setLeads] = useState<Option[]>([]);
  const [contacts, setContacts] = useState<Option[]>([]);
  const [deals, setDeals] = useState<Option[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [addValues, setAddValues] = useState({ leadId: "", contactId: "", dealId: "", status: "ADDED" });
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const c = await api.get<CampaignDetail>(`/api/campaigns/${id}`);
      setCampaign(c);
      setForm({
        name: c.name,
        description: c.description ?? "",
        startDate: c.startDate ? c.startDate.slice(0, 10) : "",
        endDate: c.endDate ? c.endDate.slice(0, 10) : "",
        status: c.status,
        budget: String(c.budget),
        cost: String(c.cost),
      });
      const m = await api.get<{ members: Member[] }>(`/api/campaigns/${id}/members?pageSize=100`);
      setMembers(m.members);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true);
      else setError(e instanceof ApiError ? e.message : "Failed to load campaign");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api.get<{ leads: { id: string; firstName: string; lastName: string }[] }>("/api/leads?pageSize=100")
      .then((d) => setLeads(d.leads.map((l) => ({ id: l.id, name: `${l.firstName} ${l.lastName}`.trim() }))))
      .catch(() => undefined);
    api.get<{ contacts: { id: string; firstName: string; lastName: string }[] }>("/api/contacts?pageSize=100")
      .then((d) => setContacts(d.contacts.map((c) => ({ id: c.id, name: `${c.firstName} ${c.lastName}`.trim() }))))
      .catch(() => undefined);
    api.get<{ deals: Option[] }>("/api/deals?pageSize=200")
      .then((d) => setDeals(d.deals.map((x) => ({ id: x.id, name: (x as { name: string }).name }))))
      .catch(() => undefined);
  }, []);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!campaign) return;
    setSaving(true);
    try {
      await api.patch(`/api/campaigns/${campaign.id}`, {
        name: form.name,
        description: form.description || undefined,
        startDate: form.startDate || undefined,
        endDate: form.endDate || undefined,
        status: form.status,
        budget: Number(form.budget || 0),
        cost: Number(form.cost || 0),
      });
      toastSuccess({ description: "Campaign updated" });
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
    if (!campaign) return;
    confirm({
      title: "Delete campaign",
      description: `Delete "${campaign.name}"? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/campaigns/${campaign.id}`);
          toastSuccess({ description: "Campaign deleted" });
          router.push("/campaigns");
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  async function onAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!campaign) return;
    if (!addValues.leadId && !addValues.contactId && !addValues.dealId) {
      toastError({ description: "Select a lead, contact, or deal" });
      return;
    }
    setAdding(true);
    try {
      await api.post(`/api/campaigns/${campaign.id}/members`, {
        leadId: addValues.leadId || undefined,
        contactId: addValues.contactId || undefined,
        dealId: addValues.dealId || undefined,
        status: addValues.status,
      });
      toastSuccess({ description: "Member added" });
      setAddOpen(false);
      setAddValues({ leadId: "", contactId: "", dealId: "", status: "ADDED" });
      await load();
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Add failed" });
    } finally {
      setAdding(false);
    }
  }

  async function onRemoveMember(memberId: string) {
    if (!campaign) return;
    confirm({
      title: "Remove member",
      description: "Remove this member from the campaign?",
      variant: "destructive",
      confirmText: "Remove",
      onConfirm: async () => {
        try {
          await api.delete(`/api/campaigns/${campaign.id}/members/${memberId}`);
          toastSuccess({ description: "Member removed" });
          await load();
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Remove failed" });
        }
      },
    });
  }

  if (notFound) {
    return (
      <EmptyState
        icon={Megaphone}
        title="Campaign not found"
        action={
          <Link href="/campaigns">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" /> Back to campaigns
            </Button>
          </Link>
        }
      />
    );
  }

  if (!campaign) {
    return error ? (
      <EmptyState icon={Megaphone} title="Failed to load campaign" description={error} />
    ) : (
      <div className="h-96 animate-pulse rounded-lg bg-muted" />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/campaigns">
          <Button variant="ghost" size="icon" aria-label="Back to campaigns">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{campaign.name}</h1>
          <p className="text-sm text-muted-foreground">{campaign._count?.members ?? members.length} members</p>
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
            <CardTitle>Edit campaign</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSave} className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="c-name">Name</Label>
                <Input id="c-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="c-status">Status</Label>
                <select
                  id="c-status"
                  className="h-9 rounded-md border border-input bg-card px-2 text-sm"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  <option value="PLANNING">Planning</option>
                  <option value="ACTIVE">Active</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="ON_HOLD">On hold</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="c-start">Start date</Label>
                <Input id="c-start" type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="c-end">End date</Label>
                <Input id="c-end" type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="c-budget">Budget</Label>
                <Input id="c-budget" type="number" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="c-cost">Cost</Label>
                <Input id="c-cost" type="number" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="c-desc">Description</Label>
                <Textarea id="c-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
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
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground uppercase">Status</p>
              <Badge variant={STATUS_BADGES[campaign.status] ?? "outline"}>{campaign.status}</Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase">Budget</p>
              <p className="font-medium">${campaign.budget}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase">Cost</p>
              <p className="font-medium">${campaign.cost}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase">Dates</p>
              <p className="font-medium">
                {campaign.startDate ? formatDate(campaign.startDate) : "—"} – {campaign.endDate ? formatDate(campaign.endDate) : "—"}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-muted-foreground uppercase">Description</p>
              <p className="font-medium">{campaign.description || "—"}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-4 w-4" /> Members
            </CardTitle>
            <CardDescription>{members.length} members</CardDescription>
          </div>
          <Button size="sm" variant="outline" onClick={() => setAddOpen((v) => !v)}>
            <Plus className="h-4 w-4" /> Add member
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {addOpen && (
            <form onSubmit={onAddMember} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>Lead</Label>
                <select
                  className="h-9 rounded-md border border-input bg-card px-2 text-sm"
                  value={addValues.leadId}
                  onChange={(e) => setAddValues({ ...addValues, leadId: e.target.value, contactId: "", dealId: "" })}
                >
                  <option value="">— None —</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Contact</Label>
                <select
                  className="h-9 rounded-md border border-input bg-card px-2 text-sm"
                  value={addValues.contactId}
                  onChange={(e) => setAddValues({ ...addValues, contactId: e.target.value, leadId: "", dealId: "" })}
                >
                  <option value="">— None —</option>
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Deal</Label>
                <select
                  className="h-9 rounded-md border border-input bg-card px-2 text-sm"
                  value={addValues.dealId}
                  onChange={(e) => setAddValues({ ...addValues, dealId: e.target.value, leadId: "", contactId: "" })}
                >
                  <option value="">— None —</option>
                  {deals.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label>Status</Label>
                <select
                  className="h-9 rounded-md border border-input bg-card px-2 text-sm"
                  value={addValues.status}
                  onChange={(e) => setAddValues({ ...addValues, status: e.target.value })}
                >
                  <option value="ADDED">Added</option>
                  <option value="ENGAGED">Engaged</option>
                  <option value="CONVERTED">Converted</option>
                  <option value="LOST">Lost</option>
                </select>
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit" disabled={adding}>
                  {adding ? "Adding…" : "Add"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setAddOpen(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {members.length === 0 ? (
            <p className="text-sm text-muted-foreground">No members yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>
                      <p className="font-medium">
                        {m.lead ? `${m.lead.firstName} ${m.lead.lastName}`.trim() : m.contact ? `${m.contact.firstName} ${m.contact.lastName}`.trim() : m.deal?.name ?? "—"}
                      </p>
                      {(m.lead?.email || m.contact?.email) && (
                        <p className="text-xs text-muted-foreground">{m.lead?.email ?? m.contact?.email}</p>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{m.lead ? "Lead" : m.contact ? "Contact" : "Deal"}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={MEMBER_STATUS_BADGES[m.status] ?? "outline"}>{m.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" aria-label="Remove member" onClick={() => onRemoveMember(m.id)}>
                        <X className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
