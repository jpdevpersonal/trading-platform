import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { WatchlistsView } from "./watchlists";
import { ApiError } from "../../lib/api";
import { listInstruments, type Instrument } from "../../lib/daily-prices";
import { readWatchlist, setWatchlistMember, type Watchlist } from "../../lib/watchlist";

vi.mock("../../lib/daily-prices", () => ({ listInstruments: vi.fn() }));
vi.mock("../../lib/watchlist", () => ({ readWatchlist: vi.fn(), setWatchlistMember: vi.fn() }));

const first: Instrument = { id: "10000000-0000-0000-0000-000000000001", symbol: "S-AO", exchangeMic: "XAAA", name: "Alder", currency: "USD", isSample: true };
const alternate: Instrument = { ...first, id: "10000000-0000-0000-0000-000000000003", exchangeMic: "XBBB", name: "Alder alternate", currency: "EUR" };
const catalogue = { items: [first, alternate], offset: 0, limit: 50 };
const saved = () => within(screen.getByRole("region", { name: "Your watchlist" }));
const status = () => screen.getByRole("status", { name: "Watchlist status" });
const select = (stock = first) => fireEvent.change(screen.getByRole("combobox"), { target: { value: stock.id } });
const add = () => screen.getByRole("button", { name: "Add S-AO / XAAA" });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listInstruments).mockResolvedValue(catalogue);
  vi.mocked(readWatchlist).mockResolvedValue({ items: [] });
  vi.mocked(setWatchlistMember).mockResolvedValue();
});

it("keeps list and catalogue reads independent and offers empty catalogue setup", async () => {
  vi.mocked(listInstruments).mockRejectedValueOnce(new Error("offline"));
  vi.mocked(readWatchlist).mockResolvedValue({ items: [alternate] });
  render(<WatchlistsView />);
  const link = await screen.findByRole("link", { name: "Open S-AO / XBBB price history" });
  expect(link).toHaveAttribute("href", `/price-history?instrument=${alternate.id}`);
  expect(screen.getByRole("alert")).toHaveTextContent("Saved watchlist links are still available");
  vi.mocked(listInstruments).mockResolvedValueOnce({ ...catalogue, items: [] });
  fireEvent.click(screen.getByRole("button", { name: "Retry catalogue" }));
  expect(await screen.findByText(/catalogue is empty/)).toHaveTextContent("sample-instruments.sql or real-instruments.sql");
  expect(link).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Reload catalogue" }));
  await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Alder"));
  expect(setWatchlistMember).not.toHaveBeenCalled();
});

it("recovers a failed membership read without hiding catalogue or claiming the list is empty", async () => {
  vi.mocked(readWatchlist).mockRejectedValueOnce(new Error("offline"));
  render(<WatchlistsView />);
  await screen.findByRole("alert");
  expect(screen.queryByText(/Your watchlist is empty/)).not.toBeInTheDocument();
  select();
  expect(add()).toBeDisabled();
  expect(screen.getByRole("combobox")).toHaveTextContent("Alder");
  fireEvent.click(screen.getByRole("button", { name: "Reload watchlist" }));
  await screen.findByText(/Your watchlist is empty/);
  expect(add()).toBeEnabled();
});

it("identifies same-symbol samples by UUID and confirms adds/removals only after GET", async () => {
  vi.mocked(readWatchlist).mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce({ items: [alternate] }).mockResolvedValueOnce({ items: [] });
  render(<WatchlistsView />);
  await screen.findByText(/Your watchlist is empty/);
  expect(screen.getByRole("option", { name: /XAAA/ })).toHaveTextContent("USD / Sample");
  expect(screen.getByRole("option", { name: /XBBB/ })).toHaveTextContent("EUR / Sample");
  select(alternate);
  fireEvent.click(screen.getByRole("button", { name: "Add S-AO / XBBB" }));
  await screen.findByRole("link", { name: /Open S-AO \/ XBBB/ });
  expect(setWatchlistMember).toHaveBeenCalledWith(alternate.id, true, expect.any(AbortSignal));
  expect(screen.getByRole("button", { name: "Already watched S-AO / XBBB" })).toBeDisabled();
  expect(saved().getByText("S-AO / XBBB / EUR / Sample")).toBeVisible();
  const remove = screen.getByRole("button", { name: "Remove S-AO / XBBB" });
  remove.focus();
  fireEvent.click(remove);
  await waitFor(() => expect(screen.getByRole("button", { name: "Reload watchlist" })).toHaveFocus());
  expect(setWatchlistMember).toHaveBeenLastCalledWith(alternate.id, false, expect.any(AbortSignal));
  expect(readWatchlist).toHaveBeenCalledTimes(3);
  expect(status()).toHaveTextContent("Membership checked: S-AO / XBBB is not watched.");
});

it("serializes repeated clicks and never shows optimistic membership", async () => {
  const writing = Promise.withResolvers<void>();
  const checking = Promise.withResolvers<Watchlist>();
  vi.mocked(setWatchlistMember).mockReturnValue(writing.promise);
  vi.mocked(readWatchlist).mockResolvedValueOnce({ items: [] }).mockReturnValueOnce(checking.promise);
  render(<WatchlistsView />);
  await screen.findByText(/Your watchlist is empty/);
  select();
  fireEvent.click(add());
  fireEvent.click(add());
  expect(setWatchlistMember).toHaveBeenCalledOnce();
  expect(add()).toBeDisabled();
  expect(screen.getByRole("button", { name: "Reload watchlist" })).toBeDisabled();
  expect(status()).toHaveTextContent("Adding S-AO");
  await act(async () => writing.resolve());
  expect(saved().queryByRole("listitem")).not.toBeInTheDocument();
  expect(add()).toBeDisabled();
  await act(async () => checking.resolve({ items: [first] }));
  expect(saved().getAllByRole("listitem")).toHaveLength(1);
  expect(status()).toHaveTextContent("is watched.");
});

it("distinguishes a confirmed write with failed refresh and reconciles without another write", async () => {
  vi.mocked(readWatchlist).mockResolvedValueOnce({ items: [] }).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ items: [first] });
  render(<WatchlistsView />);
  await screen.findByText(/Your watchlist is empty/);
  select();
  fireEvent.click(add());
  expect(await screen.findByRole("alert")).toHaveTextContent("Write confirmed by the API, but current membership is unconfirmed.");
  expect(add()).toBeDisabled();
  expect(saved().queryByRole("listitem")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reload watchlist" }));
  await screen.findByRole("link", { name: /Open S-AO/ });
  expect(status()).toHaveTextContent("is watched.");
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(setWatchlistMember).toHaveBeenCalledOnce();
});

it("offers an explicit retry after a rejected write", async () => {
  vi.mocked(setWatchlistMember).mockRejectedValueOnce(new ApiError("Browser origin is not allowed.", 403, null));
  render(<WatchlistsView />);
  await screen.findByText(/Your watchlist is empty/);
  select();
  fireEvent.click(add());
  expect(await screen.findByRole("alert")).toHaveTextContent("Write rejected.");
  expect(add()).toBeEnabled();
  expect(readWatchlist).toHaveBeenCalledOnce();
  vi.mocked(readWatchlist).mockResolvedValue({ items: [first] });
  fireEvent.click(add());
  await screen.findByRole("link", { name: /Open S-AO/ });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it.each([true, false])("reconciles an ambiguous timeout before claiming the outcome (committed=%s)", async committed => {
  const checking = Promise.withResolvers<Watchlist>();
  vi.mocked(setWatchlistMember).mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError"));
  vi.mocked(readWatchlist).mockResolvedValueOnce({ items: [] }).mockReturnValueOnce(checking.promise);
  render(<WatchlistsView />);
  await screen.findByText(/Your watchlist is empty/);
  select();
  fireEvent.click(add());
  await waitFor(() => expect(readWatchlist).toHaveBeenCalledTimes(2));
  expect(screen.getByRole("alert")).toHaveTextContent("write response was not confirmed");
  expect(add()).toBeDisabled();
  await act(async () => checking.resolve({ items: committed ? [first] : [] }));
  expect(status()).toHaveTextContent(`is ${committed ? "watched" : "not watched"}.`);
  if (committed) expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  else {
    expect(screen.getByRole("alert")).toHaveTextContent("Retry the Add or Remove action");
    expect(add()).toBeEnabled();
  }
});

it("keeps an unknown outcome explicit if reconciliation also fails, then recovers", async () => {
  vi.mocked(setWatchlistMember).mockRejectedValueOnce(new TypeError("Network failure"));
  vi.mocked(readWatchlist).mockResolvedValueOnce({ items: [] }).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ items: [first] });
  render(<WatchlistsView />);
  await screen.findByText(/Your watchlist is empty/);
  select();
  fireEvent.click(add());
  await waitFor(() => expect(saved().getAllByRole("alert").some(alert => alert.textContent?.includes("Write outcome is unknown."))).toBe(true));
  expect(add()).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Reload watchlist" }));
  await screen.findByRole("link", { name: /Open S-AO/ });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(setWatchlistMember).toHaveBeenCalledOnce();
});

it("ignores an old membership read after a superseding reload", async () => {
  const old = Promise.withResolvers<Watchlist>();
  vi.mocked(readWatchlist).mockReturnValueOnce(old.promise).mockResolvedValueOnce({ items: [alternate] });
  render(<WatchlistsView />);
  fireEvent.click(screen.getByRole("button", { name: "Reload watchlist" }));
  await screen.findByRole("link", { name: /Open S-AO \/ XBBB/ });
  expect(vi.mocked(readWatchlist).mock.calls[0][0].aborted).toBe(true);
  await act(async () => old.resolve({ items: [first] }));
  expect(saved().getAllByRole("listitem")).toHaveLength(1);
  expect(saved().queryByRole("link", { name: /XAAA/ })).not.toBeInTheDocument();
});

it("supports later pages, an empty trailing page and a superseded catalogue read", async () => {
  const full = Array.from({ length: 50 }, (_, index) => ({ ...first, id: `id-${index}`, symbol: `S-${index}` }));
  const old = Promise.withResolvers<typeof catalogue>();
  vi.mocked(listInstruments).mockResolvedValueOnce({ ...catalogue, items: full }).mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(catalogue).mockResolvedValueOnce({ ...catalogue, items: full })
    .mockResolvedValueOnce({ ...catalogue, offset: 50, items: [alternate] })
    .mockResolvedValueOnce({ ...catalogue, items: full }).mockResolvedValueOnce({ ...catalogue, offset: 50, items: [] });
  render(<WatchlistsView />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Next listings" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Next listings" }));
  fireEvent.click(screen.getByRole("button", { name: "Previous listings" }));
  await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Alder alternate"));
  await act(async () => old.resolve({ ...catalogue, offset: 50, items: [] }));
  expect(screen.queryByText(/No listings on this page/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reload catalogue" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Next listings" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Next listings" }));
  await waitFor(() => expect(screen.getByRole("combobox")).toHaveTextContent("Alder alternate"));
  select(alternate);
  vi.mocked(readWatchlist).mockResolvedValue({ items: [alternate] });
  fireEvent.click(screen.getByRole("button", { name: "Add S-AO / XBBB" }));
  await screen.findByRole("link", { name: /Open S-AO \/ XBBB/ });
  fireEvent.click(screen.getByRole("button", { name: "Previous listings" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Next listings" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Next listings" }));
  await screen.findByText(/No listings on this page/);
  expect(screen.getByRole("button", { name: "Previous listings" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Next listings" })).toBeDisabled();
  expect(setWatchlistMember).toHaveBeenCalledOnce();
});
