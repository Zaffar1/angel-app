import { getLocale } from "../i18n";

function is12HourLocale(locale) {
  return String(locale || "").toLowerCase().startsWith("en");
}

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
 * Safely parses any date string, timestamp, or Date object into a valid Date instant.
 * Handles MySQL DATETIME ("YYYY-MM-DD HH:mm:ss"), ISO strings with/without Z, and Unix timestamps.
 * Server timestamps stored in UTC without timezone offsets are normalized so conversion to the user's timezone is consistent.
 */
export function parseDate(dateStr) {
  if (!dateStr) return null;
  if (dateStr instanceof Date) return isNaN(dateStr.getTime()) ? null : dateStr;

  let str = String(dateStr).trim();
  if (!str) return null;

  // Numeric timestamp (e.g. 1728218153000 or 1728218153)
  if (/^\d+$/.test(str)) {
    const num = Number(str);
    const d = new Date(str.length === 10 ? num * 1000 : num);
    return isNaN(d.getTime()) ? null : d;
  }

  // Handle MySQL format "YYYY-MM-DD HH:mm:ss" -> treat as UTC
  if (/^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}/.test(str)) {
    str = str.replace(" ", "T") + "Z";
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  }

  // Explicit UTC with 'Z' or timezone offset
  if (str.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  }

  // Datetime with seconds/subseconds from API without Z -> treat as UTC
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(str)) {
    const d = new Date(str + "Z");
    if (!isNaN(d.getTime())) return d;
  }

  // Local datetime "YYYY-MM-DDTHH:mm" (no seconds, from local picker)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(str)) {
    const [dPart, tPart] = str.split("T");
    const [y, m, d] = dPart.split("-").map(Number);
    const [h, min] = tPart.split(":").map(Number);
    return new Date(y, m - 1, d, h, min);
  }

  const d = new Date(str);
  if (!isNaN(d.getTime())) return d;

  const fallback = new Date(dateStr);
  return isNaN(fallback.getTime()) ? null : fallback;
}

export function getTimeZoneLabel(dateInput = new Date()) {
  const timeZone = getUserTimeZone();
  const locale = getLocale();
  const d = dateInput instanceof Date ? dateInput : parseDate(dateInput) || new Date();
  const validDate = !isNaN(d.getTime()) ? d : new Date();
  try {
    const parts = new Intl.DateTimeFormat(locale, {
      timeZone,
      timeZoneName: "short",
    }).formatToParts(validDate);
    const shortName = parts.find((p) => p.type === "timeZoneName")?.value?.trim();
    return shortName || timeZone;
  } catch {
    return timeZone;
  }
}

/**
 * Formats a full datetime in the user's detected timezone, or formats a time-only "HH:mm[:ss]"
 * string without timezone shifting.
 */
export function formatTime(value) {
  if (!value) return "";

  const str = String(value).trim();
  const timeZone = getUserTimeZone();
  const locale = getLocale();
  const hour12 = is12HourLocale(locale);

  // Full date or datetime string -> convert from UTC instant to user's timezone
  if (str.includes("T") || str.includes("-") || str.includes("/") || str.includes(" ")) {
    const date = parseDate(str);
    if (date && !isNaN(date.getTime())) {
      return date.toLocaleTimeString(locale, {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hour12,
      });
    }
  }

  // Time-only "HH:mm" or "HH:mm:ss" -> do NOT apply timezone conversion
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(str)) {
    const [h, m] = str.split(":");
    const hour = parseInt(h, 10);
    const minute = parseInt(m, 10);
    if (!isNaN(hour) && !isNaN(minute)) {
      return new Date(Date.UTC(2000, 0, 1, hour, minute)).toLocaleTimeString(locale, {
        timeZone: "UTC",
        hour: hour12 ? "numeric" : "2-digit",
        minute: "2-digit",
        hour12,
      });
    }
    return str;
  }

  return str;
}

/**
 * Convert "h:mm AM/PM" → "HH:mm" (24h)
 */
export function parseTime(value) {
  if (!value) return "";
  const [time, suffix] = value.split(" ");
  const [h, m] = time.split(":");
  let hour = parseInt(h, 10);

  if (suffix?.toUpperCase() === "PM" && hour < 12) hour += 12;
  if (suffix?.toUpperCase() === "AM" && hour === 12) hour = 0;

  return `${hour.toString().padStart(2, "0")}:${m}`;
}

/**
 * Formats a date-only ("YYYY-MM-DD") value without timezone shift, or converts a full UTC timestamp
 * into the user's detected device timezone.
 */
export function formatDate(dateStr) {
  if (!dateStr) return "";
  const str = String(dateStr).trim();

  // Date-only "YYYY-MM-DD" -> keep calendar date unchanged (no timezone shift)
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toLocaleDateString(getLocale(), {
      timeZone: "UTC",
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  const date = parseDate(dateStr);
  if (!date || isNaN(date.getTime())) return "";
  return date.toLocaleDateString(getLocale(), {
    timeZone: getUserTimeZone(),
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/* Format date and time together in the user's detected browser timezone */
export function formatDateTime(dateStr) {
  if (!dateStr) return { date: "", time: "" };

  const date = parseDate(dateStr);
  if (!date || isNaN(date.getTime())) return { date: "", time: "" };

  const timeZone = getUserTimeZone();
  const locale = getLocale();

  const formattedDate = date.toLocaleDateString(locale, {
    timeZone,
    month: "short",
    day: "2-digit",
    year: "numeric",
  });

  const formattedTime = date.toLocaleTimeString(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: is12HourLocale(locale),
  });

  return { date: formattedDate, time: formattedTime };
}

/* Format date and local time from UTC/server timestamp in the user's detected browser timezone */
export function formatDateTimeWithLocalTime(dateStr) {
  if (!dateStr) return { date: "", time: "", timeZone: "" };

  const date = parseDate(dateStr);
  if (!date || isNaN(date.getTime())) return { date: "", time: "", timeZone: "" };

  const timeZone = getUserTimeZone();
  const locale = getLocale();

  const formattedDate = date.toLocaleDateString(locale, {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const formattedTime = date.toLocaleTimeString(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: is12HourLocale(locale),
  });

  return {
    date: formattedDate,
    time: formattedTime,
    timeZone: getTimeZoneLabel(date),
  };
}

// Compare two dates or times → true if start < end
export function isStartBeforeEnd(start, end) {
  if (!start || !end) return true;

  if (
    typeof start === "string" &&
    typeof end === "string" &&
    /^\d{2}:\d{2}(:\d{2})?$/.test(start) &&
    /^\d{2}:\d{2}(:\d{2})?$/.test(end)
  ) {
    const [sh, sm] = start.split(":").map(Number);
    const [eh, em] = end.split(":").map(Number);
    return eh * 60 + em > sh * 60 + sm;
  }

  const startD = start instanceof Date ? start : parseDate(start) || new Date(start);
  const endD = end instanceof Date ? end : parseDate(end) || new Date(end);

  if (startD && !isNaN(startD.getTime()) && endD && !isNaN(endD.getTime())) {
    return startD.getTime() < endD.getTime();
  }

  return true;
}

function formatInUserTimeZoneISO(date) {
  if (!(date instanceof Date) || isNaN(date.getTime())) return "";
  const timeZone = getUserTimeZone();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);

    const map = {};
    for (const part of parts) {
      if (part.type !== "literal") map[part.type] = part.value;
    }
    const hour = map.hour === "24" ? "00" : map.hour;
    const asUtcMs = Date.UTC(
      Number(map.year),
      Number(map.month) - 1,
      Number(map.day),
      Number(hour),
      Number(map.minute),
      Number(map.second)
    );
    const baseUtcSecMs = Math.floor(date.getTime() / 1000) * 1000;
    const offsetMinutes = Math.round((asUtcMs - baseUtcSecMs) / 60000);
    if (offsetMinutes === 0) {
      return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}:${map.second}Z`;
    }
    const sign = offsetMinutes >= 0 ? "+" : "-";
    const absMin = Math.abs(offsetMinutes);
    const offH = String(Math.floor(absMin / 60)).padStart(2, "0");
    const offM = String(absMin % 60).padStart(2, "0");
    return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}:${map.second}${sign}${offH}:${offM}`;
  } catch {
    return date.toISOString();
  }
}

// Convert user's local date/time input into an ISO 8601 string with their browser's local time & timezone offset
export function toLocalISOString(dateStr) {
  if (!dateStr) return "";
  if (dateStr instanceof Date) {
    return formatInUserTimeZoneISO(dateStr);
  }
  let safeStr = String(dateStr).trim();
  if (!safeStr) return "";

  // If already an ISO string with Z or offset, format cleanly in user's timezone
  if (safeStr.endsWith("Z") || /[+-]\d{2}:?\d{2}$/.test(safeStr)) {
    const d = new Date(safeStr);
    return isNaN(d.getTime()) ? "" : formatInUserTimeZoneISO(d);
  }

  // Date only: "YYYY-MM-DD" -> return normalized without local timezone shift
  if (/^\d{4}-\d{2}-\d{2}$/.test(safeStr)) {
    return safeStr;
  }

  // Local datetime from DateTimePicker: "YYYY-MM-DDTHH:mm" -> interpret in browser local timezone
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(safeStr)) {
    safeStr += ":00";
  }

  const localMatch = safeStr.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2}):(\d{2})$/);
  if (localMatch) {
    const [, y, m, d, hr, min, sec] = localMatch;
    const localDate = new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      Number(hr),
      Number(min),
      Number(sec)
    );
    return formatInUserTimeZoneISO(localDate);
  }

  const parsed = parseDate(safeStr);
  return parsed && !isNaN(parsed.getTime()) ? formatInUserTimeZoneISO(parsed) : "";
}

// Convert UTC server timestamp into user's detected timezone as "YYYY-MM-DDTHH:mm" for pickers
export const toDateTimeLocal = (dateString) => {
  if (!dateString) return "";

  // If already in local "YYYY-MM-DDTHH:mm" format (no timezone indicator), return directly
  if (typeof dateString === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(dateString.trim())) {
    return dateString.trim();
  }

  const date = parseDate(dateString);
  if (!date || isNaN(date.getTime())) return "";

  const timeZone = getUserTimeZone();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);

    const map = {};
    for (const part of parts) {
      if (part.type !== "literal") map[part.type] = part.value;
    }
    const hour = map.hour === "24" ? "00" : map.hour;
    return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
  } catch {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  }
};

export const formatForDateTimePicker = (dateString) => {
  return toDateTimeLocal(dateString);
};

// Get today's date in user's detected timezone ("YYYY-MM-DD") for minDate pickers
export const getTodayLocalDateString = () => {
  const now = new Date();
  const timeZone = getUserTimeZone();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);

    const map = {};
    for (const part of parts) {
      if (part.type !== "literal") map[part.type] = part.value;
    }
    return `${map.year}-${map.month}-${map.day}`;
  } catch {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
};

// Check if a date/time instant is past or current
export const isPastOrCurrent = (dateStr) => {
  if (!dateStr) return false;
  const d = parseDate(dateStr);
  if (!d || isNaN(d.getTime())) return false;
  return d.getTime() <= Date.now();
};
