import { StrictMode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OAuthConsent from "./OAuthConsent";

const { auth, getDetails, approve, deny } = vi.hoisted(() => ({
  auth: { user: { id: "user-1", email: "test@example.com" }, loading: false },
  getDetails: vi.fn(),
  approve: vi.fn(),
  deny: vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ ...auth, signOut: vi.fn() }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { oauth: {
    getAuthorizationDetails: getDetails,
    approveAuthorization: approve,
    denyAuthorization: deny,
  } } },
}));

const id = "request-1";
const details = {
  authorization_id: id,
  redirect_uri: "https://example.chromiumapp.org/",
  client: { name: "AI Recipe Manager Chrome extension" },
  user: { id: "user-1", email: "test@example.com" },
  scope: "openid email offline_access",
};
const page = () => (
  <StrictMode>
    <MemoryRouter initialEntries={["/oauth/consent?authorization_id=" + id]}>
      <OAuthConsent />
    </MemoryRouter>
  </StrictMode>
);
const redirect = (hash: string) => new URL("#" + hash, window.location.href).href;

describe("OAuthConsent", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    auth.user = { id: "user-1", email: "test@example.com" };
    auth.loading = false;
    window.history.replaceState(null, "", "/");
  });

  it("preserves the first auto-approved response through StrictMode and auth rerenders", async () => {
    let finish!: (value: unknown) => void;
    getDetails.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    getDetails.mockResolvedValue({ data: null, error: { message: "authorization request cannot be processed" } });
    const view = render(page());
    // A refresh can emit a new object for the same user before the first response arrives.
    auth.user = { ...auth.user };
    view.rerender(page());
    await act(async () => finish({ data: { redirect_url: redirect("auto-approved") }, error: null }));
    expect(getDetails).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe("#auto-approved");
    expect(screen.queryByText("authorization request cannot be processed")).not.toBeInTheDocument();
    expect(approve).not.toHaveBeenCalled();
  });

  it("waits for auth initialization before consuming the request", async () => {
    auth.loading = true;
    getDetails.mockResolvedValue({ data: details, error: null });
    const view = render(page());
    expect(getDetails).not.toHaveBeenCalled();
    auth.loading = false;
    view.rerender(page());
    await waitFor(() => expect(screen.getByRole("button", { name: "Allow" })).toBeEnabled());
    expect(getDetails).toHaveBeenCalledExactlyOnceWith(id);
  });

  it.each([["Allow", approve], ["Cancel", deny]] as const)("supports first-time consent: %s", async (label, decide) => {
    getDetails.mockResolvedValue({ data: details, error: null });
    decide.mockResolvedValue({ data: { redirect_url: redirect("decision") }, error: null });
    render(page());
    fireEvent.click(await screen.findByRole("button", { name: label }));
    await waitFor(() => expect(window.location.hash).toBe("#decision"));
    expect(getDetails).toHaveBeenCalledExactlyOnceWith(id);
    expect(decide).toHaveBeenCalledExactlyOnceWith(id);
  });

  it("does not reuse or redirect an old account's response after the account changes", async () => {
    let finish!: (value: unknown) => void;
    getDetails.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    getDetails.mockResolvedValueOnce({
      data: { ...details, user: { id: "user-2", email: "other@example.com" } },
      error: null,
    });
    const view = render(page());
    auth.user = { id: "user-2", email: "other@example.com" };
    view.rerender(page());
    expect(await screen.findByRole("button", { name: "Allow" })).toBeEnabled();
    await act(async () => finish({ data: { redirect_url: redirect("old-account") }, error: null }));
    expect(getDetails).toHaveBeenCalledTimes(2);
    expect(window.location.hash).toBe("");
    expect(screen.getByText("other@example.com")).toBeInTheDocument();
  });

  it("keeps consent disabled after a genuinely invalid request", async () => {
    getDetails.mockResolvedValue({ data: null, error: { message: "authorization request cannot be processed" } });
    render(page());
    expect(await screen.findByText("authorization request cannot be processed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Allow" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(getDetails).toHaveBeenCalledExactlyOnceWith(id);
  });
});
