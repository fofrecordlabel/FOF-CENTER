const ZONE = "America/New_York";

export function deskParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const day = `${pick("year")}-${pick("month")}-${pick("day")}`;
  const hour = pick("hour");
  return { day, hour, bucket: `${day}T${hour}` };
}

export function jobKey(job: string, cadence: "hour" | "day", date = new Date()) {
  const stamp = deskParts(date);
  return cadence === "hour" ? `${job}:${stamp.day}:${stamp.hour}` : `${job}:${stamp.day}`;
}

export function retryAt(attempts: number, now = Date.now()) {
  const wait = 15 * attempts * attempts * 60 * 1000;
  return new Date(now + wait).toISOString();
}
