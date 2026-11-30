import { apiRequest } from "./api";
import { isInstrument, type Instrument } from "./daily-prices";

export type Watchlist = { items: Instrument[] };
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export async function readWatchlist(signal: AbortSignal): Promise<Watchlist> {
  const response = await apiRequest("/api/v1/watchlist", signal);
  const value: unknown = await response.json();
  if (typeof value !== "object" || value === null || !("items" in value) || !Array.isArray(value.items)
    || !value.items.every((item: unknown) => isInstrument(item) && uuid.test(item.id) && item.id !== "00000000-0000-0000-0000-000000000000")
    || new Set(value.items.map((item: Instrument) => item.id.toLowerCase())).size !== value.items.length) {
    throw new Error("Unexpected watchlist API response.");
  }
  return { items: value.items };
}

export async function setWatchlistMember(id: string, watched: boolean, signal: AbortSignal): Promise<void> {
  const response = await apiRequest(`/api/v1/watchlist/items/${encodeURIComponent(id)}`, signal, watched ? "PUT" : "DELETE");
  if (response.status !== 204) throw new Error("Unexpected watchlist mutation response. Reload to confirm membership.");
}
