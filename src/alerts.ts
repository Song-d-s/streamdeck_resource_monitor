import type { colorSettings } from "./settings.ts";

type Palette = ReturnType<typeof colorSettings>;
type Crossing = { at: number; warning: number; critical: number | undefined };

// One tracker per key, with independent clocks for each logical CPU on a heatmap.
export class Alerts {
  private readonly crossings = new Map<number, Crossing>();
  private at = 0;
  private maxGap = 3000;
  private app: string | undefined;

  sample(at: number, app?: string, intervalMs = 1000) {
    if (app !== this.app) this.crossings.clear();
    this.app = app;
    this.at = at;
    this.maxGap = Math.max(3000, intervalMs * 2);
  }

  reset(id?: number) {
    if (id === undefined) this.crossings.clear();
    else this.crossings.delete(id);
  }

  color(reading: number, palette: Palette, id = 0) {
    const { warningThreshold, criticalThreshold, alertSeconds } = palette;
    if (reading <= warningThreshold) {
      this.reset(id);
      return palette.normalColor;
    }
    const previous = this.crossings.get(id);
    // A sampling gap isn't evidence of continuous load.
    const prior = previous && this.at - previous.at <= this.maxGap ? previous : undefined;
    const warning = prior?.warning ?? this.at;
    const critical = reading > criticalThreshold ? prior?.critical ?? this.at : undefined;
    this.crossings.set(id, { at: this.at, warning, critical });
    const delay = alertSeconds * 1000;
    if (critical !== undefined && this.at - critical >= delay) return palette.criticalColor;
    if (this.at - warning >= delay) return palette.warningColor;
    return palette.normalColor;
  }
}
