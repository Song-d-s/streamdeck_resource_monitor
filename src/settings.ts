export const metrics = ["cpu", "memory", "disk", "network", "volume", "timemachine"] as const;
export type Metric = (typeof metrics)[number];
export type Settings = {
  view?: "chart" | "column";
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
  const {
    colorMode = "default", fixedColor = defaultColors[metric],
    normalColor = "#59e68c", warningColor = "#ffdb45", criticalColor = "#ff5555",
    warningThreshold = 80, criticalThreshold = 90,
  } = settings;
  const colors = colorMode === "severity" ? [normalColor, warningColor, criticalColor]
    : colorMode === "fixed" ? [fixedColor] : [];

  let error = "";
  if (colors.some(color => typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))) {
    error = "Choose a valid color for each swatch.";
  } else if (colorMode === "severity") {
    const rate = isRate(metric);
    if ([warningThreshold, criticalThreshold].some(n => !Number.isFinite(n) || n < 0 || (!rate && n > 100))) {
      error = rate ? "Enter two non-negative rates in MB/s." : "Enter two percentages from 0 to 100.";
    } else if (warningThreshold >= criticalThreshold) {
      error = "Warning must be lower than critical.";
    }
  }
  return { colorMode, fixedColor, normalColor, warningColor, criticalColor, warningThreshold, criticalThreshold, error };
}
