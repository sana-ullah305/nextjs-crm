"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CalendarClock, CheckSquare, Save, Trash2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/ui/empty-state";
import { api, ApiError } from "@/lib/api-client";
import { formatDateTime, relativeDue } from "@/lib/format";
import { useToast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm-dialog";

const PRIORITY_BADGE: Record<string, "destructive" | "warning" | "default" | "secondary"> = {
  URGENT: "destructive",
  HIGH: "warning",
  MEDIUM: "default",
  LOW: "secondary",
};

type TaskDetail = {
  id: string;
  title: string;
  description: string;
  type: string;
  priority: string;
  status: string;
  dueAt: string | null;
  reminderAt: string | null;
  recurInterval: string | null;
  recurUntil: string | null;
  relatedType: string | null;
  relatedId: string | null;
  completedAt: string | null;
  createdAt: string;
  assignedUser: { id: string; name: string; avatarColor: string } | null;
  createdBy: { id: string; name: string; avatarColor: string } | null;
};

type UserOption = { id: string; name: string };

export default function TaskDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const { success: toastSuccess, error: toastError } = useToast();
  const { confirm } = useConfirm();

  const [task, setTask] = useState<TaskDetail | null>(null);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: "", description: "", type: "TODO", priority: "MEDIUM", status: "PENDING",
    dueAt: "", reminderAt: "", recurInterval: "", recurUntil: "", assignedUserId: "",
  });

  const load = useCallback(async () => {
    setError("");
    try {
      const data = await api.get<{ tasks: TaskDetail[] }>(`/api/tasks/${id}?pageSize=1`);
      const t = data.tasks?.[0];
      if (!t) { setNotFound(true); return; }
      setTask(t);
      setForm({
        title: t.title,
        description: t.description,
        type: t.type,
        priority: t.priority,
        status: t.status,
        dueAt: t.dueAt ? t.dueAt.slice(0, 10) : "",
        reminderAt: t.reminderAt ? t.reminderAt.slice(0, 10) : "",
        recurInterval: t.recurInterval ?? "",
        recurUntil: t.recurUntil ? t.recurUntil.slice(0, 10) : "",
        assignedUserId: t.assignedUser?.id ?? "",
      });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setNotFound(true);
      else setError(e instanceof ApiError ? e.message : "Failed to load task");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    api.get<{ users: UserOption[] }>("/api/settings/users").then((d) => setUsers(d.users)).catch(() => undefined);
  }, []);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!task) return;
    setSaving(true);
    try {
      await api.patch(`/api/tasks/${task.id}`, {
        title: form.title,
        description: form.description,
        type: form.type,
        priority: form.priority,
        status: form.status,
        dueAt: form.dueAt || undefined,
        reminderAt: form.reminderAt || undefined,
        recurInterval: form.recurInterval || undefined,
        recurUntil: form.recurUntil || undefined,
        assignedUserId: form.assignedUserId || undefined,
      });
      toastSuccess({ description: "Task updated" });
      setEditing(false);
      await load();
      router.refresh();
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!task) return;
    confirm({
      title: "Delete task",
      description: `Delete "${task.title}"? This cannot be undone.`,
      variant: "destructive",
      confirmText: "Delete",
      onConfirm: async () => {
        try {
          await api.delete(`/api/tasks/${task.id}`);
          toastSuccess({ description: "Task deleted" });
          router.push("/tasks");
        } catch (e) {
          toastError({ description: e instanceof ApiError ? e.message : "Delete failed" });
        }
      },
    });
  }

  if (notFound) {
    return (
      <EmptyState
        icon={CheckSquare}
        title="Task not found"
        action={
          <Link href="/tasks">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" /> Back to tasks
            </Button>
          </Link>
        }
      />
    );
  }

  if (!task) {
    return error ? (
      <EmptyState icon={CheckSquare} title="Failed to load task" description={error} />
    ) : (
      <div className="h-96 animate-pulse rounded-lg bg-muted" />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/tasks">
          <Button variant="ghost" size="icon" aria-label="Back to tasks">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{task.title}</h1>
          <p className="text-sm text-muted-foreground">{task.type} · {task.priority} priority</p>
        </div>
        {!editing && (
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button variant="destructive" size="sm" onClick={onDelete}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>
        )}
      </div>

      {editing ? (
        <Card>
          <CardHeader>
            <CardTitle>Edit task</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSave} className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="t-title">Title</Label>
                <Input id="t-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="t-type">Type</Label>
                <select id="t-type" className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                  <option value="TODO">To-do</option>
                  <option value="CALL">Call</option>
                  <option value="MEETING">Meeting</option>
                  <option value="FOLLOW_UP">Follow-up</option>
                  <option value="EMAIL">Email</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="t-priority">Priority</Label>
                <select id="t-priority" className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="t-status">Status</Label>
                <select id="t-status" className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option value="PENDING">Pending</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="COMPLETED">Completed</option>
                  <option value="SKIPPED">Skipped</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="t-due">Due date</Label>
                <Input id="t-due" type="date" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="t-reminder">Reminder</Label>
                <Input id="t-reminder" type="date" value={form.reminderAt} onChange={(e) => setForm({ ...form, reminderAt: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="t-recur">Recur interval</Label>
                <select id="t-recur" className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={form.recurInterval} onChange={(e) => setForm({ ...form, recurInterval: e.target.value })}>
                  <option value="">None</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="t-recuruntil">Recur until</Label>
                <Input id="t-recuruntil" type="date" value={form.recurUntil} onChange={(e) => setForm({ ...form, recurUntil: e.target.value })} />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="t-assignee">Assign to</Label>
                <select id="t-assignee" className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={form.assignedUserId} onChange={(e) => setForm({ ...form, assignedUserId: e.target.value })}>
                  <option value="">— Unassigned —</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>{u.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="t-desc">Description</Label>
                <Textarea id="t-desc" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" /> {saving ? "Saving…" : "Save"}
                </Button>
                <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-muted-foreground uppercase">Status</p>
              <Badge variant={task.status === "COMPLETED" ? "success" : task.status === "SKIPPED" ? "secondary" : "default"}>{task.status}</Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase">Priority</p>
              <Badge variant={PRIORITY_BADGE[task.priority] ?? "default"}>{task.priority}</Badge>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase">Due date</p>
              <p className="flex items-center gap-1 font-medium">
                <CalendarClock className="h-3.5 w-3.5" />
                {task.dueAt ? formatDateTime(task.dueAt) : "—"}
              </p>
              {task.dueAt && task.status !== "COMPLETED" && task.status !== "SKIPPED" && (
                <p className="text-xs text-muted-foreground">{relativeDue(task.dueAt)}</p>
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase">Assigned to</p>
              {task.assignedUser ? (
                <span className="flex items-center gap-1.5">
                  <Avatar name={task.assignedUser.name} color={task.assignedUser.avatarColor} size="sm" />
                  {task.assignedUser.name}
                </span>
              ) : (
                <p className="font-medium">—</p>
              )}
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs text-muted-foreground uppercase">Description</p>
              <p className="font-medium whitespace-pre-wrap">{task.description || "—"}</p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
