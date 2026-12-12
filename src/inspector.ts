import type { Settings } from "./metrics.ts";

type ActionInfo = { action: string; payload: { settings: Settings } };
type Message =
  | { event: "didReceiveSettings"; payload: { settings: Settings } }
  | { event: "sendToPropertyInspector"; payload: { volumes: string[] } | { error: string } };

function connectElgatoStreamDeckSocket(port: string, uuid: string, event: string, _info: string, actionInfo: string) {
  const { action, payload }: ActionInfo = JSON.parse(actionInfo);
  const metric = action.split(".").at(-1);
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const controls = document.querySelector("fieldset")!;
  const direction = document.querySelector<HTMLSelectElement>("#direction")!;
  const volume = document.querySelector<HTMLSelectElement>("#volume")!;
  const error = document.querySelector<HTMLElement>("#error")!;
  let settings = payload.settings;
  let mounts = ["/"];

  if (metric === "disk" || metric === "network") {
    document.querySelector<HTMLElement>("#activity")!.hidden = false;
    const disk = metric === "disk";
    direction.add(new Option(disk ? "Read + write" : "Download + upload", "total"));
    direction.add(new Option(disk ? "Read" : "Download", "input"));
    direction.add(new Option(disk ? "Write" : "Upload", "output"));
    document.querySelector("#scale")!.textContent = "Scale follows the peak over 60 seconds (minimum 1 kB/s).";
  } else if (metric === "volume") {
    document.querySelector<HTMLElement>("#storage")!.hidden = false;
    document.querySelector("button")!.onclick = () => {
      socket.send(JSON.stringify({ action, context: uuid, event: "sendToPlugin", payload: { request: "volumes" } }));
    };
  }

  function update() {
    for (const radio of document.querySelectorAll<HTMLInputElement>('input[name="view"]')) {
      radio.checked = radio.value === (settings.view ?? "chart");
    }
    direction.value = settings.direction ?? "total";
    if (metric !== "volume") return;
    const selected = settings.volume ?? "/";
    volume.replaceChildren();
    for (const path of mounts) {
      volume.add(new Option(path === "/" ? "Startup disk" : path.slice("/Volumes/".length), path));
    }
    if (!mounts.includes(selected)) volume.add(new Option(`${selected} (offline)`, selected));
    volume.value = selected;
  }

  update();
  socket.onopen = () => {
    socket.send(JSON.stringify({ event, uuid }));
    controls.disabled = false;
  };
  socket.onclose = () => {
    controls.disabled = true;
    error.textContent = "Disconnected from Stream Deck. Reselect the key to reconnect.";
  };
  socket.onmessage = ({ data }) => {
    const message: Message = JSON.parse(data);
    if (message.event === "didReceiveSettings") {
      settings = message.payload.settings;
    } else if (message.event === "sendToPropertyInspector") {
      if ("error" in message.payload) {
        error.textContent = message.payload.error;
        return;
      }
      error.textContent = "";
      mounts = message.payload.volumes;
    }
    update();
  };
  controls.onchange = ({ target }) => {
    if (target instanceof HTMLSelectElement || target instanceof HTMLInputElement) {
      settings = { ...settings, [target.name]: target.value };
      socket.send(JSON.stringify({ action, context: uuid, event: "setSettings", payload: settings }));
    }
  };
}

Object.assign(window, { connectElgatoStreamDeckSocket });
