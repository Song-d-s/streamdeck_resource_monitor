import type { Sample, Status } from "./metrics.ts";
import { refreshSeconds } from "./refresh.ts";
import { historyMinutes, type Settings } from "./settings.ts";

export const chartIntervals = 60;
const maxSeconds = 60 * Math.max(...historyMinutes);
const maxSamples = maxSeconds / Math.min(...refreshSeconds);

function compact(sample: Sample) {
  if (typeof sample === "number") return sample;
  if ("app" in sample) return sample.percent;
  if ("cores" in sample) {
    // Individual tiles are live only. Retain just the three CPU totals for charts.
    return { all: sample.all, performance: sample.performance, efficiency: sample.efficiency };
  }
  return sample;
}

export type HistoryEntry = { at: number; point: ReturnType<typeof compact> };

export function record(history: HistoryEntry[], sample: Sample, at: number) {
  history.push({ at, point: compact(sample) });
  while (history.length > maxSamples || history[0]!.at <= at - maxSeconds * 1000) history.shift();
}

function reading({ point }: HistoryEntry, settings: Settings) {
  if (typeof point === "number") return point;
  if ("all" in point) return point[settings.cores ?? "all"];
  if ("fans" in point) return settings.fan ? point.fans[settings.fan - 1] ?? "unavailable" : point.fastest;
  if ("latency" in point) return point[settings.quality ?? "latency"];
  return point[settings.direction ?? "total"];
}

export function historyWindow(history: HistoryEntry[], settings: Settings): {
  values: (number | undefined)[];
  status?: Status;
} {
  const latest = history.at(-1);
  if (!latest) return { values: [] };
  const minutes = settings.historyMinutes ?? 1;
  if (!historyMinutes.includes(minutes)) return { values: [], status: "error" };
  const duration = minutes * 60_000;
  const values: (number | undefined)[] = [];
  // Keep the live point separate from the peaks of earlier time buckets.
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i]!;
    const age = latest.at - entry.at;
    if (age >= duration) break;
    const value = reading(entry, settings);
    if (typeof value !== "number") {
      if (entry === latest) return { values: [], status: value };
      break;
    }
    const slot = chartIntervals - Math.ceil(age * chartIntervals / duration);
    values[slot] = Math.max(value, values[slot] ?? value);
  }
  return { values };
}
