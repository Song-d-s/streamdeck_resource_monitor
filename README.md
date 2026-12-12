# Mac Resource Monitor

One Elgato Stream Deck plugin with five independent macOS resource keys.
**Press a key** to switch it between a scrolling 60-second chart and a single
vertical column. Each key remembers its own view.

![CPU, memory, disk, network and startup volume with sample values, as time charts above and columns below](preview.png)

## Install and use

Requires **macOS 13 or later** (Apple silicon or Intel) and **Stream Deck 7.1
or later**. The installer includes the plugin and its native module; no separate
monitoring service or Node.js installation is needed to use it.

1. Double-click `com.tedchamb.resource-monitor.streamDeckPlugin` and confirm
   installation in Stream Deck. If starting from source, build it below first.
2. Find **Mac Resource Monitor** in the actions list and drag an action to a key.
3. Select the key to choose its display and, where applicable, direction or volume.
   Add the same action more than once to see different readings side by side.

| Action | Reading | Key options |
| --- | --- | --- |
| CPU Usage | Non-idle CPU time across all cores | Chart or column |
| Memory Usage | Estimated physical RAM in use, not memory pressure | Chart or column |
| Disk Activity | Aggregate block storage throughput | Read + write, read, or write |
| Network Activity | Wi-Fi and Ethernet throughput | Download + upload, download, or upload |
| Volume Usage | Percentage of capacity used | Startup disk or a mounted volume |

Percentages use a fixed 0-100% scale. Rates use decimal bytes per second
(`1 MB/s = 1,000,000 B/s`). Both rate views scale to the highest reading in
the last minute, with a minimum scale of 1 kB/s. A full rate column means a
recent peak, not that the drive or network is saturated.

**Volume Usage** defaults to the startup disk. Click **Refresh** after mounting
another volume. Selections use mount paths; an unmounted selection shows
`OFFLINE` until it returns. `--` means the first interval is still being
measured. `ERROR` means a reading failed; check the plugin logs in Stream Deck.

## Build from source

On macOS, install Node.js 24 or later, npm and Apple's Xcode Command Line Tools.
From the repository root:

```sh
npm ci
npm run package
```

The validated installer is written to
`dist/com.tedchamb.resource-monitor.streamDeckPlugin`. `npm run build` type-checks
and builds the plugin without packaging it. `npm test` builds and runs the
calculation tests and a local Stream Deck host simulation with real Mac counters.
It does not require a physical deck or modify your Stream Deck profiles.

## How readings work

Visible keys share one sampling timer, updated once per second. Keys monitoring
the same resource share their data, including separate upload and download keys.
Sampling stops when the last key disappears. All readings stay on the Mac.

- CPU and throughput are differences between successive counters. Disk and
  network rates are calculated per device before summing, so a newly connected
  device's lifetime traffic is not counted as a spike.
- RAM combines non-purgeable anonymous, wired and physically compressed pages.
- A universal Node-API module reads Mach, IOKit and network counters without
  launching command-line utilities on every tick. Network readings use `en*`
  interfaces to avoid double-counting traffic through VPN tunnels or bridges.
- The volume picker includes the startup disk and browsable mounts under
  `/Volumes`. Usage compares available blocks with total capacity, reflecting
  shared APFS free space. Finder may also count purgeable space as available.
