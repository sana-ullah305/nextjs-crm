import { cn } from "@/lib/cn";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type React from "react";

export type FieldDef = {
  name: string;
  label: string;
  type?: "text" | "textarea" | "select" | "date" | "number";
  options?: Array<{ label: string; value: string }>;
  required?: boolean;
  placeholder?: string;
  defaultValue?: string | number;
  colSpan?: 1 | 2 | 3;
};

export type FieldErrors = Record<string, string>;

export function FormField({
  field,
  value,
  error,
  onChange,
}: {
  field: FieldDef;
  value: string;
  error?: string;
  onChange: (name: string, value: string) => void;
}) {
  const id = `field-${field.name}`;
  return (
    <div className={cn("flex flex-col gap-1.5", field.colSpan === 2 && "sm:col-span-2", field.colSpan === 3 && "sm:col-span-3", field.type === "textarea" && "sm:col-span-3")}>
      <Label htmlFor={id}>
        {field.label}
        {field.required && <span className="text-destructive ml-0.5">*</span>}
      </Label>
      {field.type === "textarea" ? (
        <Textarea
          id={id}
          name={field.name}
          value={value}
          placeholder={field.placeholder}
          onChange={(e) => onChange(field.name, e.target.value)}
          aria-invalid={Boolean(error)}
        />
      ) : field.type === "select" ? (
        <Select value={value} onValueChange={(v) => onChange(field.name, v)}>
          <SelectTrigger id={id} aria-invalid={Boolean(error)}>
            <SelectValue placeholder={field.placeholder ?? "Select…"} />
          </SelectTrigger>
          <SelectContent>
            {(field.options ?? []).map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Input
          id={id}
          name={field.name}
          type={field.type === "date" ? "date" : field.type === "number" ? "number" : "text"}
          value={value}
          placeholder={field.placeholder}
          onChange={(e) => onChange(field.name, e.target.value)}
          aria-invalid={Boolean(error)}
        />
      )}
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export type EntityFormVariant = "dialog" | "sheet";

export type EntityFormProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  fields: FieldDef[];
  values: Record<string, string>;
  errors?: FieldErrors;
  submitting?: boolean;
  submitLabel?: string;
  warning?: string;
  children?: React.ReactNode;
  className?: string;
  variant?: EntityFormVariant;
  onChange: (name: string, value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
};

export function EntityForm({
  open,
  onOpenChange,
  title,
  description,
  fields,
  values,
  errors = {},
  submitting = false,
  submitLabel = "Save",
  warning,
  children,
  className,
  variant = "sheet",
  onChange,
  onSubmit,
}: EntityFormProps) {
  const header = (
    <>
      {variant === "sheet" ? (
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          {description && <SheetDescription>{description}</SheetDescription>}
        </SheetHeader>
      ) : (
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
      )}
    </>
  );

  const footer = (
    <>
      {variant === "sheet" ? (
        <SheetFooter className="mt-auto shrink-0 border-t border-border bg-card">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving…" : submitLabel}
          </Button>
        </SheetFooter>
      ) : (
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Saving…" : submitLabel}
          </Button>
        </DialogFooter>
      )}
    </>
  );

  if (variant === "sheet") {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className={cn("flex h-full w-full flex-col sm:max-w-2xl", className)}>
          <form onSubmit={onSubmit} className="flex h-full min-h-0 flex-col">
            {header}
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {warning && (
                <div className="mb-4 flex gap-3 rounded-md border border-warning/40 bg-warning/10 p-3" role="alert">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-warning mt-0.5" />
                  <p className="text-sm text-warning">{warning}</p>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-3">
                {fields.map((f) => (
                  <FormField
                    key={f.name}
                    field={f}
                    value={values[f.name] ?? f.defaultValue?.toString() ?? ""}
                    error={errors[f.name]}
                    onChange={onChange}
                  />
                ))}
              </div>
              {children && <div className="mt-6">{children}</div>}
            </div>
            {footer}
          </form>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("max-h-[85vh] overflow-y-auto sm:max-w-2xl", className)}>
        <form onSubmit={onSubmit} className="grid gap-4">
          {header}
          {warning && (
            <div className="flex gap-3 rounded-md border border-warning/40 bg-warning/10 p-3" role="alert">
              <AlertTriangle className="h-5 w-5 shrink-0 text-warning mt-0.5" />
              <p className="text-sm text-warning">{warning}</p>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((f) => (
              <FormField
                key={f.name}
                field={f}
                value={values[f.name] ?? f.defaultValue?.toString() ?? ""}
                error={errors[f.name]}
                onChange={onChange}
              />
            ))}
          </div>
          {children && <div className="mt-4">{children}</div>}
          {footer}
        </form>
      </DialogContent>
    </Dialog>
  );
}
