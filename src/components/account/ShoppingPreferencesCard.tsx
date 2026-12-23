import { useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { STORES } from "@/lib/stores";
import { validShoppingZip, type ShoppingPreferences } from "@/lib/shopping-preferences";
import { useShoppingPreferences, useSaveShoppingPreferences } from "@/hooks/useShoppingPreferences";

export default function ShoppingPreferencesCard() {
  const query = useShoppingPreferences();
  const save = useSaveShoppingPreferences();
  const [draft, setDraft] = useState<Partial<ShoppingPreferences>>({});
  const zip = (draft.zip_code === undefined ? query.data?.zip_code : draft.zip_code) ?? "";
  const store = (draft.preferred_store === undefined ? query.data?.preferred_store : draft.preferred_store) ?? "";
  const dirty = Object.keys(draft).length > 0;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.isSuccess || !dirty || !validShoppingZip(zip) || save.isPending) return;
    try {
      await save.mutateAsync(draft);
      setDraft({});
      toast.success("Shopping preferences saved.");
    } catch {
      toast.error("Couldn't save shopping preferences. Check your household access and try again.");
    }
  }

  return <Card>
    <CardHeader>
      <CardTitle className="text-xl">Shopping Preferences</CardTitle>
      <CardDescription>ZIP code and preferred store are shared when you have an active household. Set your grocery budget on the Budget tab.</CardDescription>
    </CardHeader>
    <CardContent>
      {query.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading preferences…</p>
        : query.isError ? <div className="space-y-2"><p role="alert">Shopping preferences are unavailable.</p><Button variant="outline" onClick={() => query.refetch()}>Retry</Button></div>
        : <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="shared-shopping-zip">ZIP Code</Label>
            <Input id="shared-shopping-zip" className="max-w-[140px]" value={zip} inputMode="numeric" maxLength={5} placeholder="e.g. 43215" disabled={save.isPending}
              onChange={event => setDraft(prev => ({ ...prev, zip_code: event.target.value.replace(/\D/g, "").slice(0, 5) || null }))} />
            {!validShoppingZip(zip) && <p role="alert" className="text-xs text-destructive">Enter five digits or leave blank.</p>}
            <p className="text-xs text-muted-foreground">Used for local grocery prices.</p>
          </div>
          <div className="space-y-1">
            <Label>Preferred grocery store</Label>
            <Select value={store || "none"} disabled={save.isPending} onValueChange={value => setDraft(prev => ({ ...prev, preferred_store: value === "none" ? null : value }))}>
              <SelectTrigger className="max-w-[240px]"><SelectValue placeholder="Choose a store" /></SelectTrigger>
              <SelectContent><SelectItem value="none">No preference</SelectItem>{STORES.map(s => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button type="submit" disabled={!dirty || !validShoppingZip(zip) || save.isPending}>{save.isPending ? "Saving…" : "Save Shopping Preferences"}</Button>
        </form>}
    </CardContent>
  </Card>;
}
