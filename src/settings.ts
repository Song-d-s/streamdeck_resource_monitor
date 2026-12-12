export const metrics = ["cpu", "gpu", "ane", "memory", "disk", "network", "volume", "timemachine"] as const;
export type Metric = (typeof metrics)[number];
export type CoreGroup = "all" | "performance" | "efficiency";
export type Settings = {
  view?: "chart" | "column";
  cores?: CoreGroup;
  direction?: "total" | "input" | "output";
  volume?: string;
  colorMode?: "default" | "fixed" | "severity";
  fixedColor?: string;
  normalColor?: string;
  warningColor?: string;
  criticalColor?: string;
  warningThreshold?: number;
  criticalThreshold?: number;
};

export const defaultColors: Record<Metric, string> = {
  cpu: "#4fe1ee",
  gpu: "#afe96a",
  ane: "#f593ef",
  memory: "#bc9aff",
  disk: "#ffbb60",
  network: "#59e6a6",
  volume: "#ff8ea8",
  timemachine: "#75bcff",
};

export function isRate(metric: Metric): boolean {
  return metric === "disk" || metric === "network";
}

export function colorSettings(metric: Metric, settings: Settings) {
  const unit = isRate(metric) ? "MB/s" : metric === "ane" ? "W" : "%";
  const {
    colorMode = "default", fixedColor = defaultColors[metric],
    normalColor = "#59e68c", warningColor = "#ffdb45", criticalColor = "#ff5555",
    warningThreshold = unit === "W" ? 0.8 : 80, criticalThreshold = unit === "W" ? 0.9 : 90,
  } = settings;
  const colors = colorMode === "severity" ? [normalColor, warningColor, criticalColor]
    : colorMode === "fixed" ? [fixedColor] : [];

  let error = "";
  if (colors.some(color => typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))) {
    error = "Choose a valid color for each swatch.";
  } else if (colorMode === "severity") {
    if ([warningThreshold, criticalThreshold].some(n => !Number.isFinite(n) || n < 0 || (unit === "%" && n > 100))) {
      error = unit === "%" ? "Enter two percentages from 0 to 100." : `Enter two non-negative values in ${unit}.`;
    } else if (warningThreshold >= criticalThreshold) {
      error = "Warning must be lower than critical.";
    }
  }
  return { colorMode, fixedColor, normalColor, warningColor, criticalColor, warningThreshold, criticalThreshold, unit, error };
}
