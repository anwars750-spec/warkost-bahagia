const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit",
  day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function formatPrintOrderTime(value) {
  if (!value) return null;
  const raw = String(value).trim();
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw)
    ? raw.replace(" ", "T") + "Z" : raw;
  if (!(value instanceof Date) && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)) return null;
  const date = value instanceof Date ? value : new Date(normalized);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(clock.formatToParts(date).map(({type,value}) => [type,value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute} WIB`;
}
