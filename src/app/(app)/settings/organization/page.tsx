"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Building2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/empty-state";
import { api, ApiError } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";

type Org = {
  id: string;
  name: string;
  industry: string;
  website: string;
  phone: string;
  address: string;
  currency: string;
};

export default function OrganizationSettingsPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [org, setOrg] = useState<Org | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const d = await api.get<{ organization: Org }>("/api/settings/organization");
      setOrg(d.organization);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load organization");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!org) return;
    setSaving(true);
    try {
      await api.patch("/api/settings/organization", {
        name: org.name,
        industry: org.industry,
        website: org.website,
        phone: org.phone,
        address: org.address,
        currency: org.currency,
      });
      toastSuccess({ description: "Organization updated" });
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/settings">
          <Button variant="ghost" size="icon" aria-label="Back to settings">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold">Organization settings</h1>
          <p className="text-sm text-muted-foreground">Manage your organization profile</p>
        </div>
      </div>

      {loading ? (
        <div className="h-96 animate-pulse rounded-lg bg-muted" />
      ) : error ? (
        <EmptyState
          icon={Building2}
          title="Failed to load organization"
          description={error}
          action={
            <Button variant="outline" size="sm" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : org ? (
        <Card>
          <CardHeader>
            <CardTitle>Organization profile</CardTitle>
            <CardDescription>Shown across the workspace</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="org-name">Name</Label>
                <Input id="org-name" value={org.name} onChange={(e) => setOrg({ ...org, name: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="org-industry">Industry</Label>
                <Input id="org-industry" value={org.industry} onChange={(e) => setOrg({ ...org, industry: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="org-website">Website</Label>
                <Input id="org-website" value={org.website} onChange={(e) => setOrg({ ...org, website: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="org-phone">Phone</Label>
                <Input id="org-phone" value={org.phone} onChange={(e) => setOrg({ ...org, phone: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="org-currency">Currency</Label>
                <select
                  id="org-currency"
                  className="h-9 rounded-md border border-input bg-card px-2 text-sm"
                  value={org.currency}
                  onChange={(e) => setOrg({ ...org, currency: e.target.value })}
                >
                  <option value="USD">USD</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="AED">AED</option>
                  <option value="SAR">SAR</option>
                </select>
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="org-address">Address</Label>
                <Input id="org-address" value={org.address} onChange={(e) => setOrg({ ...org, address: e.target.value })} />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" />
                  {saving ? "Saving…" : "Save changes"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
