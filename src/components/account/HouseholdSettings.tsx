import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Users, Mail, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useHousehold } from "@/hooks/useHousehold";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

export default function HouseholdSettings({ household }: { household: ReturnType<typeof useHousehold> }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const state = household.data;
  const member = state?.role === "member";

  if (state?.pilot_enabled !== true) return null;

  async function invite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!state || member || !state.paid || state.member_email || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke("household-invite", { body: { email: email.trim() } });
      if (error || data?.ok !== true) {
        // Delivery might have failed after a token was issued. Refresh below;
        // don't log the provider response or any invitation secrets.
        let message = "Invitation could not be confirmed. Wait five minutes before retrying.";
        try {
          const body = await error?.context?.json();
          if (typeof body?.error === "string") message = body.error;
        } catch { /* generic message */ }
        toast.error(message);
      } else {
        toast.success("Invitation sent!");
        setEmail("");
      }
    } catch {
      toast.error("Invitation could not be confirmed. Please try again later.");
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["household"] });
      setBusy(false);
    }
  }

  async function change(action: "cancel" | "remove") {
    if (busy || !state) return;
    setBusy(true);
    try {
      const { error } = action === "cancel"
        ? await supabase.rpc("household_cancel_invite")
        : await supabase.rpc("household_leave_or_remove");
      if (error) throw error;
      if (member && action === "remove") {
        queryClient.clear();
        window.location.replace("/dashboard");
        return;
      }
      toast.success(action === "cancel" ? "Invitation canceled." : "Household member removed.");
      await queryClient.invalidateQueries({ queryKey: ["household"] });
    } catch {
      toast.error("Could not update the household. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card id="household" className="scroll-mt-4">
      <CardHeader>
        <CardTitle className="text-xl flex items-center gap-2"><Users className="h-5 w-5" /> Manage Household</CardTitle>
        <CardDescription>This pilot includes one approved member on your paid plan. Each person signs in separately.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {household.isPending ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading household...</p>
        ) : household.isError || !state ? (
          <div className="space-y-2"><p role="alert" className="text-sm">Household status is unavailable.</p><Button variant="outline" onClick={() => household.refetch()}>Try again</Button></div>
        ) : (
          <>
            {member ? (
              <div className="space-y-1">
                <p className="font-medium">Household member</p>
                <p className="text-sm text-muted-foreground">{state.paid ? "Your household's " + state.plan + " plan is active." : "Your household's paid plan is inactive."} Only the account owner manages billing.</p>
              </div>
            ) : (
              <>
                {state.member_email ? (
                  <div className="rounded-lg border p-3"><p className="text-xs text-muted-foreground">Additional member</p><p className="break-all font-medium">{state.member_email}</p></div>
                ) : state.pending_email ? (
                  <div className="rounded-lg border p-3 space-y-2">
                    <p className="text-xs text-muted-foreground">Pending invitation</p>
                    <p className="break-all font-medium">{state.pending_email}</p>
                    {state.invite_expires_at && <p className="text-sm text-muted-foreground">Expires {new Date(state.invite_expires_at).toLocaleString()}</p>}
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => change("cancel")}>Cancel invitation</Button>
                  </div>
                ) : null}
                {!state.paid && <p className="text-sm text-muted-foreground">An active Basic, Pro or Unlimited plan is required to invite someone.</p>}
                {state.paid && !state.member_email && (
                  <form onSubmit={invite} className="space-y-3">
                    <Label htmlFor="household-email">Approved member email</Label>
                    <Input id="household-email" type="email" required maxLength={254} autoComplete="off" placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)} disabled={busy} />
                    {state.pending_email && <p className="text-xs text-muted-foreground">Sending a new invitation replaces the previous one. Please wait five minutes between invitations.</p>}
                    <Button type="submit" disabled={busy || !email.trim()}>{busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Mail className="h-4 w-4 mr-2" />}{state.pending_email ? "Send new invitation" : "Send invitation"}</Button>
                    <p className="text-xs text-muted-foreground">The link expires after 48 hours. Your member must verify their email before joining.</p>
                  </form>
                )}
              </>
            )}
            {(member || state.member_email) && (
              <AlertDialog>
                <AlertDialogTrigger asChild><Button variant="outline" disabled={busy}>{member ? "Leave household" : "Remove member"}</Button></AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{member ? "Leave this household?" : "Remove this household member?"}</AlertDialogTitle>
                    <AlertDialogDescription>{member ? "You will lose access to the household’s shared data and paid plan." : "This person will lose access to your shared data and paid plan. Your own recipes and subscription will remain yours."}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter><AlertDialogCancel>Keep household</AlertDialogCancel><AlertDialogAction onClick={() => change("remove")}>Confirm</AlertDialogAction></AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
