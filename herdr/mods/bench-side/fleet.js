import { div, image } from "gpui-kit";
import { agents, exec, focused, home, notify, openOverlay, panes, run } from "herdr";

const ROLES = { scrum: "Scrum master", epic: "Epic lead", task: "Worker" };

export function roleMark(role) {
  if (!ROLES[role]) return null;
  return div().id(`role-${role}`).flex_none().tooltip(ROLES[role]).child(image(`mods/bench-side/roles/${role}.svg`).size(16));
}

async function benchFleet(args, timeout) {
  try {
    const result = await exec(`${home()}/.local/bin/bench-fleet`, args, { timeout });
    if (result.code === 0) return true;
    notify({ title: "Bench", body: (result.stderr || result.stdout).trim() || `bench-fleet ${args[0]} failed`, level: "error" });
  } catch (error) {
    notify({ title: "Bench", body: `bench-fleet could not run: ${error?.message ?? error}`, level: "error" });
  }
  return false;
}

function openReview() {
  const at = focused();
  const agent = agents().find((a) => a.address === at?.terminal) ?? agents().find((a) => a.tab === at?.tab);
  const folder = panes().find((p) => p.terminal === (agent?.address ?? at?.terminal))?.cwd ?? at?.cwd;
  if (!folder) { notify({ title: "Review", body: "Focus a session first.", level: "warning" }); return; }
  run("tab.new", { mod: "bench-review", name: "Review", props: { folder, terminal: agent?.address ?? null } });
}

function confirmPause() {
  openOverlay({
    mod: "confirm", kind: "dialog", width: 440, height: 210,
    props: {
      title: "Pause every session and close?",
      detail: "Running sessions stop where they are. Resume sessions brings them back with their conversation.",
      command: { name: "bench-side.pause-now" },
    },
  });
}

export function runFleetCommand(command, cx) {
  if (command === "review") openReview();
  if (command === "pause") confirmPause();
  if (command === "resume") cx.spawn(async () => {
    if (await benchFleet(["resume", "--all"], 120000)) notify({ title: "Bench", body: "Sessions resumed.", level: "success" });
  });
  if (command === "pause-now") cx.spawn(async () => {
    if (await benchFleet(["pause", "--yes"], 120000)) run("window.close");
  });
}
