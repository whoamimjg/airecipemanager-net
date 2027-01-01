import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Search, Package, Trash2, Edit, AlertTriangle, ScanLine, Receipt, CheckSquare, X } from "lucide-react";
import { STORAGE_LOCATIONS, StorageLocationLabel } from "@/lib/storage-locations";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { haptics } from "@/lib/native";
import { differenceInDays, parseISO, format } from "date-fns";
import InventoryFormDialog from "./InventoryFormDialog";
import BarcodeScanner from "./BarcodeScanner";
import ReceiptScanner from "./ReceiptScanner";

const DELETE_REASONS = [
  "Used / Consumed",
  "Expired",
  "Spoiled",
  "Damaged",
  "Given Away",
  "Recalled",
  "Other",
];

interface InventoryItem {
  id: string;
  name: string;
  category: string | null;
  quantity: number;
  unit: string | null;
  storage_location: string;
  barcode: string | null;
  price_per_unit: number | null;
  expiration_date: string | null;
  notes: string | null;
  created_at: string;
}

const getExpirationStatus = (date: string | null) => {
  if (!date) return null;
  const days = differenceInDays(parseISO(date), new Date());
  if (days < 0) return { label: "Expired", variant: "destructive" as const, days };
  if (days <= 3) return { label: `${days}d left`, variant: "destructive" as const, days };
  if (days <= 7) return { label: `${days}d left`, variant: "secondary" as const, days };
  return { label: format(parseISO(date), "MMM d"), variant: "outline" as const, days };
};

const InventoryManager = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isMobile = useIsMobile();
  const [search, setSearch] = useState("");
  const [filterLocation, setFilterLocation] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [prefillItem, setPrefillItem] = useState<Partial<InventoryItem> | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteNotes, setDeleteNotes] = useState("");
  const [showReceiptScanner, setShowReceiptScanner] = useState(false);
  const [bulkMode, setBulkMode] = useState(false);
  const [storedSelectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showBulkDelete, setShowBulkDelete] = useState(false);
  const [bulkReason, setBulkReason] = useState("");
  const [bulkNotes, setBulkNotes] = useState("");

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["inventory", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("inventory_items")
        .select("*")
        .order("name", { ascending: true });
      if (error) throw error;
      return data as InventoryItem[];
    },
    enabled: !!user,
  });

  const deleteMutation = useMutation({
    mutationFn: async ({ id, reason, notes }: { id: string; reason: string; notes: string }) => {
      const item = items.find((i) => i.id === id);
      if (!item) throw new Error("Item not found");

      const { error: logError } = await supabase.from("inventory_deletions").insert({
        user_id: user!.id,
        item_name: item.name,
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        price_per_unit: item.price_per_unit,
        total_cost: item.price_per_unit ? item.price_per_unit * item.quantity : null,
        reason,
        notes: notes || null,
      });
      if (logError) throw logError;

      const { error } = await supabase.from("inventory_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      haptics.success();
      toast.success("Item removed");
      setDeleteId(null);
      setDeleteReason("");
      setDeleteNotes("");
    },
    onError: () => { haptics.error(); toast.error("Failed to delete item"); },
  });

  const quickDeleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("inventory_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      toast.success("Item deleted");
      setDeleteId(null);
      setDeleteReason("");
      setDeleteNotes("");
    },
    onError: () => toast.error("Failed to delete item"),
  });

  const bulkQuickDeleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase.from("inventory_items").delete().in("id", ids);
      if (error) throw error;
    },
    onSuccess: (_, ids) => {
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      toast.success(`${ids.length} item${ids.length > 1 ? "s" : ""} deleted`);
      setShowBulkDelete(false);
      setBulkReason("");
      setBulkNotes("");
      setSelectedIds(new Set());
      setBulkMode(false);
    },
    onError: () => toast.error("Failed to delete items"),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: async ({ ids, reason, notes }: { ids: string[]; reason: string; notes: string }) => {
      const selectedItems = items.filter((i) => ids.includes(i.id));
      if (selectedItems.length === 0) throw new Error("No items found");

      // Log all deletions
      const deletionLogs = selectedItems.map((item) => ({
        user_id: user!.id,
        item_name: item.name,
        category: item.category,
        quantity: item.quantity,
        unit: item.unit,
        price_per_unit: item.price_per_unit,
        total_cost: item.price_per_unit ? item.price_per_unit * item.quantity : null,
        reason,
        notes: notes || null,
      }));

      const { error: logError } = await supabase.from("inventory_deletions").insert(deletionLogs);
      if (logError) throw logError;

      const { error } = await supabase.from("inventory_items").delete().in("id", ids);
      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      toast.success(`${variables.ids.length} item${variables.ids.length > 1 ? "s" : ""} removed`);
      setShowBulkDelete(false);
      setBulkReason("");
      setBulkNotes("");
      setSelectedIds(new Set());
      setBulkMode(false);
    },
    onError: () => toast.error("Failed to delete items"),
  });

  const filtered = items.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      (item.category?.toLowerCase().includes(search.toLowerCase()) ?? false);
    const matchesLocation = filterLocation === "all" || item.storage_location === filterLocation;
    return matchesSearch && matchesLocation;
  });

  // Bulk mutations target database IDs. Never select an ambiguous or missing ID.
  const idCounts = new Map<string, number>();
  for (const item of items) {
    if (typeof item.id === "string" && item.id.trim()) {
      idCounts.set(item.id, (idCounts.get(item.id) ?? 0) + 1);
    }
  }
  const isSelectable = (id: string) => idCounts.get(id) === 1;
  const visibleIds = filtered.filter((item) => isSelectable(item.id)).map((item) => item.id);
  const selectedIds = new Set(visibleIds.filter((id) => storedSelectedIds.has(id)));
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  const toggleSelect = (id: string) => {
    if (!isSelectable(id)) return;
    setSelectedIds((prev) => {
      const next = new Set(visibleIds.filter((visibleId) => prev.has(visibleId)));
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = (checked: boolean | "indeterminate") => {
    setSelectedIds(checked === true ? new Set(visibleIds) : new Set());
  };

  const expiringSoon = items.filter((item) => {
    const status = getExpirationStatus(item.expiration_date);
    return status && status.days <= 3;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Kitchen Inventory</h2>
          <p className="text-sm text-muted-foreground">{items.length} items tracked</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {items.length > 0 && (
            <Button
              variant={bulkMode ? "secondary" : "outline"}
              onClick={() => {
                setBulkMode(!bulkMode);
                setSelectedIds(new Set());
              }}
            >
              <CheckSquare className="mr-2 h-4 w-4" />
              {bulkMode ? "Cancel Select" : "Select Items"}
            </Button>
          )}
          <Button variant="outline" onClick={() => { haptics.light(); setShowReceiptScanner(true); }}>
            <Receipt className="mr-2 h-4 w-4" /> Add Receipt
          </Button>
          <Button onClick={() => setShowForm(true)}>
            <Plus className="mr-2 h-4 w-4" /> Add Item
          </Button>
        </div>
      </div>

      {/* Barcode Scanner */}
      {showScanner && (
        <BarcodeScanner
          onClose={() => setShowScanner(false)}
          onProductFound={(product) => {
            setShowScanner(false);
            setPrefillItem({
              name: product.name || "",
              category: product.category || null,
              barcode: product.barcode,
            });
            setShowForm(true);
          }}
        />
      )}

      {/* Expiration alerts */}
      {expiringSoon.length > 0 && (
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="py-3 px-4">
            <div className="flex items-center gap-2 text-sm text-destructive font-medium mb-2">
              <AlertTriangle className="h-4 w-4" />
              {expiringSoon.length} item{expiringSoon.length > 1 ? "s" : ""} expiring soon or expired
            </div>
            <div className="flex flex-wrap gap-2">
              {expiringSoon.map((item) => (
                <Badge key={item.id} variant="destructive" className="text-xs">
                  {item.name} — {getExpirationStatus(item.expiration_date)?.label}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Filters */}
      <div className="flex gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search items..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setSelectedIds(new Set()); }}
            className="pl-9"
          />
        </div>
        <Select value={filterLocation} onValueChange={(value) => { setFilterLocation(value); setSelectedIds(new Set()); }}>
          <SelectTrigger className="w-36 sm:w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Locations</SelectItem>
            {STORAGE_LOCATIONS.map(({ value }) => (
              <SelectItem key={value} value={value}><StorageLocationLabel value={value} /></SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Items list */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <Package className="h-8 w-8 animate-pulse text-primary" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Package className="h-16 w-16 text-muted-foreground/30 mb-4" />
          <h3 className="text-lg font-semibold text-foreground">
            {items.length === 0 ? "No items yet" : "No matching items"}
          </h3>
          <p className="text-muted-foreground mt-1">
            {items.length === 0 ? "Add your first kitchen item to get started!" : "Try a different search or filter."}
          </p>
          {items.length === 0 && (
            <Button onClick={() => setShowForm(true)} className="mt-4">
              <Plus className="mr-2 h-4 w-4" /> Add Item
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {bulkMode && (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50 border border-border">
              <Checkbox
                aria-label="Select all visible items"
                checked={allSelected}
                disabled={visibleIds.length === 0}
                onCheckedChange={toggleSelectAll}
              />
              <span className="text-sm text-muted-foreground">
                {selectedIds.size > 0 ? `${selectedIds.size} selected` : "Select all"}
              </span>
              {selectedIds.size > 0 && (
                <div className="flex gap-2 ml-auto">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { setBulkReason("Used / Consumed"); setShowBulkDelete(true); }}
                  >
                    Mark Used
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { setBulkReason("Spoiled"); setShowBulkDelete(true); }}
                  >
                    Mark Spoiled
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { setBulkReason("Expired"); setShowBulkDelete(true); }}
                  >
                    Mark Expired
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => { setBulkReason(""); setShowBulkDelete(true); }}
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove
                  </Button>
                </div>
              )}
            </div>
          )}
          {filtered.map((item, index) => {
            const selectable = isSelectable(item.id);
            const expStatus = getExpirationStatus(item.expiration_date);
            const isSelected = selectedIds.has(item.id);
            return (
              <Card
                key={selectable ? item.id : `invalid-item-${index}`}
                className={`border-border bg-card ${bulkMode && selectable ? "cursor-pointer" : ""} ${bulkMode && isSelected ? "ring-2 ring-primary" : ""}`}
                onClick={bulkMode && selectable ? () => toggleSelect(item.id) : undefined}
              >
                <CardContent className="flex items-center gap-3 py-3 px-4">
                  {bulkMode && (
                    <Checkbox
                      aria-label={`Select ${item.name}`}
                      checked={isSelected}
                      disabled={!selectable}
                      onClick={(event) => event.stopPropagation()}
                      onCheckedChange={() => toggleSelect(item.id)}
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-foreground truncate">{item.name}</span>
                      {!selectable && <Badge variant="destructive" className="text-xs">Unavailable: invalid item ID</Badge>}
                      {item.category && (
                        <Badge variant="secondary" className="text-xs">{item.category}</Badge>
                      )}
                      {expStatus && (
                        <Badge variant={expStatus.variant} className="text-xs">
                          {expStatus.days <= 3 && <AlertTriangle className="h-3 w-3 mr-1" />}
                          {expStatus.label}
                        </Badge>
                      )}
                    </div>
                    <div className="flex gap-3 text-xs text-muted-foreground mt-1">
                      <span>{item.quantity} {item.unit || "pcs"}</span>
                      <StorageLocationLabel value={item.storage_location} />
                      {item.price_per_unit != null && <span>${item.price_per_unit.toFixed(2)}/unit</span>}
                    </div>
                  </div>
                  {!bulkMode && (
                    <div className="flex gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        disabled={!selectable}
                        onClick={() => setEditingItem(item)}
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive"
                        disabled={!selectable}
                        onClick={() => { haptics.light(); setDeleteId(item.id); }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add/Edit dialog */}
      {(showForm || editingItem) && (
        <InventoryFormDialog
          item={editingItem || (prefillItem as any) || null}
          open={showForm || !!editingItem}
          onOpenChange={(open) => {
            if (!open) {
              setShowForm(false);
              setEditingItem(null);
              setPrefillItem(null);
            }
          }}
        />
      )}

      {/* Receipt Scanner */}
      <ReceiptScanner open={showReceiptScanner} onOpenChange={setShowReceiptScanner} />

      {/* Delete confirmation with reason - responsive Dialog (desktop) / Sheet (mobile) */}
      {(() => {
        const open = !!deleteId;
        const handleOpenChange = (o: boolean) => {
          if (!o) { setDeleteId(null); setDeleteReason(""); setDeleteNotes(""); }
        };
        const body = (
          <>
            <div className="space-y-4 py-2 px-1">
              <div className="space-y-2">
                <Label>Reason *</Label>
                <Select value={deleteReason} onValueChange={setDeleteReason}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a reason" />
                  </SelectTrigger>
                  <SelectContent>
                    {DELETE_REASONS.map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {deleteId && (() => {
                const item = items.find((i) => i.id === deleteId);
                if (item?.price_per_unit) {
                  return (
                    <div className="rounded-md bg-muted/50 p-3 text-sm">
                      <span className="text-muted-foreground">Estimated cost: </span>
                      <span className="font-semibold text-foreground">
                        ${(item.price_per_unit * item.quantity).toFixed(2)}
                      </span>
                      <span className="text-muted-foreground"> ({item.quantity} {item.unit || "pcs"} × ${item.price_per_unit.toFixed(2)})</span>
                    </div>
                  );
                }
                return null;
              })()}
              <div className="space-y-2">
                <Label>Additional notes</Label>
                <Textarea
                  value={deleteNotes}
                  onChange={(e) => setDeleteNotes(e.target.value)}
                  placeholder="Optional details..."
                  rows={2}
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <Button
                variant="ghost"
                className="text-muted-foreground"
                onClick={() => deleteId && quickDeleteMutation.mutate(deleteId)}
              >
                Just Delete (no tracking)
              </Button>
              <div className="flex gap-2 sm:ml-auto">
                <Button variant="outline" onClick={() => handleOpenChange(false)}>Cancel</Button>
                <Button
                  variant="destructive"
                  disabled={!deleteReason}
                  onClick={() => deleteId && deleteMutation.mutate({ id: deleteId, reason: deleteReason, notes: deleteNotes })}
                >
                  Delete &amp; Track
                </Button>
              </div>
            </div>
          </>
        );

        return isMobile ? (
          <Sheet open={open} onOpenChange={handleOpenChange}>
            <SheetContent side="bottom" className="rounded-t-2xl max-h-[90vh] overflow-y-auto">
              <SheetHeader className="text-left">
                <SheetTitle>Delete item?</SheetTitle>
                <SheetDescription>
                  Please select a reason for removing this item. This helps track food costs.
                </SheetDescription>
              </SheetHeader>
              {body}
            </SheetContent>
          </Sheet>
        ) : (
          <Dialog open={open} onOpenChange={handleOpenChange}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Delete item?</DialogTitle>
                <DialogDescription>
                  Please select a reason for removing this item. This helps track food costs.
                </DialogDescription>
              </DialogHeader>
              {body}
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* Bulk delete confirmation */}
      <AlertDialog open={showBulkDelete} onOpenChange={(open) => { if (!open) { setShowBulkDelete(false); setBulkReason(""); setBulkNotes(""); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {selectedIds.size} item{selectedIds.size > 1 ? "s" : ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              {bulkReason
                ? `These items will be logged as "${bulkReason}".`
                : "Please select a reason for removing these items."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Reason *</Label>
              <Select value={bulkReason} onValueChange={setBulkReason}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a reason" />
                </SelectTrigger>
                <SelectContent>
                  {DELETE_REASONS.map((r) => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {(() => {
              const selected = items.filter((i) => selectedIds.has(i.id));
              const totalCost = selected.reduce((sum, i) => sum + (i.price_per_unit ? i.price_per_unit * i.quantity : 0), 0);
              if (totalCost > 0) {
                return (
                  <div className="rounded-md bg-muted/50 p-3 text-sm">
                    <span className="text-muted-foreground">Total estimated cost: </span>
                    <span className="font-semibold text-foreground">${totalCost.toFixed(2)}</span>
                  </div>
                );
              }
              return null;
            })()}
            <div className="max-h-32 overflow-y-auto rounded-md border border-border p-2">
              <div className="flex flex-wrap gap-1">
                {items.filter((i) => selectedIds.has(i.id)).map((item) => (
                  <Badge key={item.id} variant="secondary" className="text-xs">
                    {item.name} ({item.quantity} {item.unit || "pcs"})
                  </Badge>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Additional notes</Label>
              <Textarea
                value={bulkNotes}
                onChange={(e) => setBulkNotes(e.target.value)}
                placeholder="Optional details..."
                rows={2}
              />
            </div>
          </div>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <Button
              variant="ghost"
              className="text-muted-foreground"
              disabled={selectedIds.size === 0 || bulkQuickDeleteMutation.isPending || bulkDeleteMutation.isPending}
              onClick={() => bulkQuickDeleteMutation.mutate(Array.from(selectedIds))}
            >
              Just Delete (no tracking)
            </Button>
            <div className="flex gap-2 ml-auto">
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                disabled={!bulkReason || selectedIds.size === 0 || bulkQuickDeleteMutation.isPending || bulkDeleteMutation.isPending}
                onClick={() => bulkDeleteMutation.mutate({ ids: Array.from(selectedIds), reason: bulkReason, notes: bulkNotes })}
              >
                Remove &amp; Track {selectedIds.size} Item{selectedIds.size > 1 ? "s" : ""}
              </AlertDialogAction>
            </div>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default InventoryManager;
