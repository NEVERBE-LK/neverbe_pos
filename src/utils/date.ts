type DateInput =
  | Date
  | string
  | number
  | { toDate?: () => Date; _seconds?: number; _nanoseconds?: number; seconds?: number; nanoseconds?: number }
  | null
  | undefined;

export const parseSLDate = (val: DateInput): Date => {
  if (!val) return new Date();

  if (typeof val === "object" && "toDate" in val && typeof val.toDate === "function") {
    return val.toDate();
  }

  if (typeof val === "object" && ("_seconds" in val || "seconds" in val)) {
    const s = val._seconds ?? val.seconds ?? 0;
    const ns = val._nanoseconds ?? val.nanoseconds ?? 0;
    return new Date(s * 1000 + ns / 1000000);
  }

  if (typeof val === "string") {
    // Matches DD/MM/YYYY, hh:mm:ss a or DD/MM/YYYY, h:mm:ss a
    const match = val.match(/^(\d{2})\/(\d{2})\/(\d{4}),\s*(\d{1,2}):(\d{2}):(\d{2})\s*(am|pm|AM|PM)$/i);
    if (match) {
      const [, day, month, year, hoursStr, minutes, seconds, ampm] = match;
      let hours = parseInt(hoursStr, 10);
      if (ampm.toLowerCase() === "pm" && hours < 12) hours += 12;
      if (ampm.toLowerCase() === "am" && hours === 12) hours = 0;
      return new Date(`${year}-${month}-${day}T${hours.toString().padStart(2, '0')}:${minutes}:${seconds}+05:30`);
    }
  }

  return new Date(val as string | number | Date);
};

export const formatSLDate = (val: DateInput): string => {
  if (!val) return "";
  const date = parseSLDate(val);
  if (isNaN(date.getTime())) return String(val);

  try {
    const options: Intl.DateTimeFormatOptions = {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true
    };
    // format as "DD/MM/YYYY, hh:mm:ss am/pm"
    const formatter = new Intl.DateTimeFormat("en-GB", options);
    return formatter.format(date);
  } catch {
    return date.toLocaleString();
  }
};

export const formatSLDateOnly = (val: DateInput): string => {
  if (!val) return "";
  const date = parseSLDate(val);
  if (isNaN(date.getTime())) return String(val);

  try {
    const options: Intl.DateTimeFormatOptions = {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    };
    const formatter = new Intl.DateTimeFormat("en-GB", options);
    return formatter.format(date);
  } catch {
    return date.toLocaleDateString();
  }
};

const slMonthFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Colombo",
  year: "numeric",
  month: "2-digit",
});

const slDayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Colombo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const getCurrentSLMonthKey = (now = new Date()): string => {
  const parts = slMonthFormatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value || "";
  const month = parts.find((p) => p.type === "month")?.value || "";
  return `${year}-${month}`;
};

export const getCurrentSLDateString = (now = new Date()): string => {
  const parts = slDayFormatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value || "";
  const month = parts.find((p) => p.type === "month")?.value || "";
  const day = parts.find((p) => p.type === "day")?.value || "";
  return `${year}-${month}-${day}`;
};

export const getCurrentSLMonthBounds = (
  now = new Date(),
): { startDate: string; endDate: string } => {
  const [yearStr, monthStr] = getCurrentSLMonthKey(now).split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    startDate: `${yearStr}-${monthStr}-01`,
    endDate: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, "0")}`,
  };
};

export const clampDateToCurrentSLMonth = (
  dateStr: string,
  now = new Date(),
): string => {
  const { startDate, endDate } = getCurrentSLMonthBounds(now);
  if (!dateStr) return getCurrentSLDateString(now);
  if (dateStr < startDate) return startDate;
  if (dateStr > endDate) return endDate;
  return dateStr;
};

export const isInCurrentSLMonth = (val: DateInput, now = new Date()): boolean => {
  if (!val) return false;
  const date = parseSLDate(val);
  if (isNaN(date.getTime())) return false;
  return getCurrentSLMonthKey(date) === getCurrentSLMonthKey(now);
};
