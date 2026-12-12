import { execFile } from "node:child_process";
import streamDeck, {
  SingletonAction,
  type DidReceiveSettingsEvent,
  type KeyAction,
  type KeyDownEvent,
  type KeyUpEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import { historyLength, renderKey } from "./key.ts";
import { makeReader, type MacCounters, type Reader, type Sample, type Status } from "./metrics.ts";
import { metrics, refreshOnPress, type Metric, type Settings, type SourceMetric } from "./settings.ts";
import { beginPress } from "./shortcuts.ts";

const mac: MacCounters = require("./macos.node");

type Source = {
  metric: SourceMetric;
  target: string;
  read?: Reader;
  history: Sample[];
  status: Status | undefined;
  pending: boolean;
  nextPoll?: number;
};

type Display = {
  metric: Metric;
  action: KeyAction<Settings>;
  settings: Settings;
  source: Source;
  image?: string;
  endPress?: ReturnType<typeof beginPress>;
};

const visible = new Map<string, Display>();
let timer: NodeJS.Timeout | undefined;

function draw(display: Display) {
  const { action, source, settings } = display;
  let status = source.status;
  const values: number[] = [];
  for (const point of source.history) {
    const value = typeof point === "number" ? point
      : "app" in point ? point.percent
      : "latency" in point ? point[settings.quality ?? "latency"]
      : "all" in point ? point[settings.cores ?? "all"] : point[settings.direction ?? "total"];
    if (typeof value === "number") {
      values.push(value);
      status = undefined;
    } else {
      // A gap in one reading must not clear the other readings on this source.
      values.length = 0;
      status = value;
    }
  }
  const svg = renderKey(display.metric, settings, values, status, source.history.at(-1));
  if (svg === display.image) return;
  display.image = svg;
  action.setImage(`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`).catch(error => {
    delete display.image;
    streamDeck.logger.error("Could not update key image", error);
  });
}

async function sample(source: Source) {
  if (source.pending) return;
  source.pending = true;
  if (source.metric === "timemachine") source.nextPoll = performance.now() + 5000;
  if (source.metric === "backupage") source.nextPoll = performance.now() + 60000;
  let value: Sample | Status;
  try {
    source.read ??= makeReader(mac, source.metric, source.target);
    value = await source.read();
  } catch (error) {
    if (source.status !== "error") streamDeck.logger.error(`Could not read ${source.metric}`, error);
    value = "error";
  } finally {
    source.pending = false;
  }

  if (typeof value === "string") {
    source.status = value;
    source.history.length = 0;
  } else {
    source.status = undefined;
    source.history.push(value);
    const limit = refreshOnPress(source.metric) ? 1 : historyLength;
    if (source.history.length > limit) source.history.shift();
  }
  for (const display of visible.values()) {
    if (display.source === source) draw(display);
  }
}

function watch(metric: Metric, action: KeyAction<Settings>, settings: Settings) {
  visible.get(action.id)?.endPress?.();
  const sourceMetric = metric === "heatmap" ? "cpu" : metric;
  const target = metric === "volume" ? settings.volume ?? "/" : metric === "internet" ? settings.probe ?? "off" : "";
  const shared = Array.from(visible.values()).find(key => key.source.metric === sourceMetric && key.source.target === target);
  const source: Source = shared?.source ?? {
    metric: sourceMetric, target, history: [], status: "waiting", pending: false,
  };
  const display = { metric, action, settings, source };
  visible.set(action.id, display);
  draw(display);
  if (!shared) void sample(source);
  timer ??= setInterval(() => {
    const now = performance.now();
    for (const active of new Set(Array.from(visible.values(), key => key.source))) {
      if (active.nextPoll === undefined || now >= active.nextPoll) void sample(active);
    }
  }, 1000).unref();
}

class ResourceAction extends SingletonAction<Settings> {
  override readonly manifestId: string;
  readonly metric: Metric;

  constructor(metric: Metric) {
    super();
    this.metric = metric;
    this.manifestId = `com.tedchamb.resource-monitor.${metric}`;
  }

  override onWillAppear({ action, payload }: WillAppearEvent<Settings>) {
    if (action.isKey()) watch(this.metric, action, payload.settings);
  }

  override onWillDisappear({ action }: WillDisappearEvent<Settings>) {
    visible.get(action.id)?.endPress?.();
    visible.delete(action.id);
    if (!visible.size) {
      clearInterval(timer);
      timer = undefined;
    }
  }

  override onDidReceiveSettings({ action, payload }: DidReceiveSettingsEvent<Settings>) {
    if (action.isKey() && visible.has(action.id)) watch(this.metric, action, payload.settings);
  }

  override onKeyDown({ action }: KeyDownEvent<Settings>) {
    const display = visible.get(action.id);
    if (!display || display.endPress) return;
    display.endPress = beginPress(this.metric, ({ label, args }) => {
      execFile("/usr/bin/open", args, { timeout: 5000 }, error => {
        if (!error) return;
        streamDeck.logger.error(`Could not open ${label}`, error);
        action.showAlert().catch(cause => streamDeck.logger.error("Could not display shortcut alert", cause));
      });
    });
  }

  override async onKeyUp({ action }: KeyUpEvent<Settings>) {
    const display = visible.get(action.id);
    if (!display?.endPress) return;
    const press = display.endPress();
    delete display.endPress;
    if (press === "held") return;
    if (refreshOnPress(this.metric)) {
      delete display.image;
      return sample(display.source);
    }
    const settings: Settings = { ...display.settings };
    if (this.metric === "heatmap") settings.tileLabel = settings.tileLabel === "id" ? "usage" : "id";
    else settings.view = settings.view === "column" ? "chart" : "column";
    await action.setSettings(settings);
    display.settings = settings;
    draw(display);
  }
}

function sendVolumes() {
  let volumes: string[];
  try {
    volumes = mac.mounts().sort();
  } catch (error) {
    streamDeck.logger.error("Could not list mounted volumes", error);
    return streamDeck.ui.sendToPropertyInspector({ error: "Could not list mounted volumes." });
  }
  return streamDeck.ui.sendToPropertyInspector({ volumes });
}

for (const metric of metrics) streamDeck.actions.registerAction(new ResourceAction(metric));
streamDeck.ui.onDidAppear(({ action }) => {
  if (action.manifestId.endsWith(".volume")) return sendVolumes();
});
streamDeck.ui.onSendToPlugin<{ request: string }>(({ payload }) => {
  if (payload.request === "volumes") return sendVolumes();
});
streamDeck.system.onSystemDidWakeUp(() => {
  const keys = [...visible.values()];
  for (const key of keys) key.endPress?.();
  visible.clear();
  for (const key of keys) watch(key.metric, key.action, key.settings);
});
void streamDeck.connect();
