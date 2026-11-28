"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api-client";

export default function CallsPage() {
  const [calls, setCalls] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetchCalls();
  }, []);
  async function fetchCalls() {
    try {
      const res = await api<{ data: any[] }>("/api/calls");
      setCalls(res.data);
    } catch (e) {
      console.error("Failed to fetch calls", e);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Calls</h1>
        <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm font-medium">+ Log Call</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border-slate-200">
          <thead>
            <tr className="bg-slate-50 text-slate-600 text-sm">
              <th className="p-3 font-medium">Contact</th>
              <th className="p-3 font-medium">Type</th>
              <th className="p-3 font-medium">Duration</th>
              <th className="p-3 font-medium">Date</th>
            </tr>
          </thead>
          <tbody>
            {calls.map((call) => (
              <tr key={call.id} className="hover:bg-slate-50">
                <td className="p-3 text-slate-900">{call.contactName}</td>
                <td className="p-3 text-slate-600">{call.direction}</td>
                <td className="p-3 text-slate-900">{call.duration} min</td>
                <td className="p-3 text-slate-900">{call.calledAt}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
