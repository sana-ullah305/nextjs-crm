"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api-client";

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetchMeetings();
  }, []);
  async function fetchMeetings() {
    try {
      const res = await api<{ data: any[] }>("/api/meetings");
      setMeetings(res.data);
    } catch (e) {
      console.error("Failed to fetch meetings", e);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Meetings</h1>
        <button className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm font-medium">+ Schedule Meeting</button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse border-slate-200">
          <thead>
            <tr className="bg-slate-50 text-slate-600 text-sm">
              <th className="p-3 font-medium">Title</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium">Date</th>
              <th className="p-3 font-medium">Attendees</th>
            </tr>
          </thead>
          <tbody>
            {meetings.map((meeting) => (
              <tr key={meeting.id} className="hover:bg-slate-50">
                <td className="p-3 text-slate-900">{meeting.title}</td>
                <td className="p-3 text-slate-600">{meeting.status}</td>
                <td className="p-3 text-slate-900">{meeting.startTime}</td>
                <td className="p-3 text-slate-600">{meeting.attendeeCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
