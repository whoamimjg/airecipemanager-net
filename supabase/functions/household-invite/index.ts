import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleHouseholdInvite } from "./handler.ts";

Deno.serve((req) => handleHouseholdInvite(req, {
  appOrigin: Deno.env.get("HOUSEHOLD_APP_ORIGIN"),
  apiKey: Deno.env.get("RESEND_API_KEY"),
  sender: Deno.env.get("WELCOME_EMAIL_FROM"),
  send: fetch,
  authenticate: async (authorization) => {
    const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return null;
    return (email: string) => client.rpc("household_create_invite", { invite_email: email });
  },
}));
