import type { HistoryRecord } from '../domain/protocol.js';

function escapeCsv(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function recordsToCsv(records: readonly HistoryRecord[]): string {
  const columns = [
    'id', 'kind', 'variant', 'startedAt', 'endedAt', 'rateHz', 'levelDb', 'durationMs', 'paradigm', 'trials',
    'hits', 'misses', 'falseAlarms', 'correctRejections', 'dPrime', 'criterion', 'medianLatencyMs'
  ];
  const rows = records.map(record => columns.map(column => escapeCsv((record as unknown as Record<string, unknown>)[column])).join(','));
  return [columns.join(','), ...rows].join('\n');
}

export function downloadText(filename: string, mime: string, contents: string): void {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // Safari/WebKit can consume the object URL asynchronously after click().
  // Revoke on a later task instead of invalidating it synchronously.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
