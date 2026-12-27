// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { handleHouseholdInvite } from "../supabase/functions/household-invite/handler";

const site = "https://preview.example.test";
const token = "a".repeat(64);
function fixture() {
  const issue = vi.fn(async (_email: string): Promise<{data: unknown; error: null | {code: string; message: string}}> =>
    ({ data: token, error: null }));
  const authenticate = vi.fn(async (_auth: string): Promise<typeof issue | null> => issue);
  const send = vi.fn(async (_url: RequestInfo | URL, _options?: RequestInit) => new Response("ok"));
  const deps = { authenticate, send, apiKey: "test-only", appOrigin: site + "/" };
  const request = (origin = site, body = { email: " Guest@Example.test " }) => new Request("https://api.example.test", {
    method: "POST", headers: { Origin: origin, Authorization: "Bearer example" }, body: JSON.stringify(body),
  });
  return { deps, request, issue, send, authenticate };
}
describe("household email delivery", () => {
  it("uses the authorized caller, the normalized recipient and the configured site in both email parts", async () => {
    const {deps, request, authenticate, issue, send} = fixture();
    const result = await handleHouseholdInvite(request(), deps);
    expect(await result.json()).toEqual({ok:true});
    expect(authenticate).toHaveBeenCalledWith("Bearer example");
    expect(issue).toHaveBeenCalledWith("guest@example.test");
    expect(send).toHaveBeenCalledTimes(1);
    const message = JSON.parse(String(send.mock.calls[0][1]?.body));
    expect(message.to).toEqual(["guest@example.test"]);
    for (const part of [message.text, message.html]) {
      expect(part).toContain(site + "/household/join#invite=" + token);
      expect(part).not.toContain("Bearer example");
    }
  });
  it.each(["", "https://preview.example.test/route", "http://wrong.test", "https://user@invalid.test", "malformed"])(
    "does not issue a token for a missing or invalid app origin %s", async appOrigin => {
      const {deps, request, issue, send} = fixture();
      expect((await handleHouseholdInvite(request(), {...deps, appOrigin})).status).toBe(503);
      expect(issue).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    });
  it("does not mix staging and live invitations", async () => {
    const {deps, request, issue, send} = fixture();
    expect((await handleHouseholdInvite(request("https://another.example.test"),deps)).status).toBe(403);
    expect(issue).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
  it("skips email for invalid sessions, denied invitations and malformed tokens", async () => {
    const {deps, request, issue, authenticate, send} = fixture();
    authenticate.mockResolvedValueOnce(null);
    expect((await handleHouseholdInvite(request(),deps)).status).toBe(401);
    issue.mockResolvedValueOnce({data:null, error:{code:"42501",message:"Paid plan required"}});
    expect((await handleHouseholdInvite(request(),deps)).status).toBe(400);
    issue.mockResolvedValueOnce({data:"invalid", error:null});
    expect((await handleHouseholdInvite(request(),deps)).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });
  it("keeps delivery failures and invitation tokens out of user-visible errors", async () => {
    const {deps, request, send} = fixture();
    send.mockResolvedValueOnce(new Response(token, {status: 503})).mockRejectedValueOnce(new Error(token));
    for (let n = 0; n < 2; n++) {
      const response = await handleHouseholdInvite(request(), deps);
      expect(response.status).toBe(502);
      expect(await response.text()).not.toContain(token);
    }
  });
});
