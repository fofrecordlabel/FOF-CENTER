// Recording codes for BigDeuceFOF.
// Primary source: BigDeuceFOF ISRC Catalog, extracted from DistroKid earnings on December 14, 2026.
// Checked against DistroKid statement 54948. The MLC annual summary is publishing money and has no ISRCs.
// 4PF was issued twice. The catalog lists QZHN62530124 first. Statement 54948 paid QZLBC2513563.

export type IsrcKind = "master" | "feature";

export type IsrcRecord = {
  title: string;
  isrc: string;
  also?: string;
  kind: IsrcKind;
  onStatement: boolean;
  alsoOnStatement?: boolean;
  upc?: string;
  alsoUpc?: string;
};

export const ISRC_CATALOG: IsrcRecord[] = [
  { title: "2 Much", isrc: "QZNWQ2570971", kind: "master", onStatement: true, upc: "199334977000" },
  { title: "4PF", isrc: "QZHN62530124", also: "QZLBC2513563", kind: "master", onStatement: false, alsoOnStatement: true, alsoUpc: "199079905016" },
  { title: "Act Upp", isrc: "QZNMU2495027", kind: "master", onStatement: false },
  { title: "Andale", isrc: "QZK6H2519127", kind: "master", onStatement: true },
  { title: "Carolina Nigga", isrc: "QT3EX2601963", kind: "master", onStatement: false },
  { title: "Contraband", isrc: "QZNMY2359557", kind: "master", onStatement: false },
  { title: "Da Gang", isrc: "QZPLR2338772", kind: "master", onStatement: false },
  { title: "Dippp", isrc: "QZNMU2430132", kind: "master", onStatement: true, upc: "199512799226" },
  { title: "Ebola", isrc: "QZZ7S2403019", kind: "master", onStatement: true, upc: "199097431993" },
  { title: "Get Slimed", isrc: "QZDA52670919", kind: "master", onStatement: false },
  { title: "Givenchy", isrc: "QZNWU2341903", kind: "master", onStatement: false },
  { title: "John Wick", isrc: "QZNMX2339119", kind: "master", onStatement: false },
  { title: "Ju And Mel", isrc: "QT3FB2595001", kind: "master", onStatement: false },
  { title: "Kendrick Perkins", isrc: "QZNWW2398195", kind: "master", onStatement: false },
  { title: "Leanade", isrc: "QZWFH2509866", kind: "master", onStatement: true, upc: "199735072359" },
  { title: "Lowkey", isrc: "QZRP52324195", kind: "master", onStatement: true, upc: "197994362525" },
  { title: "Mute", isrc: "QZFZ62557243", kind: "master", onStatement: true, upc: "199088385281" },
  { title: "My Mind", isrc: "QZZ7W2685217", kind: "master", onStatement: false },
  { title: "Not Regular", isrc: "QZFYY2458502", kind: "master", onStatement: false },
  { title: "Oprah (Freestyle)", isrc: "QZTBA2650524", kind: "master", onStatement: false },
  { title: "Racks", isrc: "QZDA52524309", kind: "master", onStatement: true, upc: "199732999505" },
  { title: "Signed a Deal", isrc: "QZWFV2582796", kind: "master", onStatement: true, upc: "199732694578" },
  { title: "Stand on Business", isrc: "QZWFJ2337975", kind: "master", onStatement: false },
  { title: "Take It Off (feat. Baby 8)", isrc: "QZTAW2333052", kind: "master", onStatement: false },
  { title: "Take a Loss", isrc: "QZHNC2605828", kind: "master", onStatement: false },
  { title: "Taliban", isrc: "QZES62518268", kind: "master", onStatement: false },
  { title: "WTF", isrc: "QZWFV2585455", kind: "master", onStatement: false },
  { title: "WWE", isrc: "QZHNA2576875", kind: "master", onStatement: false },
  { title: "Wipe Me Down", isrc: "QZWFE2402506", kind: "master", onStatement: false },
  { title: "vyral", isrc: "QZWFX2627149", kind: "master", onStatement: false },
  { title: "help dis pain (feat. BigDeuceFOF)", isrc: "QT3F42669558", kind: "feature", onStatement: false },
  { title: "Tubman (feat. BigDeuceFOF)", isrc: "QT6F52656075", kind: "feature", onStatement: false },
];

export function compactIsrc(value: string | null | undefined) {
  if (!value) return "";
  return value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

export function normalizeTitle(value: string) {
  return value
    .toLowerCase()
    .replace(/\((?:feat|ft|featuring)\b[^)]*\)/gi, " ")
    .replace(/\b(?:feat|ft|featuring)\b\.?\s+.*/i, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "");
}

const BY_TITLE = new Map<string, IsrcRecord>();
for (const record of ISRC_CATALOG) {
  const key = normalizeTitle(record.title);
  if (!key || BY_TITLE.has(key)) throw new Error(`ISRC catalog title collision: ${record.title}`);
  if (compactIsrc(record.isrc).length !== 12) throw new Error(`ISRC must be 12 characters: ${record.title}`);
  if (record.also && compactIsrc(record.also).length !== 12) throw new Error(`Alternate ISRC must be 12 characters: ${record.title}`);
  BY_TITLE.set(key, record);
}

export function matchIsrc(title: string) {
  return BY_TITLE.get(normalizeTitle(title)) ?? null;
}

export function isrcForTitle(title: string) {
  return matchIsrc(title)?.isrc ?? null;
}

export function shownCodes(title: string, filed?: string | null) {
  const entry = matchIsrc(title);
  const current = compactIsrc(filed);
  if (!entry) return { code: current || null, also: null as string | null };
  const extra = compactIsrc(entry.also);
  if (current && extra && current === extra) return { code: entry.also ?? entry.isrc, also: entry.isrc };
  return { code: entry.isrc, also: entry.also ?? null };
}

export function isrcParts(value: string) {
  const code = compactIsrc(value);
  if (code.length !== 12) return null;
  return [code.slice(0, 2), code.slice(2, 5), code.slice(5, 7), code.slice(7)] as const;
}
