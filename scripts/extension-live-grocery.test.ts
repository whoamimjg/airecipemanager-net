// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShoppingList, PanelRequest } from "../extension/src/shared/types";
import { validateLiveList } from "../extension/src/shared/live-list";

const preview = (revision = "a", names = ["Milk"], listId: string | null = null): ShoppingList => ({
  live: true, revision, changed: false, list_id: listId, saved_at: new Date().toISOString(),
  status: listId ? "ready" : "preview", store: "meijer", store_label: "Meijer", zip_code: null, planned_for: "Jan 1 onward",
  item_count: names.length, items_by_aisle: { Other: names.map(name => ({ key: name.toLowerCase(), name })) },
  shopper: { account_email: null, first_name: null, diet_restrictions: [], household_size: null }, previous_result: null, rules: [],
});

let handler: (message: PanelRequest, sender: unknown, respond: (response: { ok: boolean; result?: unknown; error?: string }) => void) => void;
let fetcher: ReturnType<typeof vi.fn>;
let tabsQuery: ReturnType<typeof vi.fn>;
const rpc = (data: unknown) => ({ ok: true, status: 200, json: async () => ({ result: { content: [{ text: JSON.stringify(data) }] } }) });
const ask = (message: PanelRequest) => new Promise<{ ok: boolean; result?: unknown; error?: string }>(resolve => handler(message, {}, resolve));

beforeEach(async () => {
  vi.resetModules();
  tabsQuery = vi.fn(() => new Promise(() => {})); // no store browsing or cart action in tests
  fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("chrome", {
    runtime: { onInstalled: { addListener: vi.fn() }, onMessage: { addListener: (fn: typeof handler) => { handler = fn; } }, sendMessage: vi.fn(async () => {}) },
    storage: { local: { get: vi.fn(async () => ({ tokens: { access_token: "test", expires_at: Date.now() + 3600000 } })), set: vi.fn(async () => {}), remove: vi.fn(async () => {}) } },
    tabs: { query: tabsQuery },
  });
  await import("../extension/src/background");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("extension live-list preflight", () => {
  it("fetches again on Start even when a list is already cached and refuses a changed list", async () => {
    fetcher.mockResolvedValueOnce(rpc(preview())).mockResolvedValueOnce(rpc({ ...preview("b", ["Eggs"]), changed: true }));
    expect((await ask({ type: "load-list" })).ok).toBe(true);
    const start = await ask({ type: "start-run", storeUrl: "https://www.meijer.com/", useAi: false, expectedRevision: "a" });
    expect(start.ok).toBe(false); expect(start.error).toMatch(/changed/);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetcher.mock.calls[1][1].body).params.arguments).toMatchObject({ prepare_run: true, expected_revision: "a" });
    expect(tabsQuery).not.toHaveBeenCalled();
  });
  it("clears cached data and refuses to shop when the refresh fails", async () => {
    fetcher.mockResolvedValueOnce(rpc(preview())).mockRejectedValueOnce(new Error("Offline"));
    await ask({ type: "load-list" });
    expect((await ask({ type: "start-run", storeUrl: "https://www.meijer.com/", useAi: false, expectedRevision: "a" })).ok).toBe(false);
    expect((await ask({ type: "get-state" })).result).toMatchObject({ list: null });
    expect(tabsQuery).not.toHaveBeenCalled();
  });
  it("rejects an old snapshot API response", () => {
    expect(() => validateLiveList({ ...preview(), live: undefined })).toThrow(/verified/);
    expect(() => validateLiveList({ ...preview(), item_count: 61 })).toThrow(/incomplete/);
  });
  it("does not browse a store when the live list is empty", async () => {
    fetcher.mockResolvedValueOnce(rpc(preview("a", [])));
    expect((await ask({ type: "start-run", storeUrl: "https://www.meijer.com/", useAi: false, expectedRevision: "a" })).error).toMatch(/empty/);
    expect(tabsQuery).not.toHaveBeenCalled();
  });
  it("stops before the cart Add click if the list changes during a run", async () => {
    vi.useFakeTimers();
    tabsQuery.mockResolvedValue([{ id: 1, url: "https://example.com/" }]);
    const chromeApi = globalThis.chrome;
    const send = vi.fn(async (_tab: number, message: { type: string }) => {
      if (message.type === "search") return { ok: true, result: { navigated: false } };
      if (message.type === "page-status") return { ok: true, result: { botCheck: false, loginWall: false } };
      if (message.type === "collect") return { ok: true, result: { candidates: [{ index: 0, name: "Milk", price: 2, addLabel: "Add", unavailable: false }], strategy: "heuristic" } };
      return { ok: true, result: {} };
    });
    Object.assign(chromeApi.tabs, { update: vi.fn(async () => {}), sendMessage: send });
    fetcher.mockResolvedValueOnce(rpc(preview("a", ["Milk"], "prepared-id")))
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ adapter: null }) })
      .mockResolvedValueOnce(rpc(preview("b", ["Eggs"])));
    expect((await ask({ type: "start-run", storeUrl: "https://example.com/", useAi: false, expectedRevision: "a" })).ok).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect((await ask({ type: "get-state" })).result).toMatchObject({ state: { phase: "stopped" } });
    expect(send.mock.calls.some(([, msg]) => msg.type === "add")).toBe(false);
  });
  it("starts only after a matching, prepared live list is returned", async () => {
    fetcher.mockResolvedValueOnce(rpc(preview("a", ["Milk"], "prepared-id")));
    const result = await ask({ type: "start-run", storeUrl: "https://www.meijer.com/", useAi: false, expectedRevision: "a" });
    expect(result.ok).toBe(true);
    expect(result.result).toMatchObject({ listId: "prepared-id", items: [{ key: "milk", name: "Milk" }] });
    expect(tabsQuery).toHaveBeenCalledTimes(1);
  });
});
