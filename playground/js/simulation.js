/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */
export const STATES = [
  "Idle",
  "Starting",
  "Execute",
  "Completing",
  "Complete",
  "Resetting",
  "Holding",
  "Held",
  "Unholding",
  "Suspending",
  "Suspended",
  "Unsuspending",
  "Stopping",
  "Stopped",
  "Aborting",
  "Aborted",
  "Clearing"
];
export const COMMANDS = ["reset", "start", "stop", "hold", "unhold", "suspend", "unsuspend", "abort", "clear"];
export const MODES = ["Production", "Maintenance", "Manual"];
export const TIMINGS = { actingMs: 1000, tickMs: 1000 };
const SCREEN = "packml";
export const BATCH_SIZE = 60;
const REJECT_EVERY = 20;
const RAMP = 40;
const MIN_SETPOINT = 10;
const MAX_SPEED = 200;
const NORMAL_MAX = 160;
const MAINTENANCE_SPEED = 60;
const AVAILABILITY_TARGET = 90;
const NO_STOP = ["Stopped", "Stopping", "Aborting", "Aborted", "Clearing"];
const NO_ABORT = ["Aborting", "Aborted"];
const MODE_CHANGE = ["Idle", "Stopped", "Aborted", "Complete"];
const TICKING = ["Execute", "Held", "Suspended"];
const RULES = {
  reset: { to: "Resetting", from: (state) => state === "Stopped" || state === "Complete" },
  start: { to: "Starting", from: (state) => state === "Idle" },
  stop: { to: "Stopping", from: (state) => !NO_STOP.includes(state) },
  hold: { to: "Holding", from: (state) => state === "Execute" },
  unhold: { to: "Unholding", from: (state) => state === "Held" },
  suspend: { to: "Suspending", from: (state) => state === "Execute" },
  unsuspend: { to: "Unsuspending", from: (state) => state === "Suspended" },
  abort: { to: "Aborting", from: (state) => !NO_ABORT.includes(state) },
  clear: { to: "Clearing", from: (state) => state === "Aborted" }
};
export const STATE_COMPLETE = {
  Starting: "Execute",
  Completing: "Complete",
  Resetting: "Idle",
  Holding: "Held",
  Unholding: "Execute",
  Suspending: "Suspended",
  Unsuspending: "Execute",
  Stopping: "Stopped",
  Aborting: "Aborted",
  Clearing: "Stopped"
};
export function allowed(state, mode) {
  return COMMANDS.filter((name) => RULES[name].from(state) && !(name === "start" && mode === "Manual"));
}
export function modeChangeAllowed(state) {
  return MODE_CHANGE.includes(state);
}
export function command(machine, name) {
  if (!allowed(machine.state, machine.mode).includes(name)) {
    return null;
  }
  const next = { ...machine, state: RULES[name].to, speed: 0, carry: 0 };
  return name === "start" ? { ...next, good: 0, reject: 0, run: 0, scheduled: 0 } : next;
}
export function stateComplete(machine) {
  const to = STATE_COMPLETE[machine.state];
  if (to === undefined) {
    return null;
  }
  return { ...machine, state: to, batches: to === "Complete" ? machine.batches + 1 : machine.batches };
}
export function changeMode(machine, mode) {
  return modeChangeAllowed(machine.state) && mode !== machine.mode ? { ...machine, mode } : null;
}
export function withSetpoint(machine, typed) {
  if (typed === null) {
    return machine;
  }
  const value = /^[0-9]{1,3}$/.test(typed) ? Number(typed) : NaN;
  if (value >= MIN_SETPOINT && value <= MAX_SPEED) {
    return { ...machine, setpoint: value, setpointError: null };
  }
  return { ...machine, setpointError: `A whole number from ${MIN_SETPOINT} to ${MAX_SPEED}` };
}
function target(machine) {
  return machine.mode === "Maintenance" ? Math.min(machine.setpoint, MAINTENANCE_SPEED) : machine.setpoint;
}
export function tick(machine) {
  if (machine.state === "Held" || machine.state === "Suspended") {
    return { ...machine, scheduled: machine.scheduled + 1 };
  }
  if (machine.state !== "Execute") {
    return machine;
  }
  const goal = target(machine);
  const speed = machine.speed < goal ? Math.min(goal, machine.speed + RAMP) : Math.max(goal, machine.speed - RAMP);
  let carry = machine.carry + speed;
  let { good, reject } = machine;
  while (carry >= 60 && good < BATCH_SIZE) {
    carry -= 60;
    if ((good + reject + 1) % REJECT_EVERY === 0) {
      reject += 1;
    } else {
      good += 1;
    }
  }
  const next = { ...machine, speed, carry, good, reject, run: machine.run + 1, scheduled: machine.scheduled + 1 };
  return good >= BATCH_SIZE ? { ...next, state: "Completing", speed: 0, carry: 0 } : next;
}
const TIERS = ["red", "amber", "green", "blue", "white"];
const TIER_LABELS = ["Stopped or aborted", "Held or suspended", "Execute", "Reset needed", "Idle"];
const TIER_NAMES = ["Red", "Amber", "Green", "Blue", "White"];
const OFF = ["off", "off", "off", "off", "off"];
const lit = (tier, how) => OFF.map((off, index) => index === tier ? how : off);
const RED = 0;
const AMBER = 1;
const GREEN = 2;
const BLUE = 3;
const WHITE = 4;
const LAMPS = {
  Idle: lit(WHITE, "on"),
  Starting: lit(GREEN, "blink"),
  Execute: lit(GREEN, "on"),
  Completing: lit(GREEN, "blink"),
  Complete: lit(BLUE, "blink"),
  Resetting: lit(WHITE, "blink"),
  Holding: lit(AMBER, "blink"),
  Held: lit(AMBER, "on"),
  Unholding: lit(GREEN, "blink"),
  Suspending: lit(AMBER, "blink"),
  Suspended: lit(AMBER, "on"),
  Unsuspending: lit(GREEN, "blink"),
  Stopping: lit(RED, "blink"),
  Stopped: ["on", "off", "off", "blink", "off"],
  Aborting: lit(RED, "blink"),
  Aborted: lit(RED, "on"),
  Clearing: lit(RED, "blink")
};
const HINTS = {
  Idle: "Idle: ready. Start runs a batch.",
  Starting: "Starting: getting ready to run.",
  Execute: "Execute: producing.",
  Completing: "Completing: the batch is made, finishing.",
  Complete: "Complete: the batch is done. Reset prepares the next one.",
  Resetting: "Resetting: preparing to start.",
  Holding: "Holding: pausing for a condition inside the machine.",
  Held: "Held: Unhold resumes production.",
  Unholding: "Unholding: resuming.",
  Suspending: "Suspending: pausing for a condition outside the machine, such as a starved infeed.",
  Suspended: "Suspended: Unsuspend resumes production.",
  Unsuspending: "Unsuspending: resuming.",
  Stopping: "Stopping: coming to a controlled stop.",
  Stopped: "Stopped: Reset is needed before Start.",
  Aborting: "Aborting: coming to a quick stop.",
  Aborted: "Aborted: Clear is needed, then Reset.",
  Clearing: "Clearing: clearing the fault."
};
function tone(state) {
  switch (state) {
    case "Execute":
      return "positive";
    case "Holding":
    case "Held":
    case "Suspending":
    case "Suspended":
      return "caution";
    case "Stopping":
    case "Stopped":
    case "Aborting":
    case "Aborted":
    case "Clearing":
      return "critical";
    default:
      return "neutral";
  }
}
function lampText(lamps) {
  const on = lamps.flatMap((lamp, index) => lamp === "off" ? [] : [`${TIER_NAMES[index]} ${lamp === "on" ? "on" : "flashing"} (${TIER_LABELS[index]})`]);
  return on.length === 0 ? "All off" : on.join(", ");
}
export function parameters(machine) {
  const { state, mode, speed, setpoint, good, reject, run, scheduled, batches } = machine;
  const enabled = allowed(state, mode);
  const lamps = LAMPS[state];
  const held = mode === "Maintenance" && setpoint > MAINTENANCE_SPEED ? `, held to ${MAINTENANCE_SPEED} in Maintenance` : "";
  const made = good + reject;
  const availability = scheduled === 0 ? null : Math.round(1000 * run / scheduled) / 10;
  const changes = modeChangeAllowed(state);
  const values = {
    state,
    state_tone: tone(state),
    state_hint: state === "Idle" && mode === "Manual" ? "Idle: ready. Manual allows no Start." : HINTS[state],
    lamp: { tiers: [...TIERS], labels: [...TIER_LABELS], value: [...lamps] },
    lamp_text: lampText(lamps),
    mode,
    mode_production_enabled: changes && mode !== "Production",
    mode_maintenance_enabled: changes && mode !== "Maintenance",
    mode_manual_enabled: changes && mode !== "Manual",
    speed: { value: speed, min: 0, max: MAX_SPEED, step: 1, unit: "packs/min", setpoint },
    speed_text: `${speed} packs per minute (setpoint ${setpoint}${held}), ${speed > NORMAL_MAX ? "warning" : "normal"}`,
    speed_display: `${speed} packs/min`,
    setpoint_error: machine.setpointError ?? { absent: true },
    good: { value: good, target: BATCH_SIZE, unit: "packs", higher_is_better: true },
    good_text: `${good} of a batch of ${BATCH_SIZE}`,
    good_display: String(good),
    reject: { value: reject, target: 0, unit: "packs", higher_is_better: false },
    reject_text: reject === 0 ? "0 rejected" : `${reject} rejected, ${(100 * reject / made).toFixed(1)} % of the packs made`,
    reject_display: String(reject),
    availability: availability === null ? { value: 0, unit: "%", higher_is_better: true } : { value: availability, target: AVAILABILITY_TARGET, unit: "%", higher_is_better: true },
    availability_text: availability === null ? "No time since Start yet" : `In Execute ${run} s of ${scheduled} s since Start`,
    availability_display: availability === null ? "–" : `${availability.toFixed(1)} %`,
    batch: { value: batches, digits: 4, decimals: 0, min: 0, max: 9999, step: 1 },
    batch_text: `${batches} ${batches === 1 ? "batch" : "batches"} completed`,
    batch_display: String(batches)
  };
  for (const name of COMMANDS) {
    values[`${name}_enabled`] = enabled.includes(name);
  }
  return values;
}
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function widgetsOf(document) {
  const widgets = new Map;
  const visit = (widget) => {
    if (!isObject(widget)) {
      return;
    }
    if (typeof widget.id === "string") {
      widgets.set(widget.id, widget);
    }
    if (Array.isArray(widget.children)) {
      widget.children.forEach(visit);
    }
  };
  visit(document.root);
  return widgets;
}
function count(widget) {
  const traits = widget?.traits;
  const value = isObject(traits) ? traits.value : undefined;
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}
export function fromDocument(document) {
  if (!isObject(document) || document.screen_id !== SCREEN) {
    return `the screen is not \`${SCREEN}\``;
  }
  const widgets = widgetsOf(document);
  const state = widgets.get("state")?.value;
  if (!STATES.includes(state)) {
    return "the status `state` holds no PackML state";
  }
  const mode = widgets.get("mode")?.value;
  if (!MODES.includes(mode)) {
    return "the status `mode` holds no unit mode";
  }
  const [speed, good, reject, batches] = ["speed", "good", "reject", "batch"].map((id) => count(widgets.get(id)));
  if (speed == null || good == null || reject == null || batches == null) {
    return "the instruments `speed`, `good`, `reject` and `batch` need a count as their value";
  }
  const typed = widgets.get("setpoint")?.value;
  const seconds = /^In Execute ([0-9]+) s of ([0-9]+) s since Start$/.exec(String(widgets.get("availability")?.text ?? ""));
  const run = seconds ? Number(seconds[1]) : 0;
  const scheduled = seconds ? Math.max(run, Number(seconds[2])) : 0;
  const machine = {
    state,
    mode,
    setpoint: 120,
    setpointError: null,
    speed: Math.min(speed, MAX_SPEED),
    carry: 0,
    good,
    reject,
    run,
    scheduled,
    batches
  };
  return withSetpoint(machine, typeof typed === "string" ? typed : null);
}
export function simulationFor(name, host, timings = TIMINGS) {
  return name === "packml" ? new PackmlSimulation(host, timings) : null;
}
const LABELS = {
  reset: "Reset",
  start: "Start",
  stop: "Stop",
  hold: "Hold",
  unhold: "Unhold",
  suspend: "Suspend",
  unsuspend: "Unsuspend",
  abort: "Abort",
  clear: "Clear"
};
const MODE_CHOICES = new Map([
  ["mode-production", "Production"],
  ["mode-maintenance", "Maintenance"],
  ["mode-manual", "Manual"]
]);

class PackmlSimulation {
  #host;
  #timings;
  #machine = null;
  #acting = 0;
  #ticking = 0;
  #last = "";
  constructor(host, timings) {
    this.#host = host;
    this.#timings = timings;
  }
  get running() {
    return this.#machine !== null;
  }
  start(document) {
    this.#halt();
    const read = fromDocument(document);
    if (typeof read === "string") {
      this.#host.status(`The simulated PLC cannot start: ${read}.`, false);
      this.#host.say("The simulated PLC cannot start.");
      return false;
    }
    this.#machine = read;
    this.#last = JSON.stringify(parameters(read));
    this.#report();
    this.#host.say(`The simulated PLC runs. PackML state: ${read.state}.`);
    this.#schedule();
    return true;
  }
  stop(reason) {
    const was = this.running;
    this.#halt();
    this.#host.status(reason, false);
    if (was) {
      this.#host.say("The simulated PLC stopped.");
    }
  }
  intent(event, note) {
    if (event.type !== "choice") {
      return;
    }
    const choice = event.choice;
    const name = COMMANDS.find((known) => known === choice);
    const mode = MODE_CHOICES.get(choice);
    if (name === undefined && mode === undefined) {
      return;
    }
    const machine = this.#machine;
    if (machine === null) {
      note("Not executed: the simulated PLC is stopped. Run it to act on commands.");
      return;
    }
    if (event.screen_id !== SCREEN) {
      note("Refused by the simulated PLC: the intent is for another screen. The screen is unchanged.");
      return;
    }
    const before = machine.state;
    const next = name !== undefined ? command(machine, name) : mode !== undefined ? changeMode(machine, mode) : null;
    const what = name !== undefined ? LABELS[name] : `the unit mode ${mode ?? ""}`;
    if (next === null) {
      const why = name === "start" && before === "Idle" && machine.mode === "Manual" ? `${before} in Manual` : before;
      note(`Refused by the simulated PLC: ${what} is not allowed in ${why}. The screen is unchanged.`);
      this.#host.say(`Refused: ${what} in ${why}.`);
      return;
    }
    this.#machine = next;
    note(name !== undefined ? `Accepted by the simulated PLC: ${what} in ${before}, now ${next.state}; answered with a new revision.` : `Accepted by the simulated PLC: ${what}; answered with a new revision.`);
    this.#publish(name !== undefined ? `PackML state: ${next.state}.` : `Unit mode: ${next.mode}.`);
    this.#schedule();
  }
  #halt() {
    window.clearTimeout(this.#acting);
    window.clearInterval(this.#ticking);
    this.#acting = 0;
    this.#ticking = 0;
    this.#machine = null;
  }
  #schedule() {
    const machine = this.#machine;
    window.clearTimeout(this.#acting);
    this.#acting = 0;
    if (machine === null) {
      return;
    }
    if (STATE_COMPLETE[machine.state] !== undefined) {
      this.#acting = window.setTimeout(() => this.#complete(), this.#timings.actingMs);
    }
    const ticks = TICKING.includes(machine.state);
    if (ticks && this.#ticking === 0) {
      this.#ticking = window.setInterval(() => this.#tick(), this.#timings.tickMs);
    } else if (!ticks && this.#ticking !== 0) {
      window.clearInterval(this.#ticking);
      this.#ticking = 0;
    }
  }
  #complete() {
    this.#acting = 0;
    const machine = this.#machine;
    const next = machine && stateComplete(machine);
    if (!next) {
      return;
    }
    this.#machine = next;
    this.#publish(`PackML state: ${next.state}.`);
    this.#schedule();
  }
  #tick() {
    const machine = this.#machine;
    if (machine === null) {
      return;
    }
    const next = tick(this.#setpoint(machine));
    this.#machine = next;
    const changed = next.state !== machine.state;
    this.#publish(changed ? `PackML state: ${next.state}.` : null);
    if (changed) {
      this.#schedule();
    }
  }
  #setpoint(machine) {
    const typed = this.#host.edited().setpoint;
    return withSetpoint(machine, typeof typed === "string" ? typed : null);
  }
  #publish(said) {
    if (this.#machine === null) {
      return;
    }
    const machine = this.#setpoint(this.#machine);
    this.#machine = machine;
    const values = parameters(machine);
    const text = JSON.stringify(values);
    if (text === this.#last) {
      return;
    }
    this.#last = text;
    this.#host.apply(values, said);
    this.#report();
  }
  #report() {
    const machine = this.#machine;
    if (machine !== null) {
      this.#host.status(`Running: the page acts as the PLC. PackML state ${machine.state}, unit mode ${machine.mode}.`, true);
    }
  }
}
