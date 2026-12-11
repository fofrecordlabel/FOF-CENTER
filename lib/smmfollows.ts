const ENDPOINT = "https://smmfollows.com/api/v2";

export type SmmValue = string | number | boolean | undefined;

export type SmmBalance = {
  balance: string;
  currency: string;
};

export type SmmService = {
  service: number;
  name: string;
  type: string;
  category: string;
  rate: string;
  min: string;
  max: string;
  refill: boolean;
  cancel: boolean;
};

export type SmmOrderStatus = {
  charge: string;
  start_count: string;
  status: string;
  remains: string;
  currency: string;
};

export type SmmOrderInput = {
  service: number | string;
  link?: string;
  quantity?: number | string;
  runs?: number | string;
  interval?: number | string;
  keywords?: string;
  comments?: string;
  usernames?: string;
  hashtag?: string;
  username?: string;
  min?: number | string;
  max?: number | string;
  posts?: number | string;
  old_posts?: number | string;
  delay?: number | string;
  expiry?: string;
  answer_number?: number | string;
  groups?: string;
};

type SmmError = { error: string };

function apiKey(explicit?: string) {
  const key = explicit || process.env.SMMFOLLOWS_API_KEY;
  if (!key) throw new Error("SMMFOLLOWS_API_KEY is not set.");
  return key;
}

function isError(value: unknown): value is SmmError {
  return Boolean(value) && typeof value === "object" && value !== null && !Array.isArray(value) && "error" in value;
}

export async function smm<T>(action: string, params: Record<string, SmmValue> = {}, key?: string): Promise<T> {
  const body = new URLSearchParams();
  body.set("key", apiKey(key));
  body.set("action", action);
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    body.set(name, String(value));
  }

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
  });
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`SMMFollows returned a non-JSON response (${response.status}).`);
  }
  if (!response.ok) {
    throw new Error(isError(data) ? String(data.error) : `SMMFollows request failed (${response.status}).`);
  }
  if (isError(data)) throw new Error(String(data.error));
  return data as T;
}

export function balance(key?: string) {
  return smm<SmmBalance>("balance", {}, key);
}

export function services(key?: string) {
  return smm<SmmService[]>("services", {}, key);
}

export function addOrder(input: SmmOrderInput, key?: string) {
  return smm<{ order: number }>("add", input, key);
}

export function orderStatus(order: number | string, key?: string) {
  return smm<SmmOrderStatus>("status", { order }, key);
}

export function ordersStatus(orders: Array<number | string>, key?: string) {
  return smm<Record<string, SmmOrderStatus | SmmError>>("status", { orders: orders.join(",") }, key);
}

export async function statusesFor(orders: string[]) {
  const out = new Map<string, SmmOrderStatus | { error: string }>();
  for (let index = 0; index < orders.length; index += 100) {
    const chunk = orders.slice(index, index + 100);
    const data = await ordersStatus(chunk);
    for (const id of chunk) {
      const row = data[id];
      if (!row) out.set(id, { error: "No status returned." });
      else if ("error" in row) out.set(id, { error: String(row.error) });
      else out.set(id, row);
    }
  }
  return out;
}

export function orderIsRunning(status: string) {
  const value = status.toLowerCase();
  return value === "pending" || value === "processing" || value.includes("progress") || value === "awaiting";
}

export function cancelOrders(orders: Array<number | string>, key?: string) {
  return smm<Array<{ order: number; cancel: number | SmmError }>>("cancel", { orders: orders.join(",") }, key);
}

export function refillOrder(order: number | string, key?: string) {
  return smm<{ refill: string }>("refill", { order }, key);
}

export function refillOrders(orders: Array<number | string>, key?: string) {
  return smm<Array<{ order: number; refill: number | SmmError }>>("refill", { orders: orders.join(",") }, key);
}

export function refillStatus(refill: number | string, key?: string) {
  return smm<{ status: string }>("refill_status", { refill }, key);
}

export function refillStatuses(refills: Array<number | string>, key?: string) {
  return smm<Array<{ refill: number; status: string | SmmError }>>("refill_status", { refills: refills.join(",") }, key);
}
