import { createClient, type User } from "https://esm.sh/@supabase/supabase-js@2";

type CorsHeaders = Record<string, string>;

const json = (body: unknown, status: number, corsHeaders: CorsHeaders) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

/**
 * Require a signed-in Supabase user. The platform JWT gate accepts the public
 * anon key, so handlers that spend API credits must call this themselves.
 */
export async function requireUser(
  req: Request,
  corsHeaders: CorsHeaders,
): Promise<{ user: User; authHeader: string } | Response> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Sign in required" }, 401, corsHeaders);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!supabaseUrl || !anonKey) {
    return json({ error: "Auth is not configured" }, 500, corsHeaders);
  }

  const client = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return json({ error: "Unauthorized" }, 401, corsHeaders);
  return { user, authHeader };
}
