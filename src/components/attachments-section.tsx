"use client";

import { useCallback, useEffect, useState } from "react";
import { Paperclip, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/api-client";
import { formatFileSize } from "@/lib/format";
import { useToast } from "@/components/ui/toast";

export type AttachmentItem = {
  id: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
  uploadedBy: { id: string; name: string } | null;
};

export type AttachmentsSectionProps = {
  entityType: "CONTACT" | "COMPANY" | "LEAD" | "DEAL" | "ACTIVITY" | "NOTE" | "EMAIL";
  entityId: string;
  title?: string;
  className?: string;
};

export function AttachmentsSection({ entityType, entityId, title = "Attachments", className = "" }: AttachmentsSectionProps) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ attachments: AttachmentItem[] }>(
        `/api/attachments?entityType=${entityType}&entityId=${entityId}`
      );
      setAttachments(data.attachments);
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Failed to load attachments" });
    }
  }, [entityType, entityId, toastError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function uploadFileToEntity(file: File) {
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
  }

  async function deleteAttachment(attachmentId: string) {
    setUploadError("");
    const res = await fetch(`/api/attachments/${attachmentId}`, {
      method: "DELETE",
      credentials: "same-origin",
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      setUploadError((payload as { error?: { message?: string } })?.error?.message ?? "Delete failed");
      return;
    }
    await load();
  }

  async function handleUploadFiles(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setUploadError("");
    try {
      for (let i = 0; i < files.length; i++) {
        await uploadFileToEntity(files[i]);
      }
      await load();
      toastSuccess({ description: `${files.length} file${files.length > 1 ? "s" : ""} uploaded` });
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card className={className}>
      <CardHeader className="flex items-center justify-between">
        <CardTitle>{title}</CardTitle>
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
            id={`${entityType.toLowerCase()}-upload-${entityId.slice(-8)}`}
          />
          <label
            htmlFor={`${entityType.toLowerCase()}-upload-${entityId.slice(-8)}`}
            className="flex items-center gap-2 rounded-md border border-input bg-input px-3 py-2 text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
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
                  className="min-w-0 flex-1 truncate hover:underline flex items-center gap-2"
                  title={a.originalName}
                >
                  <Paperclip className="h-4 w-4 text-muted-foreground" />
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
  );
}