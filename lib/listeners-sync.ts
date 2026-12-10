import { getArtist, listArtists, logActivity, syncListeners, writeRow } from "@/lib/db";
import { query } from "@/lib/pg";
import { latestSpotifyListeners, soundchartsConfigured, spotifyArtistId } from "@/lib/soundcharts";
import type { Artist } from "@/lib/types";

export type ListenerSyncResult = {
  artistId: string;
  name: string;
  ok: boolean;
  listeners?: number;
  date?: string;
  updated?: boolean;
  error?: string;
};

async function existingLog(artistId: string, logDate: string) {
  const rows = await query<{ id: string; listeners: number }>(
    "SELECT id, listeners FROM listener_logs WHERE artist_id = ? AND log_date = ? ORDER BY created_at DESC LIMIT 1",
    [artistId, logDate]
  );
  return rows[0] ?? null;
}

export async function upsertSoundchartsLog(artist: Artist, point: { date: string; listeners: number }) {
  const existing = await existingLog(artist.id, point.date);
  if (existing) {
    if (existing.listeners === point.listeners) {
      await syncListeners(artist.id);
      return { updated: false, listeners: point.listeners, date: point.date };
    }
    await writeRow("listener_logs", existing.id, {
      listeners: point.listeners,
      note: "Soundcharts",
    });
  } else {
    await writeRow("listener_logs", null, {
      artist_id: artist.id,
      log_date: point.date,
      listeners: point.listeners,
      note: "Soundcharts",
      created_at: new Date().toISOString(),
    });
  }
  await syncListeners(artist.id);
  await logActivity(
    artist.id,
    "Listeners",
    `${artist.name} at ${point.listeners.toLocaleString("en-US")} monthly (Soundcharts).`
  );
  return { updated: true, listeners: point.listeners, date: point.date };
}

export async function syncArtistListeners(artistId: string): Promise<ListenerSyncResult> {
  const artist = await getArtist(artistId);
  if (!artist) return { artistId, name: "Unknown", ok: false, error: "Artist not on file." };
  if (!soundchartsConfigured()) {
    return { artistId, name: artist.name, ok: false, error: "Soundcharts is not configured." };
  }
  const spotifyId = spotifyArtistId(artist.spotify_url);
  if (!spotifyId) {
    return { artistId, name: artist.name, ok: false, error: "Add the Spotify artist link first." };
  }
  try {
    const point = await latestSpotifyListeners(spotifyId);
    const saved = await upsertSoundchartsLog(artist, point);
    return {
      artistId,
      name: artist.name,
      ok: true,
      listeners: saved.listeners,
      date: saved.date,
      updated: saved.updated,
    };
  } catch (error) {
    return {
      artistId,
      name: artist.name,
      ok: false,
      error: error instanceof Error ? error.message : "Could not pull listeners.",
    };
  }
}

export async function syncAllArtistListeners() {
  if (!soundchartsConfigured()) {
    return { ok: false as const, error: "Soundcharts is not configured.", results: [] as ListenerSyncResult[] };
  }
  const artists = (await listArtists()).filter((artist) => spotifyArtistId(artist.spotify_url));
  const results: ListenerSyncResult[] = [];
  for (const artist of artists) {
    results.push(await syncArtistListeners(artist.id));
  }
  return { ok: true as const, results };
}
