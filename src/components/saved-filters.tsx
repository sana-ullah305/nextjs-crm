"use client";

import { useCallback, useEffect, useState } from "react";
import { Bookmark, BookmarkPlus, Trash2, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";

export type SavedFilter = {
  id: string;
  name: string;
  entity: string;
  filters: Record<string, unknown>;
  createdAt: string;
};

export type SavedFiltersProps = {
  entity: "contacts" | "companies" | "leads" | "deals";
  currentFilters: Record<string, unknown>;
  onLoadFilter: (filters: Record<string, unknown>) => void;
  onSaveFilter?: (name: string, filters: Record<string, unknown>) => void;
};

export function SavedFilters({
  entity,
  currentFilters,
  onLoadFilter,
  onSaveFilter,
}: SavedFiltersProps) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [loading, setLoading] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [saveName, setSaveName] = useState("");

  const loadSavedFilters = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<{ savedFilters: SavedFilter[] }>(
        `/api/saved-filters?entity=${entity}`
      );
      setSavedFilters(data.savedFilters);
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Failed to load saved filters" });
    } finally {
      setLoading(false);
    }
  }, [entity, toastError]);

  useEffect(() => {
    loadSavedFilters();
  }, [loadSavedFilters]);

  async function handleSave() {
    if (!saveName.trim()) return;
    try {
      await api.post("/api/saved-filters", {
        name: saveName.trim(),
        entity,
        filters: currentFilters,
      });
      toastSuccess({ description: "Filter saved" });
      setSaveName("");
      setSaveDialogOpen(false);
      await loadSavedFilters();
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Failed to save filter" });
    }
  }

  async function handleLoad(filter: SavedFilter) {
    onLoadFilter(filter.filters);
    toastSuccess({ description: `Loaded "${filter.name}"` });
  }

  async function handleDelete(filter: SavedFilter) {
    try {
      await api.delete(`/api/saved-filters?id=${filter.id}`);
      toastSuccess({ description: "Filter deleted" });
      await loadSavedFilters();
    } catch (e) {
      toastError({ description: e instanceof ApiError ? e.message : "Failed to delete filter" });
    }
  }

  const hasActiveFilters = Object.keys(currentFilters).length > 0;

  return (
    <div className="flex items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            disabled={savedFilters.length === 0 && !loading}
            className="gap-1"
          >
            <Bookmark className="h-4 w-4" />
            Saved filters
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>Saved filters</DropdownMenuLabel>
          {loading ? (
            <div className="py-4 text-center text-sm text-muted-foreground">Loading…</div>
          ) : savedFilters.length === 0 ? (
            <div className="py-4 text-center text-sm text-muted-foreground">
              No saved filters yet
            </div>
          ) : (
            <>
              {savedFilters.map((filter) => (
                <div key={filter.id} className="flex items-center gap-2 px-2 py-1.5">
                  <DropdownMenuItem
                    className="flex-1 justify-between gap-2 p-1.5"
                    onClick={() => handleLoad(filter)}
                    onSelect={(e) => e.preventDefault()}
                  >
                    <span className="truncate text-sm">{filter.name}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleDelete(filter);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </DropdownMenuItem>
                </div>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="flex items-center gap-2"
                onClick={() => setSaveDialogOpen(true)}
                onSelect={(e) => e.preventDefault()}
              >
                <BookmarkPlus className="h-4 w-4" />
                <span>Save current filters</span>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Save current filters</DialogTitle>
            <DialogDescription>
              Give this filter set a name to reuse it later.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid gap-4">
              <Input
                placeholder='Filter name (e.g., "Hot leads")'
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                autoFocus
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSaveDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSave}
              disabled={!saveName.trim() || !hasActiveFilters}
            >
              Save
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}