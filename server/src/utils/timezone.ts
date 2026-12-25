import { config } from '../config.js';

export const DEFAULT_TIMEZONE = config.timezone || 'Asia/Kolkata';

export function getNowIso(): string {
  return new Date().toISOString();
}

export function getDateKeyInTimezone(date: Date = new Date(), timeZone = DEFAULT_TIMEZONE): string {
  // Returns YYYY-MM-DD in the given IANA timezone
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export function getFormattedDateTime(date: Date = new Date(), timeZone = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date);
}

export function getHourInTimezone(date: Date = new Date(), timeZone = DEFAULT_TIMEZONE): number {
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    hour12: false,
  }).format(date);
  return Number(hourStr) % 24;
}

export function getGreeting(date: Date = new Date(), timeZone = DEFAULT_TIMEZONE): string {
  const hour = getHourInTimezone(date, timeZone);
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  if (hour >= 17 && hour < 22) return 'Good evening';
  return 'Working late';
}
