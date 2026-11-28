"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api-client";

export default function SalesTeamsPage() {
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetchTeams();
  }, []);
  async function fetchTeams() {
    try {
      const res = await api<{ data: any[] }>("/api/settings/sales-teams");
      setTeams(res.data);
    } catch (e) {
      console.error("Failed to fetch sales teams", e);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Sales Teams</h1>
        <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm font-medium">+ Create Team</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border-slate-200">
          <thead>
            <tr className="bg-slate-50 text-slate-600 text-sm">
              <th className="p-3 font-medium">Team Name</th>
              <th className="p-3 font-medium">Members</th>
              <th className="p-3 font-medium text-right">Total Deals</th>
              <th className="p-3 font-medium text-right">Total Revenue</th>
            </tr>
          </thead>
          <tbody>
            {teams.map((team) => (
              <tr key={team.id} className="hover:bg-slate-50">
                <td className="p-3 text-slate-900">{team.name}</td>
                <td className="p-3 text-slate-600">{team.memberCount}</td>
                <td className="p-3 text-slate-900 text-right">{team.dealCount}</td>
                <td className="p-3 text-slate-900 text-right">${team.totalRevenue}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
