import type { ScheduleEntry } from '../types/mystudent.ts';

function parseYyyyMmDdLocal(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((dateStr || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(year, month, day, 12, 0, 0, 0);
  if (isNaN(dt.getTime())) return null;
  return dt;
}

export function getIsoWeekday(dateStr: string): number | null {
  const dt = parseYyyyMmDdLocal(dateStr);
  if (!dt) return null;
  const jsDay = dt.getDay(); // 0=Sun..6=Sat
  return jsDay === 0 ? 7 : jsDay;
}

function getMondayOfWeek(date: Date): Date {
  const iso = date.getDay() === 0 ? 7 : date.getDay();
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - (iso - 1), 12, 0, 0, 0);
  return monday;
}

export function getAlternatingWeekForDate(
  dateStr: string,
  weekAStartStr?: string | null
): 'A' | 'B' {
  const target = parseYyyyMmDdLocal(dateStr) || new Date();
  const anchor = parseYyyyMmDdLocal(weekAStartStr || '2026-01-05') || new Date(2026, 0, 5, 12, 0, 0, 0);
  const targetMonday = getMondayOfWeek(target);
  const anchorMonday = getMondayOfWeek(anchor);
  const diffWeeks = Math.round((targetMonday.getTime() - anchorMonday.getTime()) / (7 * 86400_000));
  return Math.abs(diffWeeks) % 2 === 0 ? 'A' : 'B';
}

export function getClassesForDate(params: {
  entries: ScheduleEntry[];
  dateStr: string;
  alternatingEnabled?: boolean;
  weekAStart?: string | null;
}): ScheduleEntry[] {
  const weekday = getIsoWeekday(params.dateStr);
  if (!weekday) return [];

  const activeWeek = params.alternatingEnabled
    ? getAlternatingWeekForDate(params.dateStr, params.weekAStart)
    : null;

  return params.entries
    .filter((entry) => {
      if (entry.dayOfWeek !== weekday) return false;
      if (entry.entryType === 'BREAK') return false;
      if (params.alternatingEnabled && activeWeek) {
        const wp = entry.weekPattern || 'ALL';
        if (wp !== 'ALL' && wp !== activeWeek) return false;
      }
      return true;
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}
