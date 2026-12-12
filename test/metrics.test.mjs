import assert from "node:assert/strict";
import test from "node:test";
import { formatRate, renderKey } from "../src/key.ts";
import { cpuPercent, makeReader, rates } from "../src/metrics.ts";

test("CPU shows busy time during the interval, not since boot", () => {
  const baseline = { busy: 9000, idle: 1000 };
  assert.equal(cpuPercent(baseline, { busy: 9050, idle: 1150 }), 25);
  assert.equal(cpuPercent(baseline, baseline), "waiting");
  assert.equal(cpuPercent(baseline, { busy: 10, idle: 5 }), "waiting");
});

test("rates account for elapsed time, hot-plugged devices and reset counters", () => {
  const before = {
    a: { input: 100, output: 500 },
    b: { input: 200, output: 200 },
    removed: { input: 10000, output: 10000 },
  };
  const after = {
    a: { input: 600, output: 750 },
    b: { input: 450, output: 0 },
    added: { input: 10000, output: 10000 },
  };
  assert.deepEqual(rates(before, after, 2.5), { input: 300, output: 100, total: 400 });
});

test("a missing volume never falls back to the filesystem containing its mount point", async () => {
  const read = makeReader({ mounts: () => ["/"] }, "volume", "/Volumes/Unmounted");
  assert.equal(await read(), "offline");
  const svg = renderKey("volume", { volume: "/Volumes/A&B<1>" }, [], "offline");
  assert.match(svg, /A&amp;B&lt;1&gt;/);
  assert.match(svg, /OFFLINE/);
});

test("rate labels stay compact across decimal unit boundaries", () => {
  assert.deepEqual(formatRate(0), ["0", "B/s"]);
  assert.deepEqual(formatRate(999), ["999", "B/s"]);
  assert.deepEqual(formatRate(999_990), ["1.00", "MB/s"]);
  assert.deepEqual(formatRate(12_345_678), ["12.3", "MB/s"]);
});

function valueColor(svg) {
  return svg.match(/<g font-family="[^"]+"[^>]*fill="([^"]+)"/)?.[1];
}

test("severity follows the latest unrounded percentage, strictly above each limit", () => {
  const settings = { colorMode: "severity" };
  const color = value => valueColor(renderKey("cpu", settings, [100, value]));
  assert.equal(color(80), "#59e68c");
  assert.equal(color(80.01), "#ffdb45");
  assert.equal(color(90), "#ffdb45");
  assert.equal(color(90.01), "#ff5555");
  assert.equal(renderKey("cpu", settings, [], "waiting"), renderKey("cpu", {}, [], "waiting"));

  const custom = { ...settings, warningThreshold: 40, criticalThreshold: 60, criticalColor: "#ff3388" };
  const svg = renderKey("memory", custom, [61]);
  assert.equal(valueColor(svg), "#ff3388");
  assert.match(svg, /fill="#ff3388">RAM/);
  assert.match(svg, /<g transform="[^"]+"><path [^>]*stroke="#ff3388"/);
  assert.match(svg, /<path [^>]*fill="#ff3388"/);
});

test("disk and network colors use absolute decimal MB/s, not the graph peak", () => {
  const settings = {
    view: "column", colorMode: "severity", warningThreshold: 0.25, criticalThreshold: 1.5,
    normalColor: "#123456", warningColor: "#abcdef", criticalColor: "#ff3344",
  };
  for (const metric of ["disk", "network"]) {
    assert.equal(valueColor(renderKey(metric, settings, [250_000])), "#123456");
    assert.equal(valueColor(renderKey(metric, settings, [1_500_000])), "#abcdef");
    const spike = renderKey(metric, settings, [100_000_000, 1_500_001]);
    assert.equal(valueColor(spike), "#ff3344");
    assert.match(spike, /<rect [^>]*fill="#ff3344"/);
  }
});

test("invalid saved colors and thresholds show an error without inserting markup", () => {
  const svg = renderKey("volume", { colorMode: "fixed", fixedColor: 'red"/><script/>' }, [10]);
  assert.doesNotMatch(svg, /<script/);
  assert.match(svg, /ERROR/);
  for (const [warningThreshold, criticalThreshold] of [[90, 90], [60, 50], [-1, 20], [70, 101], [NaN, 90]]) {
    assert.match(renderKey("cpu", { colorMode: "severity", warningThreshold, criticalThreshold }, [85]), /ERROR/);
  }
});
