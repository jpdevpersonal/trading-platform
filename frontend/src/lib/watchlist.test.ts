import { beforeEach, expect, it, vi } from "vitest";
import { readWatchlist, setWatchlistMember } from "./watchlist";
import { ApiError } from "./api";

const stock = { id: "10000000-0000-0000-0000-000000000001", symbol: "S-AO", exchangeMic: "XAAA", name: "Sample", currency: "USD", isSample: true };

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://localhost:5080"));

it("reads fresh typed membership without credentials and carries cancellation", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ items: [stock] }));
  vi.stubGlobal("fetch", fetch);
  const controller = new AbortController();
  const deadline = vi.spyOn(AbortSignal, "timeout");
  expect(await readWatchlist(controller.signal)).toEqual({ items: [stock] });
  expect(fetch).toHaveBeenCalledWith(new URL("http://localhost:5080/api/v1/watchlist"), expect.objectContaining({
    method: "GET", cache: "no-store", credentials: "omit", headers: { Accept: "application/json" },
  }));
  expect(deadline).toHaveBeenCalledWith(8000);
  controller.abort();
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
});

it.each([true, false])("handles a bodyless 204 without trying to parse JSON (watched=%s)", async (watched) => {
  const response = new Response(null, { status: 204 });
  const json = vi.spyOn(response, "json");
  const fetch = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetch);
  await setWatchlistMember(stock.id, watched, new AbortController().signal);
  expect(fetch).toHaveBeenCalledWith(new URL(`http://localhost:5080/api/v1/watchlist/items/${stock.id}`), expect.objectContaining({
    method: watched ? "PUT" : "DELETE", body: undefined, credentials: "omit", cache: "no-store",
    headers: { Accept: "application/json" },
  }));
  expect(json).not.toHaveBeenCalled();
});

it.each([
  {}, { items: null }, { items: [{ ...stock, isSample: "yes" }] },
  { items: [{ ...stock, id: "not-a-uuid" }] }, { items: [{ ...stock, id: "00000000-0000-0000-0000-000000000000" }] },
  { items: [stock, stock] }, { items: [{ ...stock, currency: null }] },
])("rejects malformed or duplicate membership instead of showing an empty list: %j", async value => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(value)));
  await expect(readWatchlist(new AbortController().signal)).rejects.toThrow("Unexpected watchlist API response");
});

it("preserves problem status for definite rejections and rejects unexpected write successes", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ title: "Instrument not found." }, { status: 404 }))
    .mockResolvedValueOnce(Response.json({})));
  await expect(setWatchlistMember(stock.id, true, new AbortController().signal))
    .rejects.toEqual(new ApiError("Instrument not found.", 404, null));
  await expect(setWatchlistMember(stock.id, true, new AbortController().signal)).rejects.toThrow(/Reload to confirm/);
});

it("bounds a network wait and propagates its timeout rather than reporting success", async () => {
  const timeout = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(timeout.signal);
  vi.stubGlobal("fetch", vi.fn((_url, options: RequestInit) => new Promise((_resolve, reject) => {
    options.signal?.addEventListener("abort", () => reject(options.signal?.reason));
  })));
  const writing = setWatchlistMember(stock.id, false, new AbortController().signal);
  const assertion = expect(writing).rejects.toThrow("Request timed out");
  timeout.abort(new DOMException("Request timed out", "TimeoutError"));
  await assertion;
});
