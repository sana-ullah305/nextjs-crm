"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Send, User, AtSign } from "lucide-react";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

type ChatterUser = { id: string; name: string; email: string; avatarColor: string; role: string };
type ChatterMessage = {
  id: string;
  content: string;
  mentions: string[];
  createdAt: string;
  author: { id: string; name: string; avatarColor: string };
};

type Props = {
  entityType: string;
  entityId: string;
};

export function Chatter({ entityType, entityId }: Props) {
  const [messages, setMessages] = useState<ChatterMessage[]>([]);
  const [users, setUsers] = useState<ChatterUser[]>([]);
  const [content, setContent] = useState("");
  const [suggestions, setSuggestions] = useState<ChatterUser[]>([]);
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadUsers = useCallback(async () => {
    try {
      const d = await api.get<{ users: ChatterUser[] }>("/api/users");
      setUsers(d.users);
    } catch {
      // Mentions still work; autocomplete just won't suggest.
    }
  }, []);

  const loadMessages = useCallback(async () => {
    try {
      const d = await api.get<{ items: ChatterMessage[] }>(
        `/api/chatter?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`
      );
      setMessages(d.items);
    } catch {
      // swallow
    }
  }, [entityType, entityId]);

  useEffect(() => {
    void loadUsers();
    void loadMessages();
    pollRef.current = setInterval(() => {
      void loadMessages();
    }, 4000);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [loadUsers, loadMessages]);

  // Mention autocomplete: trigger on '@' followed by word characters.
  const onChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setContent(e.target.value);
      const val = e.target.value;
      const at = val.lastIndexOf("@");
      const tail = at >= 0 ? val.slice(at) : "";
      const match = tail.match(/^@([A-Za-z0-9_.-]*)$/);
      if (at >= 0 && match) {
        const q = match[1];
        const filtered = users.filter(
          (u) => u.name.toLowerCase().includes(q.toLowerCase()) || u.email.toLowerCase().includes(q.toLowerCase())
        );
        setSuggestions(filtered.slice(0, 8));
        setSuggestionIndex(0);
      } else {
        setSuggestions([]);
      }
    },
    [users]
  );

  const insertMention = useCallback(
    (user: ChatterUser) => {
      const val = content;
      const at = val.lastIndexOf("@");
      if (at < 0) return;
      const before = val.slice(0, at);
      const after = val.slice(val.length);
      const mentionText = `@${user.name} `;
      setContent(before + mentionText + after);
      setSuggestions([]);
      setTimeout(() => textareaRef.current?.focus(), 0);
    },
    [content]
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (suggestions.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSuggestionIndex((i) => (i + 1) % suggestions.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSuggestionIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
      } else if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        insertMention(suggestions[suggestionIndex]);
      } else if (e.key === "Escape") {
        setSuggestions([]);
      }
    },
    [suggestions, suggestionIndex, insertMention]
  );

  const onSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!content.trim()) return;
      setSubmitting(true);
      try {
        await api.post("/api/chatter", { entityType, entityId, content });
        setContent("");
        setSuggestions([]);
        void loadMessages();
      } catch (err) {
        alert(err instanceof Error ? err.message : "Failed to post message");
      } finally {
        setSubmitting(false);
      }
    },
    [content, entityType, entityId, loadMessages]
  );

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch {
      return iso;
    }
  };

  return (
    <Card className="mt-6">
      <CardHeader className="flex items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <AtSign className="h-4 w-4" /> Chatter
        </CardTitle>
        <Badge variant="secondary">
          {messages.length} message{messages.length !== 1 ? "s" : ""}
        </Badge>
      </CardHeader>
      <CardContent className="p-3 space-y-3">
        <div className="border border-border rounded-lg bg-muted/50 p-3 max-h-[50vh] overflow-y-auto">
          {loading ? (
            <p className="text-xs text-muted-foreground text-center">Loading…</p>
          ) : messages.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center">No messages yet. Start the conversation.</p>
          ) : (
            <div className="space-y-2">
              {messages.map((m) => (
                <div key={m.id} className="flex gap-2">
                  <Avatar name={m.author.name} color={m.author.avatarColor} size="sm" className="shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-muted-foreground">{m.author.name}</p>
                    <p className="text-sm break-words leading-snug">{m.content}</p>
                    {m.mentions.length > 0 && (
                      <p className="text-xs text-muted-foreground">
                        Mentions: {m.mentions.map((mid) => {
                          const u = users.find((x) => x.id === mid);
                          return u ? <span key={u.id} className="mr-1">@{u.name}</span> : null;
                        })}
                      </p>
                    )}
                    <p className="text-[10px] text-muted-foreground">{formatTime(m.createdAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={onSubmit} className="space-y-2 pt-2 border-t border-border">
          <div className="relative">
            <Textarea
              ref={textareaRef}
              placeholder="Write a message… (@mention a teammate)"
              value={content}
              onChange={onChange}
              onKeyDown={onKeyDown}
              rows={2}
              className="resize-none disabled:opacity-80"
              disabled={submitting}
            />
            {suggestions.length > 0 && (
              <div className="absolute left-0 right-0 mt-1 z-20 bg-popover border border-border rounded-md shadow-lg overflow-hidden max-h-48">
                {suggestions.map((u, i) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => void insertMention(u)}
                    className={`w-full text-left flex items-center gap-2 px-3 py-2 text-sm ${
                      i === suggestionIndex ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
                    }`}
                  >
                    <User className="h-4 w-4 shrink-0" />
                    <span className="font-medium">{u.name}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{u.role}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              Mention teammates with @name
            </span>
            <Button type="submit" disabled={submitting || !content.trim()} className="px-3 py-1.5 text-sm">
              <Send className="h-3 w-3 mr-1" /> Send
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
