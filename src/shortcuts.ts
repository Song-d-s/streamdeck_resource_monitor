import type { Metric } from "./settings.ts";

export const holdMs = 700;

export function shortcut(metric: Metric) {
  switch (metric) {
    case "network":
    case "internet":
      return { label: "Network settings", args: ["x-apple.systempreferences:com.apple.Network-Settings.extension"] };
    case "volume":
      return { label: "Storage settings", args: ["x-apple.systempreferences:com.apple.settings.Storage"] };
    case "timemachine":
    case "backupage":
      return { label: "Time Machine settings", args: ["x-apple.systempreferences:com.apple.Time-Machine-Settings.extension"] };
    default:
      return { label: "Activity Monitor", args: ["-b", "com.apple.ActivityMonitor"] };
  }
}

export function beginPress(metric: Metric, open: (target: ReturnType<typeof shortcut>) => void) {
  let held = false;
  const timer = setTimeout(() => {
    held = true;
    open(shortcut(metric));
  }, holdMs).unref();
  return () => {
    clearTimeout(timer);
    return held ? "held" : "tap";
  };
}
