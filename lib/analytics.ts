/**
 * Unified conversion & funnel tracking helper for Meta Pixel (fbq) and Google Tag Manager (dataLayer).
 * Deduplicates Lead and Purchase events across redirects and refreshes via sessionStorage.
 */

function hasFiredSessionEvent(storageKey: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(storageKey) === "1";
  } catch {
    return false;
  }
}

function markSessionEventFired(storageKey: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(storageKey, "1");
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function pushDataLayer(payload: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as { dataLayer?: Array<Record<string, unknown>> };
  w.dataLayer = w.dataLayer || [];
  w.dataLayer.push(payload);
}

function trackFbq(eventName: string, params: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as { fbq?: (...args: unknown[]) => void };
  if (typeof w.fbq === "function") {
    w.fbq("track", eventName, params);
  }
}

export function trackInitiateCheckout({
  value = 44991,
  numItems = 1,
  contentName = "Aquaforce 1400 PSI Tech",
}: {
  value?: number;
  numItems?: number;
  contentName?: string;
} = {}): void {
  trackFbq("InitiateCheckout", {
    value,
    currency: "INR",
    content_name: contentName,
    content_type: "product",
    num_items: numItems,
  });

  pushDataLayer({
    event: "begin_checkout",
    ecommerce: {
      currency: "INR",
      value,
      items: [
        {
          item_id: "aquaforce-1400",
          item_name: contentName,
          price: value / Math.max(numItems, 1),
          quantity: numItems,
        },
      ],
    },
  });
}

export function trackLead({
  source,
  contentName = "Aquaforce 1400 Bulk Inquiry",
  dedupeKey,
}: {
  source: string;
  contentName?: string;
  dedupeKey?: string;
}): void {
  const key = dedupeKey ? `promec_lead_${dedupeKey}` : "";
  if (key && hasFiredSessionEvent(key)) return;
  if (key) markSessionEventFired(key);

  trackFbq("Lead", {
    content_name: contentName,
    content_category: source,
    currency: "INR",
  });

  pushDataLayer({
    event: "generate_lead",
    lead_source: source,
    content_name: contentName,
  });
}

export function trackPurchase({
  value = 44991,
  currency = "INR",
  contentName = "AQUAFORCE 1400 PSI TECH Cordless Washer",
  numItems = 1,
  orderId,
  paymentId,
  method,
}: {
  value?: number;
  currency?: string;
  contentName?: string;
  numItems?: number;
  orderId?: string;
  paymentId?: string;
  method?: string;
}): void {
  const txId = (orderId || paymentId || "").trim();
  const key = txId ? `promec_purchase_${txId}` : "";
  if (key && hasFiredSessionEvent(key)) return;
  if (key) markSessionEventFired(key);

  trackFbq("Purchase", {
    value,
    currency,
    content_name: contentName,
    content_type: "product",
    num_items: numItems,
    ...(txId ? { order_id: txId } : {}),
  });

  pushDataLayer({
    event: "purchase",
    ecommerce: {
      transaction_id: txId || undefined,
      value,
      currency,
      payment_type: method || undefined,
      items: [
        {
          item_id: "aquaforce-1400",
          item_name: contentName,
          price: value / Math.max(numItems, 1),
          quantity: numItems,
        },
      ],
    },
  });
}
