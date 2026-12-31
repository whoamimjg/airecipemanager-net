import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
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

beforeEach(() => {
  sessionStorage.clear();
  vi.resetAllMocks();
  mocks.auth.mockReturnValue({ loading: false, user: null });
});

function show(element: React.ReactNode) {
  render(<MemoryRouter><QueryClientProvider client={new QueryClient()}>{element}</QueryClientProvider></MemoryRouter>);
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
  expect(screen.queryByText("Manage Household")).toBeNull();
});
it("lets the enrolled owner send to a single email address", async () => {
  mocks.invoke.mockResolvedValue({data:{ok:true},error:null});
  settings({ pilot_enabled: true });
  const input = screen.getByLabelText("Approved member email");
  fireEvent.change(input, {target:{value:"guest@example.test"}});
  fireEvent.click(screen.getByRole("button", {name:"Send invitation"}));
  await waitFor(() => expect(input).toHaveValue(""));
  expect(mocks.invoke).toHaveBeenCalledWith("household-invite", {body:{email:"guest@example.test"}});
});
it("shows the member who controls billing and no invitation form", () => {
  settings({ pilot_enabled:true, role:"member" });
  expect(screen.getByText(/Only the account owner manages billing/)).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByRole("button",{name:/Leave household/i})).toBeInTheDocument();
});
it("offers email signup and sign-in without putting the token in either URL", () => {
  sessionStorage.setItem(HOUSEHOLD_INVITE_KEY, "a".repeat(64));
  show(<HouseholdJoin />);
  expect(screen.getByText("Sign in with email")).toHaveAttribute("href","/auth?next=%2Fhousehold%2Fjoin");
  expect(screen.getByText("Create an account with email")).toHaveAttribute("href","/auth?next=%2Fhousehold%2Fjoin&mode=signup");
});
it("keeps the link available for switching accounts when the address does not match", async () => {
  const token = "b".repeat(64);
  sessionStorage.setItem(HOUSEHOLD_INVITE_KEY, token);
  mocks.auth.mockReturnValue({loading:false, user:{email:"wrong@example.test"}});
  mocks.rpc.mockResolvedValue({error:{message:"private database detail"}});
  show(<HouseholdJoin />);
  fireEvent.click(screen.getByText("Accept invitation"));
  expect(await screen.findByRole("alert")).toHaveTextContent(/does not match your verified email/);
  expect(screen.queryByText(/private database detail/)).toBeNull();
  expect(mocks.rpc).toHaveBeenCalledWith("household_accept_invite", {invite_token:token});
  expect(sessionStorage.getItem(HOUSEHOLD_INVITE_KEY)).toBe(token);
});
