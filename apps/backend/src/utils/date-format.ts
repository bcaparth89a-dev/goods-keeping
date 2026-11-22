/**
 * Formats a Date object or UTC ISO string into Indian Standard Time (IST, UTC+05:30).
 */
export function formatToIST(date: Date | string): {
  iso: string;
  formattedIST: string;
  dateIST: string;
  timeIST: string;
  yearIST: number;
} {
  const d = typeof date === "string" ? new Date(date) : date;

  // Options for IST timezone
  const dateOptions: Intl.DateTimeFormatOptions = {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "short",
    day: "2-digit",
  };

  const timeOptions: Intl.DateTimeFormatOptions = {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  };

  const fullOptions: Intl.DateTimeFormatOptions = {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  };

  const dateIST = new Intl.DateTimeFormat("en-IN", dateOptions).format(d);
  const timeIST = new Intl.DateTimeFormat("en-IN", timeOptions).format(d);
  const formattedIST = `${new Intl.DateTimeFormat("en-IN", fullOptions).format(d)} IST`;
  
  // Extract year in IST
  const yearStr = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", year: "numeric" }).format(d);
  const yearIST = parseInt(yearStr, 10) || d.getUTCFullYear();

  return {
    iso: d.toISOString(),
    formattedIST,
    dateIST,
    timeIST,
    yearIST,
  };
}

