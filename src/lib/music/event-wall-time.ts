export function isEventTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return value === "UTC" || value.includes("/");
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}

export function toEventWallTime(date: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const values = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
}

export function fromEventWallTime(wallTime: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wallTime) || !isEventTimeZone(timeZone)) return null;
  const timestamp = Date.parse(`${wallTime}:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 16) !== wallTime) return null;
  for (const sample of [timestamp - 86_400_000, timestamp, timestamp + 86_400_000]) {
    const localTimestamp = Date.parse(`${toEventWallTime(new Date(sample), timeZone)}:00Z`);
    const result = new Date(timestamp - (localTimestamp - sample));
    if (toEventWallTime(result, timeZone) === wallTime) return result;
  }
  return null;
}
