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
