# Mac Resource Monitor

One Elgato Stream Deck plugin with five macOS resource meters and a Time Machine
status key. **Press a meter** to switch it between a scrolling 60-second chart
and a single vertical column. Each meter remembers its own view.

![CPU, memory, disk, network and startup volume with sample values, as time charts above and columns below](preview.png)

## Install and use

Requires **macOS 13 or later** (Apple silicon or Intel) and **Stream Deck 7.1
or later**. The installer includes the plugin and its native module; no separate
monitoring service or Node.js installation is needed to use it.

1. Double-click `com.tedchamb.resource-monitor.streamDeckPlugin` and confirm
   installation in Stream Deck. If starting from source, build it below first.
2. Find **Mac Resource Monitor** in the actions list and drag an action to a key.
3. Select the key to choose its display, colors and, where applicable, direction or volume.
   Add the same action more than once to see different readings side by side.

| Action | Reading | Key options |
| --- | --- | --- |
| CPU Usage | Non-idle CPU time across all cores | Chart or column |
| Memory Usage | Estimated physical RAM in use, not memory pressure | Chart or column |
| Disk Activity | Aggregate block storage throughput | Read + write, read, or write |
| Network Activity | Wi-Fi and Ethernet throughput | Download + upload, download, or upload |
| Volume Usage | Percentage of capacity used | Startup disk or a mounted volume |
| Time Machine | Current backup phase and percentage complete | Colors by status, press to refresh |

Percentages use a fixed 0-100% scale. Rates use decimal bytes per second
(`1 MB/s = 1,000,000 B/s`). Both rate views scale to the highest reading in
the last minute, with a minimum scale of 1 kB/s. A full rate column means a
recent peak, not that the drive or network is saturated.

**Volume Usage** defaults to the startup disk. Click **Refresh** after mounting
another volume. Selections use mount paths; an unmounted selection shows
`OFFLINE` until it returns. `--` means the first interval is still being
measured. If you see `ERROR`, check the key's settings and the plugin logs.

## Time Machine

Drag **Time Machine** onto a key to monitor backups automatically. The key
shows **Idle** between backups, **Preparing** while macOS finds changes, and
**Copying** with a percentage and progress bar when Time Machine has an estimate.
It also shows **Finishing** or **Stopping** before returning to **Idle**.

Under **Color**, select **By status** to pick colors for **Idle**, **Preparing**,
**Copying**, **Finishing**, **Stopping** and **Error**. The Copying color applies
to the percentage and progress bar, and stays the same even when the estimate
is unavailable. Error indicates a problem reading the backup status.

![Time Machine status colors: idle, preparing, copying, finishing, stopping and error](time-machine-preview.png)

Time Machine keys previously set to **By severity** now use **By status**
instead. **Default** and **Fixed color** are unchanged.

Visible Time Machine keys share one read-only `tmutil status -X` check about
every five seconds. **Press the key to refresh immediately.** This never
starts, stops or reschedules a backup. When no percentage is available, the
key shows the phase alone instead of guessing from the byte counts.

## Key colors

Select a key in Stream Deck and choose **Color**. **Default** keeps the original
resource color and white value. **Fixed color** lets you pick one color for the
icon, label, value and graph. On resource meters, **By severity** changes all
four together using the latest reading, even when an older peak is still
visible in the time chart.

![CPU keys in both views: normal green, warning yellow, critical red and a fixed purple](color-preview.png)

| Level | CPU, memory and volume | Disk and network |
| --- | --- | --- |
| Normal (green) | Up to 80% | Up to 80 MB/s |
| Warning (yellow) | Above 80% through 90% | Above 80 through 90 MB/s |
| Critical (red) | Above 90% | Above 90 MB/s |

Click a swatch to change any color. Edit **Warning** and **Critical** to set
your own limits. Warning must be lower than critical. Thresholds use unrounded
readings, not the displayed digits. Disk and network use the selected direction's
actual MB/s, not a percentage of the chart scale. Fractional limits such as
`0.5` MB/s are supported. Each key keeps its settings when you switch views.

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

Visible keys share one sampling timer. Resource meters update once per second.
Keys monitoring the same resource share their data, including separate upload
and download keys. Sampling stops when the last key disappears. All readings
stay on the Mac.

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
