import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import HouseholdSettings from "./HouseholdSettings";
import HouseholdJoin from "@/pages/HouseholdJoin";
import { HOUSEHOLD_INVITE_KEY, type HouseholdState } from "@/lib/household";
import type { useHousehold } from "@/hooks/useHousehold";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(), rpc: vi.fn(), auth: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: mocks.invoke }, rpc: mocks.rpc },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: mocks.auth }));
vi.mock("@/lib/household", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/household")>(), HOUSEHOLD_ENABLED: true,
}));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  sessionStorage.clear();
  vi.resetAllMocks();
  mocks.auth.mockReturnValue({ loading: false, user: null });
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function show(element: React.ReactNode) {
  act(() => root.render(<MemoryRouter><QueryClientProvider client={new QueryClient()}>{element}</QueryClientProvider></MemoryRouter>));
}
function settings(fields: Partial<HouseholdState>) {
  const data: HouseholdState = {
    role: "owner", owner_id: "owner", data_owner_id: "owner", paid: true, plan: "basic",
    recipe_limit: 100, pending_email: null, invite_expires_at: null, member_email: null, ...fields,
  };
  const household = { data, isSuccess: true } as ReturnType<typeof useHousehold>;
  show(<HouseholdSettings household={household} />);
}
it.each([false, undefined])("hides household controls for unenrolled accounts (%s)", flag => {
  settings({ pilot_enabled: flag });
  expect(host.querySelector("#household")).toBeNull();
});
it("lets the enrolled owner send to a single email address", async () => {
  mocks.invoke.mockResolvedValue({data:{ok:true},error:null});
  settings({ pilot_enabled: true });
  const input = host.querySelector<HTMLInputElement>("#household-email")!;
  const submit = host.querySelector<HTMLButtonElement>("button[type=submit]")!;
  expect(submit.disabled).toBe(true);
  act(() => {
    // Use the native setter so React sees a user edit on the input event.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "guest@example.test");
    input.dispatchEvent(new Event("input", {bubbles:true}));
  });
  expect(submit.disabled).toBe(false);
  await act(async () => submit.click());
  expect(input.value).toBe("");
  expect(mocks.invoke).toHaveBeenCalledWith("household-invite", {body:{email:"guest@example.test"}});
});
it("shows the member who controls billing and no invitation form", () => {
  settings({ pilot_enabled:true, role:"member" });
  expect(host.textContent).toContain("Only the account owner manages billing");
  expect(host.querySelector("input")).toBeNull();
  expect(host.textContent).toContain("Leave household");
});
it("offers email signup and sign-in without putting the token in either URL", () => {
  sessionStorage.setItem(HOUSEHOLD_INVITE_KEY, "a".repeat(64));
  show(<HouseholdJoin />);
  const links = Array.from(host.querySelectorAll("a"), a => a.getAttribute("href"));
  expect(links).toContain("/auth?next=%2Fhousehold%2Fjoin");
  expect(links).toContain("/auth?next=%2Fhousehold%2Fjoin&mode=signup");
});
it("keeps the link available for switching accounts when the address does not match", async () => {
  const token = "b".repeat(64);
  sessionStorage.setItem(HOUSEHOLD_INVITE_KEY, token);
  mocks.auth.mockReturnValue({loading:false, user:{email:"wrong@example.test"}});
  mocks.rpc.mockResolvedValue({error:{message:"private database detail"}});
  show(<HouseholdJoin />);
  const accept = Array.from(host.querySelectorAll("button")).find(b => b.textContent === "Accept invitation")!;
  await act(async () => accept.click());
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("does not match your verified email");
  expect(host.textContent).not.toContain("private database detail");
  expect(mocks.rpc).toHaveBeenCalledWith("household_accept_invite", {invite_token:token});
  expect(sessionStorage.getItem(HOUSEHOLD_INVITE_KEY)).toBe(token);
});
