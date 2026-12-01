"use client";

import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, ApiError } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";

type EntityType = "contact" | "company" | "lead" | "deal";

type CustomFieldDef = {
  id: string;
  entityType: string;
  name: string;
  dataType: string;
  options: string;
  isRequired: boolean;
  position: number;
};

type Props = {
  entityType: EntityType;
  entityId: string;
};

function parseOptions(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function CustomFieldsSection({ entityType, entityId }: Props) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [fields, setFields] = useState<CustomFieldDef[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [original, setOriginal] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api.get<{ fields: CustomFieldDef[]; values: Record<string, string> }>(
        `/api/settings/custom-field-values?entityType=${entityType}&entityId=${entityId}`
      );
      setFields(d.fields);
      setValues(d.values);
      setOriginal(d.values);
      setLoaded(true);
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Failed to load custom fields" });
    }
  }, [entityType, entityId, toastError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setSaving(true);
    try {
      await api.put("/api/settings/custom-field-values", {
        entityType,
        entityId,
        values,
      });
      setOriginal(values);
      toastSuccess({ description: "Custom fields saved" });
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Failed to save custom fields" });
    } finally {
      setSaving(false);
    }
  }

  if (loaded && fields.length === 0) return null;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Custom fields</CardTitle>
        {fields.length > 0 && (
          <Button size="sm" onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {!loaded && <p className="text-sm text-muted-foreground">Loading…</p>}
        {fields.map((f) => {
          const options = f.dataType === "SELECT" ? parseOptions(f.options) : [];
          const val = values[f.id] ?? "";
          return (
            <div key={f.id} className="grid gap-1">
              <Label htmlFor={`cf-${f.id}`} className="text-xs">
                {f.name}
                {f.isRequired && <span className="ml-1 text-destructive">*</span>}
              </Label>
              {f.dataType === "SELECT" ? (
                <select
                  id={`cf-${f.id}`}
                  className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm"
                  value={val}
                  onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
                >
                  <option value="">—</option>
                  {options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id={`cf-${f.id}`}
                  type={f.dataType === "NUMBER" ? "number" : f.dataType === "DATE" ? "date" : "text"}
                  value={val}
                  onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
                />
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}