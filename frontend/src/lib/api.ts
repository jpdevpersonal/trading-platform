export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly retryAfter: string | null) { super(message); }
}

export async function apiRequest(path: string, signal: AbortSignal, method = "GET", body?: unknown): Promise<Response> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) throw new Error("Set NEXT_PUBLIC_API_BASE_URL before starting the web app.");
  const response = await fetch(new URL(path, base), {
    method,
    signal: AbortSignal.any([signal, AbortSignal.timeout(method === "POST" ? 20_000 : 8_000)]),
    headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store", credentials: "omit",
  });
  if (!response.ok) {
    const value: unknown = await response.json();
    const problem = typeof value === "object" && value !== null ? value : {};
    const title = "title" in problem && typeof problem.title === "string" ? problem.title : `Request returned HTTP ${response.status}.`;
    const detail = "detail" in problem && typeof problem.detail === "string" ? ` ${problem.detail}` : "";
    throw new ApiError(title + detail, response.status, response.headers.get("Retry-After"));
  }
  return response;
}
