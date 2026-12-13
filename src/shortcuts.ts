import type { Metric } from "./settings.ts";

export const holdMs = 700;

export const shortcuts = {
  monitor: { label: "Activity Monitor", args: ["-b", "com.apple.ActivityMonitor"] },
  network: { label: "Network settings", args: ["x-apple.systempreferences:com.apple.Network-Settings.extension"] },
  storage: { label: "Storage settings", args: ["x-apple.systempreferences:com.apple.settings.Storage"] },
  timemachine: { label: "Time Machine settings", args: ["x-apple.systempreferences:com.apple.Time-Machine-Settings.extension"] },
};
export type LongPress = "default" | "none" | keyof typeof shortcuts;

export function defaultShortcut(metric: Metric) {
  switch (metric) {
    case "network":
    case "internet":
      return shortcuts.network;
    case "volume":
      return shortcuts.storage;
    case "timemachine":
      return shortcuts.timemachine;
    default:
      return shortcuts.monitor;
  }
}

export function shortcut(metric: Metric, choice: LongPress = "default") {
  if (choice === "default") return defaultShortcut(metric);
  if (choice === "none") return null;
  return Object.hasOwn(shortcuts, choice) ? shortcuts[choice] : undefined;
}

export function beginPress(metric: Metric, open: (target: ReturnType<typeof defaultShortcut> | undefined) => void, choice?: LongPress) {
  const target = shortcut(metric, choice);
  let held = false;
  const timer = setTimeout(() => {
    held = true;
    if (target !== null) open(target);
  }, holdMs).unref();
  return () => {
    clearTimeout(timer);
    return held ? "held" : "tap";
  };
}
