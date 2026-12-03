const DEFAULT_TIMEZONE = 'UTC';

const pad = (n) => String(n).padStart(2, '0');

/**
 * Validates whether a timezone identifier is a supported IANA timezone.
 */
function isValidTimeZone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

/**
 * Normalizes a candidate timezone string to a valid IANA timezone, falling back to UTC.
 */
function resolveTimeZone(tz, fallback = DEFAULT_TIMEZONE) {
  if (isValidTimeZone(tz)) return tz.trim();
  if (fallback !== DEFAULT_TIMEZONE && isValidTimeZone(fallback)) return fallback.trim();
  return DEFAULT_TIMEZONE;
}

/**
 * Extracts a validated IANA timezone from an incoming Express request.
 */
function extractRequestTimeZone(req) {
  if (!req) return DEFAULT_TIMEZONE;
  const candidates = [
    req.headers?.['x-timezone'],
    req.body?.timezone,
    req.query?.timezone,
  ];
  for (const candidate of candidates) {
    const val = Array.isArray(candidate) ? candidate[0] : candidate;
    if (isValidTimeZone(val)) {
      return val.trim();
    }
  }
  return DEFAULT_TIMEZONE;
}

/**
 * Formats a JS Date (instant) into MySQL UTC "YYYY-MM-DD HH:mm:ss".
 */
function dateToMySQLUTC(date) {
  if (!(date instanceof Date) || isNaN(date.getTime())) return null;
  const y = date.getUTCFullYear();
  const m = pad(date.getUTCMonth() + 1);
  const d = pad(date.getUTCDate());
  const hr = pad(date.getUTCHours());
  const min = pad(date.getUTCMinutes());
  const sec = pad(date.getUTCSeconds());
  return `${y}-${m}-${d} ${hr}:${min}:${sec}`;
}

/**
 * Returns the current UTC timestamp formatted as "YYYY-MM-DD HH:mm:ss" for SQL comparisons and storage.
 */
function getCurrentUTCTimeString() {
  return dateToMySQLUTC(new Date());
}

/**
 * Computes the UTC offset in milliseconds for an instant when viewed in the given IANA timezone.
 * Positive means timezone is ahead of UTC (e.g. +05:00 => +18000000).
 */
function getTimeZoneOffsetMs(utcDate, timeZone) {
  const safeTz = resolveTimeZone(timeZone);
  if (safeTz === 'UTC') return 0;

  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = dtf.formatToParts(utcDate);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }

  const hour = Number(map.hour === '24' ? 0 : map.hour);
  const asUTC = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    Number(map.minute),
    Number(map.second)
  );
  // Truncate sub-second precision of utcDate for exact offset calculation
  const baseUtcSec = Math.floor(utcDate.getTime() / 1000) * 1000;
  return asUTC - baseUtcSec;
}

/**
 * Converts a naive wall-clock date/time in a specific IANA timezone into a UTC Date instant.
 * Handles DST transitions cleanly via two-pass offset refinement.
 */
function zonedWallTimeToUTC(year, month, day, hour, minute, second, timeZone) {
  const safeTz = resolveTimeZone(timeZone);
  const approxUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  if (safeTz === 'UTC') {
    return new Date(approxUtcMs);
  }

  const firstGuess = new Date(approxUtcMs);
  const offset1 = getTimeZoneOffsetMs(firstGuess, safeTz);
  const refinedMs = approxUtcMs - offset1;
  const offset2 = getTimeZoneOffsetMs(new Date(refinedMs), safeTz);
  return new Date(offset2 === offset1 ? refinedMs : approxUtcMs - offset2);
}

/**
 * Parses a datetime input (Date, Unix epoch, ISO string with Z/offset, or naive datetime interpreted in sourceTimeZone)
 * into a UTC Date instant. Date-only strings ("YYYY-MM-DD") and time-only strings ("HH:mm[:ss]") are NOT shifted unless
 * passed as full datetime; pure time strings return null.
 */
function toUTCDate(val, sourceTimeZone = DEFAULT_TIMEZONE) {
  if (!val) return null;

  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val;
  }

  if (typeof val === 'number') {
    const d = new Date(String(Math.trunc(val)).length === 10 ? val * 1000 : val);
    return isNaN(d.getTime()) ? null : d;
  }

  const trimmed = String(val).trim();
  if (!trimmed) return null;

  if (/^\d+$/.test(trimmed)) {
    const num = Number(trimmed);
    const d = new Date(trimmed.length === 10 ? num * 1000 : num);
    return isNaN(d.getTime()) ? null : d;
  }

  // Time-only strings ("HH:mm" or "HH:mm:ss") are not points in time
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    return null;
  }

  // Explicit UTC ('Z') or numeric offset (+HH:MM, -HH:MM, +HHMM, -HHMM)
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    const d = new Date(trimmed);
    return isNaN(d.getTime()) ? null : d;
  }

  // Naive datetime string without timezone designator: interpret in sourceTimeZone (default UTC for DB reads)
  const naiveMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/
  );
  if (naiveMatch) {
    const [, y, m, d, hr, min, sec] = naiveMatch;
    return zonedWallTimeToUTC(
      Number(y),
      Number(m),
      Number(d),
      Number(hr),
      Number(min),
      Number(sec || 0),
      sourceTimeZone
    );
  }

  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Converts a datetime value (from client in sourceTimeZone, or already ISO UTC/offset)
 * into a UTC MySQL DATETIME string ("YYYY-MM-DD HH:mm:ss").
 */
function formatUTCForMySQL(val, sourceTimeZone = DEFAULT_TIMEZONE) {
  const date = toUTCDate(val, sourceTimeZone);
  return dateToMySQLUTC(date);
}

/**
 * Formats a stored UTC datetime into standard ISO 8601 UTC ("YYYY-MM-DDTHH:mm:ss.sssZ")
 * so every frontend/client converts it accurately into the user's device timezone.
 */
function toUTCISOString(val, sourceTimeZone = DEFAULT_TIMEZONE) {
  if (!val) return null;
  const date = toUTCDate(val, sourceTimeZone);
  return date ? date.toISOString() : null;
}

/**
 * Returns true ONLY if the given instant is strictly in the future compared to current UTC epoch.
 */
function isFutureTime(timeVal, sourceTimeZone = DEFAULT_TIMEZONE) {
  const date = toUTCDate(timeVal, sourceTimeZone);
  if (!date) return false;
  return date.getTime() > Date.now();
}

/**
 * Formats an instant in the specified IANA timezone for human-readable server messages (e.g. notifications).
 */
function formatInTimeZone(val, timeZone = DEFAULT_TIMEZONE, locale = 'en-US') {
  const date = toUTCDate(val, DEFAULT_TIMEZONE);
  if (!date) return '';
  const safeTz = resolveTimeZone(timeZone);
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: safeTz,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: DEFAULT_TIMEZONE,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  }
}

module.exports = {
  DEFAULT_TIMEZONE,
  isValidTimeZone,
  resolveTimeZone,
  extractRequestTimeZone,
  getCurrentUTCTimeString,
  toUTCDate,
  formatUTCForMySQL,
  toUTCISOString,
  isFutureTime,
  formatInTimeZone,
  // Backwards-compatible aliases mapped to UTC behavior (never hardcoded to Asia/Karachi)
  getCurrentLocalTimeString: getCurrentUTCTimeString,
  formatForMySQL: formatUTCForMySQL,
  toLocalISOString: toUTCISOString,
  parseLocalDateTime: toUTCDate,
};
