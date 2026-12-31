import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { HOUSEHOLD_ENABLED, HOUSEHOLD_JOIN_PATH, readHouseholdInvite, clearHouseholdInvite } from "@/lib/household";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Users, Loader2 } from "lucide-react";

const authLink = (signup = false) => "/auth?next=" + encodeURIComponent(HOUSEHOLD_JOIN_PATH) + (signup ? "&mode=signup" : "");

export default function HouseholdJoin() {
  const { user, loading, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [token] = useState(readHouseholdInvite);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function accept() {
    if (!HOUSEHOLD_ENABLED || !user || !token || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.rpc("household_accept_invite", { invite_token: token });
      if (error) {
        const safeMessages = [
          "This household does not have an active paid plan",
          "You already have an active paid subscription; contact support before joining",
          "One of these accounts already belongs to a household",
        ];
        setMessage(safeMessages.includes(error.message) ? error.message : "This invitation is invalid, expired, or does not match your verified email. Check your email address or ask the owner for a new invitation.");
        return;
      }
      clearHouseholdInvite();
      queryClient.clear();
      window.location.replace("/dashboard");
    } catch {
      setMessage("We couldn't accept the invitation. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function switchAccount() {
    setMessage("");
    setBusy(true);
    try {
      await signOut();
      queryClient.clear();
    } catch {
      setMessage("Couldn't sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <Users className="h-10 w-10 text-primary mx-auto mb-2" />
          <CardTitle>Join an AI Recipe Manager household</CardTitle>
          <CardDescription>Use your own email address and password. The household owner manages the subscription.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!HOUSEHOLD_ENABLED ? <p role="status">Household invitations are not available yet.</p>
            : !token ? <p role="status">Open the original invitation link from your email. If you have just verified your account, reopen the invitation email to continue.</p>
            : loading ? <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" aria-label="Loading" />
            : !user ? (
              <>
                <p className="text-sm text-muted-foreground">Use the same email address that received the invitation. After confirming a new account, reopen your household invitation email.</p>
                <Button asChild className="w-full"><Link to={authLink(true)}>Create an account with email</Link></Button>
                <Button asChild variant="outline" className="w-full"><Link to={authLink()}>Sign in with email</Link></Button>
              </>
            ) : (
              <>
                <p className="text-sm">Signed in as <strong className="break-all">{user.email}</strong></p>
                <p className="text-sm text-muted-foreground">Accept only if this is the email address that received the invitation.</p>
                <Button className="w-full" disabled={busy} onClick={accept}>{busy ? "Please wait..." : "Accept invitation"}</Button>
                <Button className="w-full" variant="outline" disabled={busy} onClick={switchAccount}>Use a different account</Button>
              </>
            )}
          {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
          <Button asChild variant="ghost" className="w-full"><Link to={user ? "/dashboard" : "/"}>Back to AI Recipe Manager</Link></Button>
        </CardContent>
      </Card>
    </main>
  );
}
