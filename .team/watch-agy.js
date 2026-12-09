// Tells the orchestrator when agy waits on a permission dialog.
// Runs in its own Herdr pane, so it does not block the context relay.
const { execFileSync } = require("child_process");

const herdr = (...args) => execFileSync("herdr", args, { encoding: "utf8", windowsHide: true });
let notified = false;

setInterval(() => {
  try {
    const agents = JSON.parse(herdr("agent", "list")).result.agents;
    const agy = agents.find((a) => a.agent === "agy");
    if (!agy || agy.agent_status !== "blocked") {
      notified = false;
      return;
    }
    if (notified) return;
    herdr("agent", "prompt", "claude", `Aviso automatico: agy espera un permiso en el pane ${agy.pane_id}. Leelo y respondelo segun brain/Equipo/Protocolo.md.`);
    notified = true;
    console.log(new Date().toISOString(), "claude notified");
  } catch (e) {
    console.log(new Date().toISOString(), e.message.split("\n")[0]);
  }
}, 10000);

console.log("Watching agy for permission dialogs");
