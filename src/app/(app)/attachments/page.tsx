"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api-client";

export default function AttachmentsPage() {
  const [attachments, setAttachments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetchAttachments();
  }, []);
  async function fetchAttachments() {
    try {
      const res = await api<{ data: any[] }>("/api/attachments");
      setAttachments(res.data);
    } catch (e) {
      console.error("Failed to fetch attachments", e);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Attachments</h1>
        <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm font-medium">+ Upload File</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border-slate-200">
          <thead>
            <tr className="bg-slate-50 text-slate-600 text-sm">
              <th className="p-3 font-medium">File Name</th>
              <th className="p-3 font-medium">Type</th>
              <th className="p-3 font-medium text-right">Size</th>
              <th className="p-3 font-medium">Uploaded</th>
            </tr>
          </thead>
          <tbody>
            {attachments.map((attachment) => (
              <tr key={attachment.id} className="hover:bg-slate-50">
                <td className="p-3 text-slate-900">{attachment.fileName}</td>
                <td className="p-3 text-slate-600">{attachment.mimeType}</td>
                <td className="p-3 text-slate-900 text-right">{attachment.size} bytes</td>
                <td className="p-3 text-slate-900">{attachment.createdAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
