const SESSION_KEY = "wot_session_id";

export function getAnalyticsSessionId() {
  if (typeof window === "undefined") return "";
  const existing = window.localStorage.getItem(SESSION_KEY);
  if (existing) return existing;
  const created = crypto.randomUUID();
  window.localStorage.setItem(SESSION_KEY, created);
  return created;
}

export async function trackEvent(eventType: string, payload?: { productSku?: string; strategy?: string; meta?: Record<string, unknown> }) {
  const sessionId = getAnalyticsSessionId();
  await fetch("/api/analytics/event", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      event_type: eventType,
      session_id: sessionId,
      product_sku: payload?.productSku ?? "",
      strategy: payload?.strategy ?? "",
      meta: payload?.meta ?? {},
    }),
  }).catch(() => undefined);
}
