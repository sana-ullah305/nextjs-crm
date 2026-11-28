"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api-client";

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetchCampaigns();
  }, []);
  async function fetchCampaigns() {
    try {
      const res = await api<{ data: any[] }>("/api/campaigns");
      setCampaigns(res.data);
    } catch (e) {
      console.error("Failed to fetch campaigns", e);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Campaigns</h1>
        <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm font-medium">+ Create Campaign</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border-slate-200">
          <thead>
            <tr className="bg-slate-50 text-slate-600 text-sm">
              <th className="p-3 font-medium">Name</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium text-right">Budget</th>
              <th className="p-3 font-medium">Start Date</th>
              <th className="p-3 font-medium">End Date</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map((campaign) => (
              <tr key={campaign.id} className="hover:bg-slate-50">
                <td className="p-3 text-slate-900">{campaign.name}</td>
                <td className="p-3 text-slate-600">{campaign.status}</td>
                <td className="p-3 text-slate-900 text-right">${campaign.budget}</td>
                <td className="p-3 text-slate-600">{campaign.startDate}</td>
                <td className="p-3 text-slate-600">{campaign.endDate}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
