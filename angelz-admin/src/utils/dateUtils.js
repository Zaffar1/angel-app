/**
 * Dynamically detects the user's current IANA timezone from browser/device settings.
 * Falls back safely to "UTC" if Intl timezone detection is unavailable.
 */
export function getUserTimeZone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === "string") {
      new Intl.DateTimeFormat(undefined, { timeZone: tz });
      return tz;
    }
  } catch {
    // Fallback below
  }
  return "UTC";
}

/**
 * Safely parses any server timestamp (UTC ISO with Z, MySQL YYYY-MM-DD HH:mm:ss,
 * ISO without offset, Unix epoch, or Date object) as a UTC instant.
 */
export function parseDate(dateStr) {
  if (!dateStr) return null;
  if (dateStr instanceof Date) return isNaN(dateStr.getTime()) ? null : dateStr;

  let str = String(dateStr).trim();
  if (!str) return null;

  if (/^\d+$/.test(str)) {
    const num = Number(str);
    const d = new Date(str.length === 10 ? num * 1000 : num);
    return isNaN(d.getTime()) ? null : d;
  }

  if (/^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}/.test(str)) {
    str = str.replace(" ", "T") + "Z";
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  }

  if (str.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
    const d = new Date(str + "Z");
    if (!isNaN(d.getTime())) return d;
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(str)) {
    const d = new Date(str + ":00Z");
    if (!isNaN(d.getTime())) return d;
  }

  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Formats a date or timestamp in the viewing user's browser timezone.
 * Pure DATE strings ("YYYY-MM-DD") are formatted without shifting calendar day.
 */
export function formatDate(dateString, fallback = "N/A") {
  if (!dateString) return fallback;
  const str = String(dateString).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toLocaleDateString(undefined, {
      timeZone: "UTC",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  const date = parseDate(dateString);
  if (!date || isNaN(date.getTime())) return fallback;
  return date.toLocaleDateString(undefined, {
    timeZone: getUserTimeZone(),
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/**
 * Formats a full datetime instant in the viewing user's browser timezone.
 */
export function formatDateTime(dateString, fallback = "N/A") {
  if (!dateString) return fallback;
  const date = parseDate(dateString);
  if (!date || isNaN(date.getTime())) return fallback;
  return date.toLocaleString(undefined, {
    timeZone: getUserTimeZone(),
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
