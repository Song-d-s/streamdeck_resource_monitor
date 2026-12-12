import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import { cpus, totalmem } from "node:os";
import { promisify } from "node:util";
import { parse } from "plist";
import type { Metric } from "./settings.ts";

const execFileAsync = promisify(execFile);

type Bytes = { input: number; output: number };
type Counters = Record<string, Bytes>;
type Rates = Bytes & { total: number };
type Ticks = { busy: number; idle: number };
export type Sample = number | Rates;
type BackupPhase = "idle" | "preparing" | "copying" | "finishing" | "stopping";
export type Status = "waiting" | "offline" | "error" | BackupPhase;
export type Reader = () => Sample | Status | Promise<Sample | Status>;

export type MacCounters = {
  memoryUsed(): number;
  disk(): Counters;
  network(): Counters;
  mounts(): string[];
};

function cpuTicks(): Ticks {
  const cores = cpus();
  if (!cores.length) throw new Error("No CPU counters available");
  let busy = 0;
  let idle = 0;
  for (const { times } of cores) {
    busy += times.user + times.nice + times.sys + times.irq;
    idle += times.idle;
  }
  return { busy, idle };
}

export function cpuPercent(before: Ticks, after: Ticks): number | "waiting" {
  const busy = after.busy - before.busy;
  const idle = after.idle - before.idle;
  if (busy < 0 || idle < 0 || busy + idle === 0) return "waiting";
  return (100 * busy) / (busy + idle);
}

export function rates(before: Counters, after: Counters, seconds: number): Rates {
  let input = 0;
  let output = 0;
  // Difference per device first: plugging in a drive must not add its lifetime I/O.
  for (const [id, current] of Object.entries(after)) {
    const previous = before[id];
    if (!previous) continue;
    input += Math.max(0, current.input - previous.input);
    output += Math.max(0, current.output - previous.output);
  }
  return { input: input / seconds, output: output / seconds, total: (input + output) / seconds };
}

function delta<T>(read: () => T, compare: (a: T, b: T, seconds: number) => Sample | "waiting"): Reader {
  let last: { at: number; counters: T } | undefined;
  return () => {
    const previous = last;
    last = { at: performance.now(), counters: read() };
    if (!previous || last.at <= previous.at) return "waiting";
    return compare(previous.counters, last.counters, (last.at - previous.at) / 1000);
  };
}

export function timeMachineStatus(xml: string): number | BackupPhase {
  const session = parse(xml);
  if (!session || typeof session !== "object" || !("Running" in session)) {
    throw new Error("Missing Time Machine running state");
  }
  const { Running, Stopping, BackupPhase, Progress, Percent } = session;
  if (Running === false || Running === 0) return "idle";
  if (Running !== true && Running !== 1) throw new Error("Invalid Time Machine running state");
  if (Stopping === true || Stopping === 1 || BackupPhase === "Stopping") return "stopping";

  switch (BackupPhase) {
    case "Finishing":
    case "Finalizing":
    case "ThinningPostBackup":
    case "UnmountingBackupVol":
    case "UnmountingBackupVolume":
      return "finishing";
    case "Copying":
      break;
    default:
      return "preparing";
  }

  // Older versions put Percent at the top level. Byte counts need not track this estimate.
  const nested = Progress && typeof Progress === "object" && "Percent" in Progress ? Progress.Percent : undefined;
  for (const field of [nested, Percent]) {
    const fraction = typeof field === "string" && field.trim() ? Number(field) : field;
    if (typeof fraction === "number" && fraction >= 0 && fraction <= 1) return 100 * fraction;
  }
  return "copying";
}

export function makeReader(mac: MacCounters, metric: Metric, volume: string): Reader {
  switch (metric) {
    case "cpu":
      return delta(cpuTicks, cpuPercent);
    case "memory":
      return () => Math.min(100, (100 * mac.memoryUsed()) / totalmem());
    case "disk":
      return delta(mac.disk, rates);
    case "network":
      return delta(mac.network, rates);
    case "timemachine":
      return async () => {
        const { stdout } = await execFileAsync("/usr/bin/tmutil", ["status", "-X"], { timeout: 4000 });
        return timeMachineStatus(stdout);
      };
    case "volume":
      return async () => {
        if (!mac.mounts().includes(volume)) return "offline";
        const { blocks, bavail } = await statfs(volume);
        if (blocks <= 0) throw new Error("Volume has no reported capacity");
        // APFS shares its free space across the system and data volumes.
        return 100 * (1 - Math.max(0, Math.min(bavail, blocks)) / blocks);
      };
  }
}
