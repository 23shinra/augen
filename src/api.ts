/** Запросы к серверу Augen. code — причина отказа: wrong, taken, many, session… */
export class ApiError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code);
  }
}

export async function call<T = object>(path: string, body?: object, timeout = 20_000): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new ApiError("network", 0);
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new ApiError(data?.error ?? "server", response.status);
  return data;
}

/** Запись в журнал. Никогда не мешает работе: ошибки не важны. */
export function track(type: "view" | "generate" | "download" | "error", detail: Record<string, string | number | boolean>) {
  void fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, detail }),
    keepalive: true,
  }).catch(() => undefined);
}

export function trackErrors() {
  let left = 10;
  const report = (message: string) => {
    if (left-- > 0 && !window.location.pathname.startsWith("/superadmin")) track("error", { message: message.slice(0, 500), path: window.location.pathname });
  };
  window.addEventListener("error", (event) => event.message && report(event.message));
  window.addEventListener("unhandledrejection", (event) => report(String(event.reason)));
}
