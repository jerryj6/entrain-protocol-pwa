import type { HistoryRecord, SessionRecord } from './protocol.js';

export interface TimelineEntry {
  readonly record: SessionRecord;
  readonly dayKey: string;
  readonly segmentStartedAt: string;
  readonly segmentEndedAt: string;
  readonly durationMs: number;
  readonly continuesFromPreviousDay: boolean;
  readonly continuesIntoNextDay: boolean;
  readonly breakAfterPreviousMs: number | null;
}

export interface DailyTimeline {
  readonly dayKey: string;
  readonly label: string;
  readonly entries: readonly TimelineEntry[];
  readonly durationMs: number;
}

function isSessionRecord(record: HistoryRecord): record is SessionRecord {
  return record.kind === 'original' || record.kind === 'focus';
}

function startOfLocalDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function dayKey(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function nextLocalDay(value: Date): Date {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate() + 1);
}

function labelForDay(value: Date): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(value);
}

function makeEntry(record: SessionRecord, day: Date, nextDay: Date, start: Date, end: Date): TimelineEntry {
  const recordStart = Date.parse(record.startedAt);
  const recordEnd = Date.parse(record.endedAt);
  return {
    record,
    dayKey: dayKey(day),
    segmentStartedAt: start.toISOString(),
    segmentEndedAt: end.toISOString(),
    durationMs: Math.max(0, end.getTime() - start.getTime()),
    continuesFromPreviousDay: recordStart < day.getTime(),
    continuesIntoNextDay: recordEnd > nextDay.getTime(),
    breakAfterPreviousMs: null
  };
}

export function buildDailyTimeline(records: readonly HistoryRecord[]): readonly DailyTimeline[] {
  const grouped = new Map<string, { day: Date; entries: TimelineEntry[] }>();
  const sessions = records.filter(isSessionRecord);

  for (const record of sessions) {
    const startMs = Date.parse(record.startedAt);
    const endMs = Date.parse(record.endedAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

    let day = startOfLocalDay(new Date(startMs));
    const finalDay = startOfLocalDay(new Date(endMs));
    while (day.getTime() <= finalDay.getTime()) {
      const nextDay = nextLocalDay(day);
      const segmentStart = new Date(Math.max(startMs, day.getTime()));
      const segmentEnd = new Date(Math.min(endMs, nextDay.getTime()));
      if (segmentEnd.getTime() > segmentStart.getTime()) {
        const key = dayKey(day);
        const bucket = grouped.get(key) ?? { day, entries: [] };
        bucket.entries.push(makeEntry(record, day, nextDay, segmentStart, segmentEnd));
        grouped.set(key, bucket);
      }
      day = nextDay;
    }
  }

  return [...grouped.values()]
    .sort((a, b) => b.day.getTime() - a.day.getTime())
    .map(({ day, entries }) => {
      const ordered = entries.sort((a, b) => Date.parse(a.segmentStartedAt) - Date.parse(b.segmentStartedAt));
      const withBreaks = ordered.map((entry, index) => {
        const previous = ordered[index - 1];
        if (!previous || previous.record.id === entry.record.id) return entry;
        const breakAfterPreviousMs = Math.max(0, Date.parse(entry.record.startedAt) - Date.parse(previous.record.endedAt));
        return { ...entry, breakAfterPreviousMs };
      });
      return {
        dayKey: dayKey(day),
        label: labelForDay(day),
        entries: withBreaks,
        durationMs: withBreaks.reduce((total, entry) => total + entry.durationMs, 0)
      } satisfies DailyTimeline;
    });
}

export function totalSessionDuration(records: readonly HistoryRecord[]): number {
  return records.filter(isSessionRecord).reduce((total, record) => total + Math.max(0, record.durationMs), 0);
}
