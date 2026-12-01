"use client";

import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, KanbanSquare, Plus, Settings2, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { DealForm } from "@/components/deal-form";
import { EntityForm, type FieldDef, type FieldErrors } from "@/components/entity-form";
import { BulkActionBar } from "@/components/bulk-action-bar";

import { api, ApiError, validationDetails } from "@/lib/api-client";
import { formatCompactCurrency } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useToast } from "@/components/ui/toast";
import { SavedFilters } from "@/components/saved-filters";

type Deal = {
  id: string;
  name: string;
  value: number;
  status: string;
  probability: number;
  expectedCloseDate: string | null;
  nextStep: string;
  contact: { id: string; firstName: string; lastName: string; avatarColor: string } | null;
  company: { id: string; name: string } | null;
  owner: { id: string; name: string; avatarColor: string } | null;
  stage: { id: string; name: string; position: number; type: string; probability: number };
};

type Pipeline = {
  id: string;
  name: string;
  isDefault: boolean;
  stages: { id: string; name: string; position: number; type: string; probability: number }[];
};

export default function PipelinePage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [pipelines, setPipelines] = useState<Pipeline[]>([]);
  const [activePipelineId, setActivePipelineId] = useState("");
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [formOpen, setFormOpen] = useState(false);
  const [formErrors, setFormErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const currentFilters = useMemo(() => {
    const filters: Record<string, unknown> = {};
    if (activePipelineId) filters.pipelineId = activePipelineId;
    return filters;
  }, [activePipelineId]);

  function onLoadFilter(filters: Record<string, unknown>) {
    if (filters.pipelineId !== undefined) setActivePipelineId(filters.pipelineId as string);
  }

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState("");
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const movedRef = useRef(false);
  const router = useRouter();

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) =>
      prev.size === deals.length ? new Set() : new Set(deals.map((d) => d.id))
    );
  }

  const activePipeline = pipelines.find((p) => p.id === activePipelineId) ?? pipelines[0];

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const pipes = await api.get<{ pipelines: Pipeline[] }>("/api/settings/pipelines");
      setPipelines(pipes.pipelines);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load pipelines");
    }
  }, []);

  const loadDeals = useCallback(async () => {
    if (!activePipeline) return;
    try {
      const data = await api.get<{ deals: Deal[] }>(`/api/deals?pipelineId=${activePipeline.id}&status=OPEN&pageSize=200`);
      setDeals(data.deals);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load deals");
    } finally {
      setLoading(false);
    }
  }, [activePipeline]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (pipelines.length > 0 && !activePipelineId) {
      setActivePipelineId(pipelines.find((p) => p.isDefault)?.id ?? pipelines[0]!.id);
    }
  }, [pipelines, activePipelineId]);

  const searchParams = useSearchParams();

  useEffect(() => {
    void loadDeals();
  }, [loadDeals]);

  useEffect(() => {
    const dealId = searchParams.get("deal") || "";
    setHighlightedId(dealId);
    if (dealId && cardRefs.current[dealId]) {
      void cardRefs.current[dealId]!.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [searchParams, cardRefs]);

  async function moveDeal(dealId: string, stageId: string) {
    const deal = deals.find((d) => d.id === dealId);
    if (!deal || deal.stage.id === stageId) return;
    setDeals((ds) =>
      ds.map((d) =>
        d.id === dealId
          ? {
              ...d,
              stage:
                activePipeline?.stages.find((s) => s.id === stageId) ?? d.stage,
            }
          : d
      )
    );
    try {
      await api.patch(`/api/deals/${dealId}?action=move`, { stageId });
      toastSuccess({ description: "Deal moved" });
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Move failed" });
      await loadDeals();
    }
  }

  useEffect(() => {
    function onDropGlobal() {
      setDraggingId(null);
      setDragOverStage(null);
    }
    window.addEventListener("dragend", onDropGlobal);
    return () => window.removeEventListener("dragend", onDropGlobal);
  }, []);

  async function createDeal(values: {
    name: string;
    value: string;
    stageId: string;
    expectedCloseDate: string;
    nextStep: string;
    ownerId: string;
    contactId: string;
    companyId: string;
  }) {
    setSubmitting(true);
    setFormErrors({});
    try {
      await api.post("/api/deals", {
        name: values.name,
        value: Number(values.value || 0),
        stageId: values.stageId || activePipeline?.stages[0]?.id,
        contactId: values.contactId || undefined,
        companyId: values.companyId || undefined,
        ownerId: values.ownerId || undefined,
        expectedCloseDate: values.expectedCloseDate || undefined,
        nextStep: values.nextStep,
      });
      setFormOpen(false);
      toastSuccess({ description: "Deal created" });
      await loadDeals();
    } catch (e) {
      setFormErrors(validationDetails(e));
      toastError({ description: e instanceof ApiError ? e.message : "Save failed" });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="h-96 animate-pulse rounded-lg bg-muted" />;
  }

  if (!activePipeline) {
    return (
      <EmptyState
        icon={Settings2}
        title="No pipelines configured"
        description="An admin needs to create a pipeline with stages in Settings."
      />
    );
  }

  const openStages = activePipeline.stages
    .slice()
    .sort((a, b) => a.position - b.position)
    .filter((s) => s.type === "OPEN");
  const wonCount = deals.filter((d) => d.status === "WON").length;

  const totalByStage = (stageId: string) =>
    deals.filter((d) => d.stage.id === stageId).reduce((s, d) => s + d.value, 0);

  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Pipeline</h1>
          <p className="text-sm text-muted-foreground">
            Drag deals between stages. {deals.length} open deals ·{" "}
            {formatCompactCurrency(deals.reduce((s, d) => s + d.value, 0))}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            className="h-9 rounded-md border border-input bg-card px-2 text-sm"
            value={activePipelineId}
            onChange={(e) => setActivePipelineId(e.target.value)}
            aria-label="Select pipeline"
          >
            {pipelines.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <SavedFilters
            entity="deals"
            currentFilters={currentFilters}
            onLoadFilter={onLoadFilter}
          />
          <a
            href={`/api/deals/export?pipelineId=${activePipelineId}`}
            download
            className="inline-flex h-8 items-center justify-center gap-2 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted"
          >
            <Download className="h-4 w-4" /> Export CSV
          </a>
          <div className="flex gap-2">
            <Link href="/deals/trash"><Button variant="outline" size="sm"><Trash2 className="h-4 w-4" /> Trash</Button></Link>
            <Button size="sm" onClick={() => setFormOpen(true)}><Plus className="h-4 w-4" /> New deal</Button>
          </div>
        </div>
      </div>

      {error && (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          aria-label="Select all deals"
          checked={deals.length > 0 && selected.size === deals.length}
          onChange={toggleAll}
          className="h-4 w-4 rounded border-input"
        />
        <span className="text-xs text-muted-foreground">Select all</span>
      </div>

      <BulkActionBar
        entityType="deals"
        selectedIds={Array.from(selected)}
        users={[]}
        onClear={() => setSelected(new Set())}
        onChanged={loadDeals}
      />


      <div className="flex flex-1 gap-4 overflow-x-auto scroll-thin pb-4">
        {openStages.map((stage) => {
          const stageDeals = deals.filter((d) => d.stage.id === stage.id);
          return (
            <div
              key={stage.id}
              data-stage-id={stage.id}
              data-drag-over={dragOverStage === stage.id}
              className="kanban-column flex w-72 min-w-72 flex-col rounded-lg border border-border bg-muted/40"
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverStage(stage.id);
              }}
              onDragLeave={() => setDragOverStage((s) => (s === stage.id ? null : s))}
              onDrop={(e) => {
                e.preventDefault();
                const dealId = e.dataTransfer.getData("text/deal-id") || draggingId;
                setDragOverStage(null);
                setDraggingId(null);
                if (dealId) void moveDeal(dealId, stage.id);
              }}
            >
              <div className="flex items-center justify-between border-b border-border p-3">
                <div>
                  <p className="text-sm font-semibold">{stage.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {stageDeals.length} · {formatCompactCurrency(totalByStage(stage.id))}
                  </p>
                </div>
                <Badge variant="outline">{stage.probability}%</Badge>
              </div>
              <div className="flex flex-1 flex-col gap-2 overflow-y-auto scroll-thin p-2">
                {stageDeals.map((deal) => (
                  <Card
                    key={deal.id}
                    data-deal-id={deal.id}
                    data-dragging={draggingId === deal.id}
                    data-highlighted={highlightedId === deal.id}
                    ref={(el) => { if (el) cardRefs.current[deal.id] = el; else delete cardRefs.current[deal.id]; }}
                    draggable
                    onClick={(e) => {
                      e.stopPropagation();
                      void router.push(`/deals/${deal.id}`);
                    }}
                    onDragStart={(e) => {
                      setDraggingId(deal.id);
                      e.dataTransfer.setData("text/deal-id", deal.id);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className={cn(
                      "kanban-card cursor-grab gap-1 p-3 active:cursor-grabbing",
                      highlightedId === deal.id && "ring-2 ring-ring ring-offset-2"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        aria-label={`Select ${deal.name}`}
                        checked={selected.has(deal.id)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggle(deal.id)}
                        className="h-4 w-4 rounded border-input"
                      />
                      <p className="text-sm font-medium">{deal.name}</p>
                    </div>
                    <p className="text-sm font-semibold text-primary">{formatCompactCurrency(deal.value)}</p>
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{deal.company?.name ?? "—"}</span>
                      {deal.owner && <Avatar name={deal.owner.name} color={deal.owner.avatarColor} size="sm" />}
                    </div>
                    {deal.nextStep && <p className="line-clamp-1 text-xs text-muted-foreground">Next: {deal.nextStep}</p>}
                  </Card>
                ))}
                {stageDeals.length === 0 && (
                  <p className="py-6 text-center text-xs text-muted-foreground">Drop deals here</p>
                )}
              </div>
            </div>
          );
        })}
        <div className="flex w-72 min-w-72 flex-col items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground">
          <KanbanSquare className="mb-2 h-6 w-6" />
          <p className="text-xs">Closed-won and closed-lost stages live in reports</p>
        </div>
      </div>

      <DealForm
        open={formOpen}
        onOpenChange={setFormOpen}
        mode="create"
        stages={(activePipeline?.stages ?? []).filter((s) => s.type === "OPEN")}
        onSave={createDeal}
      />
    </div>
  );
}
