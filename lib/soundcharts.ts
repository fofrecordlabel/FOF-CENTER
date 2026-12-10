const TOKEN_URL = "https://account.soundcharts.com/oauth/token";
const API = "https://customer.api.soundcharts.com";

type TokenCache = { value: string; expiresAt: number };
let tokenCache: TokenCache | null = null;

export type SoundchartsPoint = {
  date: string;
  listeners: number;
};

function credentials() {
  const id = process.env.SOUNDCHARTS_CLIENT_ID?.trim();
  const secret = process.env.SOUNDCHARTS_CLIENT_SECRET?.trim();
  if (!id || !secret) throw new Error("Soundcharts is not configured.");
  return { id, secret };
}

export function soundchartsConfigured() {
  return Boolean(process.env.SOUNDCHARTS_CLIENT_ID?.trim() && process.env.SOUNDCHARTS_CLIENT_SECRET?.trim());
}

export function spotifyArtistId(url: string | null | undefined) {
  if (!url) return null;
  const match = url.match(/open\.spotify\.com\/artist\/([a-zA-Z0-9]+)/i);
  return match?.[1] ?? null;
}

async function accessToken() {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 30_000) return tokenCache.value;
  const { id, secret } = credentials();
  const basic = Buffer.from(`${id}:${secret}`).toString("base64");
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });
  const data = (await response.json().catch(() => null)) as { access_token?: string; expires_in?: number; error?: string } | null;
  if (!response.ok || !data?.access_token) {
    throw new Error(data?.error || "Could not sign in to Soundcharts.");
  }
  tokenCache = {
    value: data.access_token,
    expiresAt: Date.now() + Math.max(60, Number(data.expires_in ?? 900) - 30) * 1000,
  };
  return tokenCache.value;
}

async function soundchartsGet<T>(path: string): Promise<T> {
  const token = await accessToken();
  const response = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = (await response.json().catch(() => null)) as T & { errors?: unknown[] };
  if (response.status === 404) throw new Error("Artist not found on Soundcharts yet.");
  if (!response.ok) {
    throw new Error(`Soundcharts ${response.status}.`);
  }
  return data;
}

export async function soundchartsUuidForSpotify(spotifyId: string) {
  const data = await soundchartsGet<{ object?: { uuid?: string } }>(`/api/v2.9/artist/by-platform/spotify/${encodeURIComponent(spotifyId)}`);
  const uuid = data.object?.uuid;
  if (!uuid) throw new Error("Soundcharts did not return an artist id.");
  return uuid;
}

export async function latestSpotifyListeners(spotifyId: string): Promise<SoundchartsPoint> {
  const uuid = await soundchartsUuidForSpotify(spotifyId);
  const data = await soundchartsGet<{
    items?: Array<{ date?: string; value?: number }>;
  }>(`/api/v2/artist/${encodeURIComponent(uuid)}/streaming/spotify/listening?sort=desc&limit=1`);
  const item = data.items?.[0];
  const listeners = Number(item?.value);
  const rawDate = String(item?.date ?? "");
  const date = rawDate.slice(0, 10);
  if (!Number.isFinite(listeners) || listeners < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Soundcharts did not return monthly listeners.");
  }
  return { date, listeners: Math.round(listeners) };
}
