import type { Metric } from "./settings.ts";

export const refreshSeconds = [0.5, 1, 2, 5, 10, 30, 60] as const;

export function defaultRefresh(metric: Metric) {
  return metric === "uptime" ? 60 : metric === "timemachine" ? 5 : 1;
}

export function refreshOptions(metric: Metric) {
  const minimum = metric === "timemachine" || metric === "uptime" ? 5 : metric === "internet" ? 1 : 0.5;
  return refreshSeconds.filter(seconds => seconds >= minimum);
}

// A source is read only once, even when several keys become due together.
export function refreshPlan<T extends { lastPoll: number }>(
  displays: Iterable<{ source: T; intervalMs: number }>, now: number,
) {
  const intervals = new Map<T, number>();
  for (const { source, intervalMs } of displays) {
    intervals.set(source, Math.min(intervals.get(source) ?? Infinity, intervalMs));
  }
  const due: T[] = [];
  let next = Infinity;
  for (const [source, interval] of intervals) {
    const deadline = source.lastPoll + interval;
    if (deadline <= now) due.push(source);
    next = Math.min(next, deadline <= now ? now + interval : deadline);
  }
  return { due, next };
}
