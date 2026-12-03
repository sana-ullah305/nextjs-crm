"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Building2, Copy, Globe, MapPin, Phone, Paperclip, Trash2, FileText, ChevronLeft } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { api, ApiError } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";
import { MergeDialog } from "@/components/merge-dialog";
import { formatDateTime, timeAgo, formatFileSize } from "@/lib/format";
import { Chatter } from "@/components/chatter";
import { CustomFieldsSection } from "@/components/custom-fields-section";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";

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
  summary: string;
  category: string;
  notes: string;
  parent: { id: string; name: string } | null;
  owner: { id: string; name: string; avatarColor: string } | null;
  createdAt: string;
  contacts: { id: string; firstName: string; lastName: string; email: string; title: string; avatarColor: string }[];
};

type AttachmentItem = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  uploadedBy: { id: string; name: string } | null;
};

type Activity = {
  id: string;
  type: string;
  title: string;
  occurredAt: string;
  user: { name: string; avatarColor: string };
};

export default function CompanyDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [company, setCompany] = useState<Company | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [notFound, setNotFound] = useState(false);
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm, ConfirmDialog } = useConfirmDialog();
  const [mergeOpen, setMergeOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const load = useCallback(async () => {
    try {
      const c = await api.get<Company>(`/api/companies/${id}`);
      setCompany(c);
      const [acts, atts] = await Promise.all([
        api.get<{ activities: Activity[] }>(`/api/activities?companyId=${id}`),
        api.get<{ attachments: AttachmentItem[] }>(`/api/attachments?entityType=COMPANY&entityId=${id}`),
      ]);
      setActivities(acts.activities);
      setAttachments(atts.attachments);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true);
      else toastError({ description: e instanceof ApiError ? e.message : "Failed to load company" });
    }
  }, [id]);

  const uploadFileToEntity = useCallback(async (file: File, entityType: string, entityId: string) => {
    const formData = new FormData();
    formData.append("entityType", entityType);
    formData.append("entityId", entityId);
    formData.append("file", file);
    setUploadError("");
    const res = await fetch("/api/attachments", {
      method: "POST",
      credentials: "same-origin",
      body: formData,
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      throw new Error((payload as { error?: { message?: string } })?.error?.message ?? "Upload failed");
    }
  }, []);

  const handleUploadFiles = useCallback(
    async (files: FileList | null) => {
      if (!files?.length) return;
      setUploading(true);
      setUploadError("");
      try {
        for (let i = 0; i < files.length; i++) {
          await uploadFileToEntity(files[i], "COMPANY", id);
        }
        toastSuccess({ description: "Uploaded successfully" });
        void load();
      } catch (e) {
        setUploadError(e instanceof Error ? e.message : "Upload failed");
      } finally {
        setUploading(false);
      }
    },
    [id, toastSuccess, load, uploadFileToEntity]
  );

  const deleteAttachment = useCallback(
    async (attachmentId: string) => {
      confirm({
        title: "Delete attachment",
        description: "Delete this attachment? This cannot be undone.",
        variant: "destructive",
        confirmText: "Delete",
        onConfirm: async () => {
          const res = await fetch(`/api/attachments/${attachmentId}`, {
            method: "DELETE",
            credentials: "same-origin",
          });
          if (!res.ok) {
            const payload = await res.json().catch(() => ({}));
            setUploadError((payload as { error?: { message?: string } })?.error?.message ?? "Delete failed");
            toastError({ description: "Delete failed" });
            return;
          }
          toastSuccess({ description: "Deleted" });
          void load();
        },
      });
    },
    [confirm, toastSuccess, toastError, load]
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (notFound) {
    return (
      <EmptyState
        icon={Building2}
        title="Company not found"
        action={
          <Link href="/companies">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
          </Link>
        }
      />
    );
  }
  if (!company) return <div className="h-64 animate-pulse rounded-lg bg-muted" />;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/companies">
          <Button variant="ghost" size="icon" aria-label="Back to companies">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10">
          <Building2 className="h-6 w-6 text-primary" />
        </span>
        <div>
          <h1 className="text-2xl font-bold">{company.name}</h1>
          <p className="text-sm text-muted-foreground">
            {company.industry}
            {company.size ? ` · ${company.size} employees` : ""}
          </p>
        </div>
        <div className="ml-auto">
          <Button variant="outline" size="sm" onClick={() => setMergeOpen(true)}>
            <Copy className="h-4 w-4" /> Merge
          </Button>
        </div>
      </div>


      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
        <CardHeader>
        <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5 text-sm">
          {company.domain && (
          <p className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-muted-foreground" />
          {company.website ? (
            <a href={company.website} target="_blank" rel="noopener noreferrer" className="hover:underline">
            {company.domain}
            </a>
          ) : (
            company.domain
          )}
          </p>
          )}
          <p className="flex items-center gap-2">
          <Phone className="h-4 w-4 text-muted-foreground" />
          {company.phone || "—"}
          </p>
          <p className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-muted-foreground" />
          {[company.city, company.state, company.country].filter(Boolean).join(", ") || "—"}
          </p>
          {company.category && (
          <p className="flex items-center gap-2">
          <Badge variant="secondary">{company.category}</Badge>
          </p>
          )}
          {company.parent && (
          <p className="flex items-center gap-2">
          <ChevronLeft className="h-4 w-4 text-muted-foreground" />
          <span className="text-muted-foreground">Parent: </span>
          <Link href={`/companies/${company.parent.id}`} className="hover:underline">
            {company.parent.name}
          </Link>
          </p>
          )}
          <p className="text-xs text-muted-foreground">Owner: {company.owner?.name ?? "Unassigned"}</p>
        </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Associated contacts ({company.contacts.length})</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {company.contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No contacts linked to this company yet.</p>
            ) : (
              company.contacts.map((c) => (
                <Link
                  key={c.id}
                  href={`/contacts/${c.id}`}
                  className="flex items-center gap-2.5 rounded-md border border-border p-2.5 hover:bg-muted/50"
                >
                  <Avatar name={`${c.firstName} ${c.lastName}`} color={c.avatarColor} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {c.firstName} {c.lastName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{c.title || c.email}</p>
                  </div>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {company.notes && (
        <Card>
          <CardHeader>
            <CardTitle>Notes</CardTitle>
          </CardHeader>
          <CardContent className="prose prose-sm max-w-none whitespace-pre-wrap">
            {company.notes}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex items-center justify-between">
          <CardTitle>Attachments</CardTitle>
          {uploadError && <span className="text-xs text-destructive" role="alert">{uploadError}</span>}
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex gap-2">
            <input
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={(e) => void handleUploadFiles(e.target.files)}
              disabled={uploading}
              className="sr-only"
              id="company-upload"
            />
            <label htmlFor="company-upload" className="flex items-center gap-2 rounded-md border border-input bg-input px-3 py-2 text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
              <Paperclip className="h-4 w-4" />
              {uploading ? "Uploading…" : "Upload files"}
            </label>
          </div>
          {attachments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No attachments yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {attachments.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2 text-sm">
                  <a
                    href={`/api/attachments/${a.id}`}
                    download
                    className="min-w-0 flex-1 truncate hover:underline"
                    title={a.originalName}
                  >
                    {a.originalName}
                  </a>
                  <span className="text-xs text-muted-foreground">{formatFileSize(a.size)} · {a.mimeType}</span>
                  <button
                    onClick={() => void deleteAttachment(a.id)}
                    className="text-xs text-muted-foreground hover:text-destructive underline"
                    aria-label={`Delete ${a.originalName}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
        </CardHeader>
        <CardContent>
          {activities.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No company activity recorded.</p>
          ) : (
            <ol className="relative space-y-4 border-l border-border pl-5">
              {activities.map((a) => (
                <li key={a.id} className="relative">
                  <span className="absolute top-1.5 -left-[26px] h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-background" />
                  <p className="text-sm font-medium">{a.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {a.user.name} · {formatDateTime(a.occurredAt)} ({timeAgo(a.occurredAt)})
                  </p>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
      <CustomFieldsSection entityType="company" entityId={id} />
      <Chatter entityType="COMPANY" entityId={id} />
      <MergeDialog open={mergeOpen} onOpenChange={setMergeOpen} sourceType="company" sourceId={id} />
      {ConfirmDialog}
    </div>
  );
}

