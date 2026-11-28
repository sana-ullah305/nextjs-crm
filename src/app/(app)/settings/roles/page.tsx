"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api-client";

export default function RolesPage() {
  const [roles, setRoles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetchRoles();
  }, []);
  async function fetchRoles() {
    try {
      const res = await api<{ data: any[] }>("/api/settings/roles");
      setRoles(res.data);
    } catch (e) {
      console.error("Failed to fetch roles", e);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Roles & Permissions</h1>
        <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm font-medium">+ Create Role</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border-slate-200">
          <thead>
            <tr className="bg-slate-50 text-slate-600 text-sm">
              <th className="p-3 font-medium">Role Name</th>
              <th className="p-3 font-medium">Description</th>
              <th className="p-3 font-medium">Users</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((role) => (
              <tr key={role.id} className="hover:bg-slate-50">
                <td className="p-3 text-slate-900">{role.name}</td>
                <td className="p-3 text-slate-600">{role.description}</td>
                <td className="p-3 text-slate-900">{role.userCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
