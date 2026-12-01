"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2, Paperclip, Search, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api-client";
import { formatFileSize, formatDateTime } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

const PAGE_SIZE = 50;

type Attachment = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  entityType: string;
  entityId: string;
  createdAt: string;
  uploadedBy: { id: string; name: string } | null;
};

const ENTITY_TYPES = ["CONTACT", "COMPANY", "LEAD", "DEAL", "ACTIVITY", "NOTE", "EMAIL"] as const;
type EntityType = (typeof ENTITY_TYPES)[number];

const ENTITY_LABELS: Record<EntityType, string> = {
  CONTACT: "Contact",
  COMPANY: "Company",
  LEAD: "Lead",
  DEAL: "Deal",
  ACTIVITY: "Activity",
  NOTE: "Note",
  EMAIL: "Email",
};

const ACCEPT_ATTR =
  "image/png,image/jpeg,image/jpg,image/gif,image/webp,image/svg+xml,application/pdf,application/msword,.docx,application/vnd.ms-excel,.xlsx,text/csv,text/plain,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt";

type EntityOption = { id: string; label: string };

function entityDisplayName(entityType: EntityType, o: EntityOption): string {
  return o.label || o.id;
}

async function fetchEntityOptions(entityType: EntityType, q: string): Promise<EntityOption[]> {
  const params = new URLSearchParams({ page: "1", pageSize: "25" });
  if (q) params.set("q", q);
  switch (entityType) {
    case "CONTACT": {
      const data = await api.get<{ contacts: Array<{ id: string; firstName: string; lastName: string; company?: { name: string } | null }> }>(
        `/api/contacts?${params.toString()}`
      );
      return data.contacts.map((c) => ({
        id: c.id,
        label: [c.firstName, c.lastName].filter(Boolean).join(" ") || c.id,
      }));
    }
    case "COMPANY": {
      const data = await api.get<{ companies: Array<{ id: string; name: string }> }>(
        `/api/companies?${params.toString()}`
      );
      return data.companies.map((c) => ({ id: c.id, label: c.name }));
    }
    case "LEAD": {
      const data = await api.get<{ leads: Array<{ id: string; firstName: string; lastName: string; email: string }> }>(
        `/api/leads?${params.toString()}`
      );
      return data.leads.map((l) => ({
        id: l.id,
        label: [l.firstName, l.lastName].filter(Boolean).join(" ") || l.email || l.id,
      }));
    }
    case "DEAL": {
      const data = await api.get<{ deals: Array<{ id: string; name: string }> }>(
        `/api/deals?${params.toString()}`
      );
      return data.deals.map((d) => ({ id: d.id, label: d.name }));
    }
    default:
      // ACTIVITY / NOTE / EMAIL: no dedicated list endpoint, fall back to manual ID.
      return [];
  }
}

function UploadModal({
  open,
  onOpenChange,
  onUploaded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded: () => void | Promise<void>;
}) {
  const { success: toastSuccess, error: toastError } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [entityType, setEntityType] = useState<EntityType>("CONTACT");
  const [entityId, setEntityId] = useState("");
  const [options, setOptions] = useState<EntityOption[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState("");

  const supportsPicker = entityType === "CONTACT" || entityType === "COMPANY" || entityType === "LEAD" || entityType === "DEAL";

  const loadOptions = useCallback(
    async (type: EntityType, q: string) => {
      setOptionsLoading(true);
      try {
        const opts = await fetchEntityOptions(type, q);
        setOptions(opts);
      } catch {
        setOptions([]);
      } finally {
        setOptionsLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setEntityType("CONTACT");
    setEntityId("");
    setOptions([]);
    setUploadError("");
    setProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (!supportsPicker) {
      setOptions([]);
      return;
    }
    void loadOptions(entityType, "");
  }, [open, entityType, supportsPicker, loadOptions]);

  function pickFile(f: File | null) {
    setFile(f);
    setUploadError("");
  }

  async function doUpload() {
    if (!file) {
      setUploadError("Choose a file to upload.");
      return;
    }
    if (!entityId.trim()) {
      setUploadError("Select or enter the entity ID.");
      return;
    }
    setUploading(true);
    setUploadError("");
    setProgress(0);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("entityType", entityType);
      formData.append("entityId", entityId.trim());

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", "/api/attachments");
        xhr.withCredentials = true;
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            setProgress(Math.round((e.loaded / e.total) * 100));
          }
        };
        xhr.onload = () => {
          let msg = "Upload failed";
          try {
            const payload = JSON.parse(xhr.responseText) as { error?: { message?: string } };
            if (payload?.error?.message) msg = payload.error.message;
          } catch {
            // ignore
          }
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(msg));
        };
        xhr.onerror = () => reject(new Error("Network error during upload"));
        xhr.send(formData);
      });

      setProgress(100);
      toastSuccess({ description: `${file.name} uploaded` });
      onOpenChange(false);
      await onUploaded();
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed");
      toastError({ description: e instanceof Error ? e.message : "Upload failed" });
    } finally {
      setUploading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (!uploading ? onOpenChange(o) : undefined)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload attachment</DialogTitle>
          <DialogDescription>
            Attach a file to a contact, company, lead, deal, or other record.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="attachment-file">File</Label>
            <input
              id="attachment-file"
              ref={fileInputRef}
              type="file"
              accept={ACCEPT_ATTR}
              className="sr-only"
              disabled={uploading}
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip className="h-4 w-4" />
                {file ? "Change file" : "Choose file"}
              </Button>
              {file ? (
                <span className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
                  <span className="truncate max-w-[16rem]" title={file.name}>{file.name}</span>
                  <span className="shrink-0">({formatFileSize(file.size)})</span>
                  {!uploading && (
                    <button
                      type="button"
                      className="shrink-0 text-muted-foreground hover:text-destructive"
                      aria-label="Remove selected file"
                      onClick={() => pickFile(null)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">No file selected</span>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Entity type</Label>
            <Select
              value={entityType}
              onValueChange={(v) => {
                setEntityType(v as EntityType);
                setEntityId("");
              }}
              disabled={uploading}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENTITY_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {ENTITY_LABELS[t]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>{ENTITY_LABELS[entityType]}</Label>
            {supportsPicker ? (
              <Select
                value={entityId}
                onValueChange={setEntityId}
                disabled={uploading || optionsLoading}
              >
                <SelectTrigger>
                  <SelectValue placeholder={optionsLoading ? "Loading…" : `Select ${ENTITY_LABELS[entityType].toLowerCase()}`} />
                </SelectTrigger>
                <SelectContent>
                  {options.length === 0 && !optionsLoading ? (
                    <div className="px-2 py-3 text-sm text-muted-foreground">No records found</div>
                  ) : (
                    options.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {entityDisplayName(entityType, o)}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            ) : (
              <Input
                value={entityId}
                onChange={(e) => setEntityId(e.target.value)}
                placeholder={`${ENTITY_LABELS[entityType]} ID`}
                disabled={uploading}
              />
            )}
          </div>

          {uploading && (
            <div className="space-y-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground text-right">{progress}%</p>
            </div>
          )}

          {uploadError && (
            <p className="text-sm text-destructive" role="alert">{uploadError}</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" disabled={uploading} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={uploading || !file} onClick={() => void doUpload()}>
            {uploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Uploading…
              </>
            ) : (
              <>
                <Upload className="h-4 w-4" />
                Upload
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AttachmentsPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const [uploadOpen, setUploadOpen] = useState(false);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (entityType) params.set("entityType", entityType);
      if (debouncedQ) params.set("q", debouncedQ);
      const data = await api.get<{ attachments: Attachment[]; total: number }>(
        `/api/attachments?${params.toString()}`
      );
      setAttachments(data.attachments);
      setTotal(data.total);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load attachments");
    } finally {
      setLoading(false);
    }
  }, [page, entityType, debouncedQ]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onDelete(a: Attachment) {
    confirm({
      title: "Delete attachment",
      description: `Delete "${a.originalName}"? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/attachments/${a.id}`);
          toastSuccess({ description: "Attachment deleted" });
          await load();
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  const entityBadge = useMemo(() => entityType, [entityType]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Attachments</h1>
          <p className="text-sm text-muted-foreground">
            {loading ? "Loading…" : `${total} file${total === 1 ? "" : "s"}`}
          </p>
        </div>
        <Button onClick={() => setUploadOpen(true)}>
          <Upload className="h-4 w-4" />
          Upload
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1 max-w-md">
          <Search className="absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search by file name…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search attachments"
          />
        </div>
        <select
          className="h-9 rounded-md border border-input bg-card px-2 text-sm"
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by entity type"
        >
          <option value="">All entity types</option>
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>{ENTITY_LABELS[t]}</option>
          ))}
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
          <EmptyState className="m-4 border-0" icon={Paperclip} title="Failed to load attachments" description={error} />
        ) : attachments.length === 0 ? (
          <EmptyState
            className="m-4 border-0"
            icon={Paperclip}
            title={debouncedQ || entityBadge ? "No attachments match your filters" : "No attachments yet"}
            description={
              debouncedQ || entityBadge
                ? "Try a different search or clear filters."
                : "Upload files to contacts, companies, leads, deals, and more."
            }
            action={
              !debouncedQ && !entityBadge ? (
                <Button size="sm" onClick={() => setUploadOpen(true)}>
                  <Upload className="h-4 w-4" />
                  Upload file
                </Button>
              ) : undefined
            }
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Filename</TableHead>
                <TableHead className="hidden md:table-cell">Type</TableHead>
                <TableHead className="hidden lg:table-cell">Size</TableHead>
                <TableHead className="hidden lg:table-cell">Entity</TableHead>
                <TableHead className="hidden md:table-cell">Uploaded by</TableHead>
                <TableHead className="hidden md:table-cell">Date</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {attachments.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>
                    <a
                      href={`/api/attachments/${a.id}`}
                      download
                      className="flex items-center gap-2 font-medium hover:underline min-w-0"
                      title={a.originalName}
                    >
                      <Paperclip className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="truncate">{a.originalName}</span>
                    </a>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <span className="text-xs text-muted-foreground">{a.mimeType || "—"}</span>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                    {formatFileSize(a.size)}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <Badge variant="outline">{a.entityType}</Badge>
                    <span className="ml-2 text-xs text-muted-foreground">{a.entityId.slice(-8)}</span>
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {a.uploadedBy?.name ?? "—"}
                  </TableCell>
                  <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                    {formatDateTime(a.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" aria-label={`Download ${a.originalName}`} onClick={() => {
                        const link = document.createElement("a");
                        link.href = `/api/attachments/${a.id}`;
                        link.download = a.originalName;
                        document.body.appendChild(link);
                        link.click();
                        link.remove();
                      }}>
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" aria-label={`Delete ${a.originalName}`} onClick={() => onDelete(a)}>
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

      <UploadModal
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        onUploaded={async () => {
          setPage(1);
          await load();
        }}
      />
    </div>
  );
}