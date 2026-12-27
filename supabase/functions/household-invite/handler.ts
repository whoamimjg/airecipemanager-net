type IssueInvite = (email: string) => PromiseLike<{
  data: unknown;
  error: { code: string; message: string } | null;
}>;

type InviteDependencies = {
  appOrigin?: string;
  apiKey?: string;
  sender?: string;
  authenticate: (auth: string) => Promise<IssueInvite | null>;
  send: typeof fetch;
};

// Never derive a link containing a one-time token from HTTP headers or form data.
function invitationOrigin(configured?: string): string | null {
  if (!configured) return null;
  try {
    const site = new URL(configured);
    if (site.protocol !== "https:" ||
        (configured !== site.origin && configured !== site.origin + "/")) return null;
    return site.origin;
  } catch {
    return null;
  }
}

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export async function handleHouseholdInvite(req: Request, deps: InviteDependencies): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const auth = req.headers.get("Authorization");
  if (!auth) return json({ error: "Sign in first." }, 401);
  const origin = invitationOrigin(deps.appOrigin);
  if (!origin || !deps.apiKey) return json({ error: "Household invitations are unavailable." }, 503);
  const caller = req.headers.get("Origin");
  if (caller && caller !== origin) return json({ error: "Invalid invitation site." }, 403);
  try {
    const issue = await deps.authenticate(auth);
    if (!issue) return json({ error: "Sign in first." }, 401);
    let body: { email?: unknown };
    try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }
    if (typeof body?.email !== "string") return json({ error: "Enter a valid email address." }, 400);
    const email = body.email.trim().toLowerCase();

    // All eligibility, capacity, expiry, identity and rate-limit checks are in the
    // database. The RPC runs with the actual caller's identity, not a service key.
    const { data: token, error } = await issue(email);
    if (error || typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) {
      const message = ["22023", "42501", "23505"].includes(error?.code ?? "")
        ? error!.message : "Invitation could not be created.";
      return json({ error: message }, 400);
    }
    const link = `${origin}/household/join#invite=${encodeURIComponent(token)}`;
    const sender = deps.sender ?? "AI Recipe Manager <hello@airecipemanager.com>";
    const response = await deps.send("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${deps.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: sender,
        to: [email],
        subject: "You're invited to join AI Recipe Manager",
        text: `An AI Recipe Manager paid subscriber invited you to join their household. Open this link, sign in or create an account with the email address that received this message, and accept the invitation: ${link}. It expires in 48 hours. If you weren't expecting it, you can ignore this email.`,
        html: `<p>You've been invited to join an AI Recipe Manager household.</p><p><a href="${link}">Accept your invitation</a></p><p>Use the email address that received this message to create an account or sign in with your password. This invitation expires in 48 hours. If you weren't expecting it, ignore this email.</p>`,
      }),
    });
    if (!response.ok) return json({ error: "The invitation was created, but email delivery could not be confirmed. Try again after five minutes." }, 502);
    return json({ ok: true });
  } catch {
    // Never log the invitation token, authorization header or mail-provider payload.
    return json({ error: "Invitation delivery could not be confirmed." }, 502);
  }
}
