import { syncAllArtistListeners } from "../lib/listeners-sync";

async function main() {
  const result = await syncAllArtistListeners();
  if (!result.ok) {
    console.error(result.error || "Sync failed.");
    process.exit(1);
  }
  for (const row of result.results) {
    if (row.ok) {
      console.log(`${row.name}: ${row.listeners?.toLocaleString("en-US")} on ${row.date}${row.updated ? " (updated)" : " (unchanged)"}`);
    } else {
      console.error(`${row.name}: ${row.error}`);
    }
  }
  if (result.results.some((row) => !row.ok)) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
