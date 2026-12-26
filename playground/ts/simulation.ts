/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// Simulated hosts (MUI-067): an example of the gallery may opt in, by the
// `simulation` of its entry in gallery/index.json, to a host simulated in
// the page, so that its commands act as they would on a real host. The
// only one is `packml`: a deterministic PackML state machine
// (ISA-TR88.00.02) standing for the PLC behind the PackML example's
// supervisory screen.
//
// The page stays a demonstration. The simulation runs entirely in the
// page and sends nothing anywhere. It writes nothing but the template's
// parameters, through the same overlay over the Values as the edits of
// text entries (PG-03), so that every change is one new revision of the
// screen, filled and checked by the page engine as any. It is no safety
// function: the screen has no emergency stop, which is hard-wired on a
// real machine, and nothing here stands for one.
//
// The machine model is pure (`allowed`, `command`, `stateComplete`,
// `tick`, `parameters`), so that the same commands at the same steps give
// the same screens; the timers only decide when a step happens: an acting
// state ends with state complete (SC) after `actingMs`, and Execute, Held
// and Suspended advance one simulated second every `tickMs`.

import type { Event as Intent } from "../vendor/web/engine.js";
import type { Overlay } from "./filler.js";

/** The PackML states. */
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
  "Clearing",
] as const;
export type State = (typeof STATES)[number];

/** The PackML commands, as the IDs of the example's choices. */
export const COMMANDS = ["reset", "start", "stop", "hold", "unhold", "suspend", "unsuspend", "abort", "clear"] as const;
export type Command = (typeof COMMANDS)[number];

/** The unit modes, as the example's status writes them. */
export const MODES = ["Production", "Maintenance", "Manual"] as const;
export type Mode = (typeof MODES)[number];

/** How long the timers wait, in milliseconds. */
export interface Timings {
  /** From entering an acting state to its state complete (SC). */
  actingMs: number;
  /** Between two simulated seconds in Execute, Held and Suspended. */
  tickMs: number;
}

export const TIMINGS: Timings = { actingMs: 1000, tickMs: 1000 };

/** The example's screen, whose choices are the commands. */
const SCREEN = "packml";
/** Good packs in a batch: Execute ends with SC when they are made. */
export const BATCH_SIZE = 60;
/** Every this many packs, one is rejected. */
const REJECT_EVERY = 20;
/** How much the speed changes in a simulated second, packs per minute. */
const RAMP = 40;
const MIN_SETPOINT = 10;
const MAX_SPEED = 200;
/** Above this speed, the gauge's warning range. */
const NORMAL_MAX = 160;
/** The speed Maintenance holds the machine to. */
const MAINTENANCE_SPEED = 60;
/** Availability's target, in percent. */
const AVAILABILITY_TARGET = 90;

const NO_STOP: readonly State[] = ["Stopped", "Stopping", "Aborting", "Aborted", "Clearing"];
const NO_ABORT: readonly State[] = ["Aborting", "Aborted"];
/** Where the unit mode may change: no batch is under way. */
const MODE_CHANGE: readonly State[] = ["Idle", "Stopped", "Aborted", "Complete"];
/** The states in which time counts, one simulated second a tick. */
const TICKING: readonly State[] = ["Execute", "Held", "Suspended"];

/** Each command's acting state, and the states it is allowed in. */
const RULES: Record<Command, { to: State; from: (state: State) => boolean }> = {
  reset: { to: "Resetting", from: (state) => state === "Stopped" || state === "Complete" },
  start: { to: "Starting", from: (state) => state === "Idle" },
  stop: { to: "Stopping", from: (state) => !NO_STOP.includes(state) },
  hold: { to: "Holding", from: (state) => state === "Execute" },
  unhold: { to: "Unholding", from: (state) => state === "Held" },
  suspend: { to: "Suspending", from: (state) => state === "Execute" },
  unsuspend: { to: "Unsuspending", from: (state) => state === "Suspended" },
  abort: { to: "Aborting", from: (state) => !NO_ABORT.includes(state) },
  clear: { to: "Clearing", from: (state) => state === "Aborted" },
};

/** The state each acting state leads to with state complete (SC). Execute
 * ends with SC too, when its batch is made (`tick`). */
export const STATE_COMPLETE: Readonly<Partial<Record<State, State>>> = {
  Starting: "Execute",
  Completing: "Complete",
  Resetting: "Idle",
  Holding: "Held",
  Unholding: "Execute",
  Suspending: "Suspended",
  Unsuspending: "Execute",
  Stopping: "Stopped",
  Aborting: "Aborted",
  Clearing: "Stopped",
};

/** What the machine holds; everything the screen shows comes from it. */
export interface Machine {
  state: State;
  mode: Mode;
  /** The last valid setpoint, packs per minute. */
  setpoint: number;
  /** Why the setpoint typed was not taken, if it was not. */
  setpointError: string | null;
  /** Packs per minute. */
  speed: number;
  /** Sixtieths of a pack made but not finished, carried to the next second. */
  carry: number;
  good: number;
  reject: number;
  /** Seconds in Execute, and seconds counted since Start. */
  run: number;
  scheduled: number;
  /** Batches completed. */
  batches: number;
}

/** The commands allowed in `state` and `mode`. Manual allows no Start. */
export function allowed(state: State, mode: Mode): Command[] {
  return COMMANDS.filter((name) => RULES[name].from(state) && !(name === "start" && mode === "Manual"));
}

/** Whether the unit mode may change in `state`. */
export function modeChangeAllowed(state: State): boolean {
  return MODE_CHANGE.includes(state);
}

/** The machine after `name`, in its acting state; null if not allowed. */
export function command(machine: Machine, name: Command): Machine | null {
  if (!allowed(machine.state, machine.mode).includes(name)) {
    return null;
  }
  // Every command leaves Execute or does not reach it yet: the speed
  // falls to 0, and ramps up again in Execute. Start begins a new batch.
  const next = { ...machine, state: RULES[name].to, speed: 0, carry: 0 };
  return name === "start" ? { ...next, good: 0, reject: 0, run: 0, scheduled: 0 } : next;
}

/** The machine after state complete; null if `state` is no acting state. */
export function stateComplete(machine: Machine): Machine | null {
  const to = STATE_COMPLETE[machine.state];
  if (to === undefined) {
    return null;
  }
  return { ...machine, state: to, batches: to === "Complete" ? machine.batches + 1 : machine.batches };
}

/** The machine in another unit mode; null if not allowed. */
export function changeMode(machine: Machine, mode: Mode): Machine | null {
  return modeChangeAllowed(machine.state) && mode !== machine.mode ? { ...machine, mode } : null;
}

/** The machine with the setpoint typed in its entry, if valid. */
export function withSetpoint(machine: Machine, typed: string | null): Machine {
  if (typed === null) {
    return machine;
  }
  const value = /^[0-9]{1,3}$/.test(typed) ? Number(typed) : NaN;
  if (value >= MIN_SETPOINT && value <= MAX_SPEED) {
    return { ...machine, setpoint: value, setpointError: null };
  }
  return { ...machine, setpointError: `A whole number from ${MIN_SETPOINT} to ${MAX_SPEED}` };
}

/** The speed Execute ramps to. */
function target(machine: Machine): number {
  return machine.mode === "Maintenance" ? Math.min(machine.setpoint, MAINTENANCE_SPEED) : machine.setpoint;
}

/** One simulated second: in Execute, the speed ramps and packs are made,
 * every REJECT_EVERY-th rejected, until the batch is made and SC leads to
 * Completing; in Held and Suspended, time passes without production. */
export function tick(machine: Machine): Machine {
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

type Lamp = "off" | "on" | "blink";
/** The stack light's tiers, top to bottom, in PackML's usual colours. */
const TIERS = ["red", "amber", "green", "blue", "white"] as const;
const TIER_LABELS = ["Stopped or aborted", "Held or suspended", "Execute", "Reset needed", "Idle"];
const TIER_NAMES = ["Red", "Amber", "Green", "Blue", "White"];
const OFF: Lamp[] = ["off", "off", "off", "off", "off"];
/** One tier lit. */
const lit = (tier: number, how: Lamp): Lamp[] => OFF.map((off, index) => (index === tier ? how : off));
const RED = 0;
const AMBER = 1;
const GREEN = 2;
const BLUE = 3;
const WHITE = 4;

/** The stack light in each state: a wait state lights its tier, an acting
 * state flashes the tier of the state it leads to, and blue flashes while
 * a Reset is needed. */
const LAMPS: Record<State, Lamp[]> = {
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
  Clearing: lit(RED, "blink"),
};

const HINTS: Record<State, string> = {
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
  Clearing: "Clearing: clearing the fault.",
};

function tone(state: State): "neutral" | "positive" | "caution" | "critical" {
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

function lampText(lamps: Lamp[]): string {
  const on = lamps.flatMap((lamp, index) =>
    lamp === "off" ? [] : [`${TIER_NAMES[index]} ${lamp === "on" ? "on" : "flashing"} (${TIER_LABELS[index]})`],
  );
  return on.length === 0 ? "All off" : on.join(", ");
}

/** The template's parameters the machine gives: every one but the
 * setpoint entry's value and caret, which the page hosts as any entry. */
export function parameters(machine: Machine): Overlay {
  const { state, mode, speed, setpoint, good, reject, run, scheduled, batches } = machine;
  const enabled = allowed(state, mode);
  const lamps = LAMPS[state];
  const held = mode === "Maintenance" && setpoint > MAINTENANCE_SPEED ? `, held to ${MAINTENANCE_SPEED} in Maintenance` : "";
  const made = good + reject;
  const availability = scheduled === 0 ? null : Math.round((1000 * run) / scheduled) / 10;
  const changes = modeChangeAllowed(state);
  const values: Overlay = {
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
    reject_text: reject === 0 ? "0 rejected" : `${reject} rejected, ${((100 * reject) / made).toFixed(1)} % of the packs made`,
    reject_display: String(reject),
    availability:
      availability === null
        ? { value: 0, unit: "%", higher_is_better: true }
        : { value: availability, target: AVAILABILITY_TARGET, unit: "%", higher_is_better: true },
    availability_text: availability === null ? "No time since Start yet" : `In Execute ${run} s of ${scheduled} s since Start`,
    availability_display: availability === null ? "–" : `${availability.toFixed(1)} %`,
    batch: { value: batches, digits: 4, decimals: 0, min: 0, max: 9999, step: 1 },
    batch_text: `${batches} ${batches === 1 ? "batch" : "batches"} completed`,
    batch_display: String(batches),
  };
  for (const name of COMMANDS) {
    values[`${name}_enabled`] = enabled.includes(name);
  }
  return values;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The widgets of a `manyui-document/1` document, by ID. */
function widgetsOf(document: Record<string, unknown>): Map<string, Record<string, unknown>> {
  const widgets = new Map<string, Record<string, unknown>>();
  const visit = (widget: unknown) => {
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

/** A count from 0: an instrument's `value` trait. */
function count(widget: Record<string, unknown> | undefined): number | null {
  const traits = widget?.traits;
  const value = isObject(traits) ? traits.value : undefined;
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * The machine as the document shown gives it: the state and mode of its
 * statuses, the setpoint of its entry, the speed and counts of its
 * instruments, and the seconds of the availability's text. The text why
 * not, naming widgets and never quoting a value, if the document is not
 * the PackML example's.
 */
export function fromDocument(document: unknown): Machine | string {
  if (!isObject(document) || document.screen_id !== SCREEN) {
    return `the screen is not \`${SCREEN}\``;
  }
  const widgets = widgetsOf(document);
  const state = widgets.get("state")?.value;
  if (!STATES.includes(state as State)) {
    return "the status `state` holds no PackML state";
  }
  const mode = widgets.get("mode")?.value;
  if (!MODES.includes(mode as Mode)) {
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
  const machine: Machine = {
    state: state as State,
    mode: mode as Mode,
    setpoint: 120,
    setpointError: null,
    speed: Math.min(speed, MAX_SPEED),
    carry: 0,
    good,
    reject,
    run,
    scheduled,
    batches,
  };
  return withSetpoint(machine, typeof typed === "string" ? typed : null);
}

/** What a simulation needs of the page. */
export interface SimulationHost {
  /**
   * Put `values` into the overlay and fill one new revision of the screen;
   * once it is drawn, announce `said`, if any, through the page's live
   * region.
   */
  apply(values: Overlay, said: string | null): void;
  /** The overlay as it is now: the setpoint typed is read from it. */
  edited(): Overlay;
  /** Show what the simulation is doing, next to its Run control. */
  status(text: string, running: boolean): void;
  /** Announce through the page's live region, once. */
  say(text: string): void;
}

/** A simulated host, for the example open. */
export interface Simulation {
  readonly running: boolean;
  /** Start from the document shown, a parsed `manyui-document/1`; false,
   * with the reason in the status, if it is not the example's. */
  start(document: unknown): boolean;
  /** Stop the timers, and say why. */
  stop(reason: string): void;
  /** An intent of any view: a command is checked against the machine's
   * state and applied or refused, and `note` says which. */
  intent(event: Intent, note: (text: string) => void): void;
}

/** The simulation an example names in the gallery's index; null for a name
 * this page does not know. */
export function simulationFor(name: string, host: SimulationHost, timings: Timings = TIMINGS): Simulation | null {
  return name === "packml" ? new PackmlSimulation(host, timings) : null;
}

const LABELS: Record<Command, string> = {
  reset: "Reset",
  start: "Start",
  stop: "Stop",
  hold: "Hold",
  unhold: "Unhold",
  suspend: "Suspend",
  unsuspend: "Unsuspend",
  abort: "Abort",
  clear: "Clear",
};

const MODE_CHOICES = new Map<string, Mode>([
  ["mode-production", "Production"],
  ["mode-maintenance", "Maintenance"],
  ["mode-manual", "Manual"],
]);

class PackmlSimulation implements Simulation {
  readonly #host: SimulationHost;
  readonly #timings: Timings;
  #machine: Machine | null = null;
  /** The state complete timer of an acting state, and the seconds' timer. */
  #acting = 0;
  #ticking = 0;
  /** The parameters last given, as JSON: a step that changes none of them
   * gives no revision. */
  #last = "";

  constructor(host: SimulationHost, timings: Timings) {
    this.#host = host;
    this.#timings = timings;
  }

  get running(): boolean {
    return this.#machine !== null;
  }

  start(document: unknown): boolean {
    this.#halt();
    const read = fromDocument(document);
    if (typeof read === "string") {
      this.#host.status(`The simulated PLC cannot start: ${read}.`, false);
      this.#host.say("The simulated PLC cannot start.");
      return false;
    }
    this.#machine = read;
    // The screen shown is the machine's until its first change.
    this.#last = JSON.stringify(parameters(read));
    this.#report();
    this.#host.say(`The simulated PLC runs. PackML state: ${read.state}.`);
    this.#schedule();
    return true;
  }

  stop(reason: string): void {
    const was = this.running;
    this.#halt();
    this.#host.status(reason, false);
    if (was) {
      this.#host.say("The simulated PLC stopped.");
    }
  }

  intent(event: Intent, note: (text: string) => void): void {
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
      // Checked against the machine's state, not the screen's: the screen
      // may be out of date (a second click before the next revision).
      const why =
        name === "start" && before === "Idle" && machine.mode === "Manual" ? `${before} in Manual` : before;
      note(`Refused by the simulated PLC: ${what} is not allowed in ${why}. The screen is unchanged.`);
      this.#host.say(`Refused: ${what} in ${why}.`);
      return;
    }
    this.#machine = next;
    note(
      name !== undefined
        ? `Accepted by the simulated PLC: ${what} in ${before}, now ${next.state}; answered with a new revision.`
        : `Accepted by the simulated PLC: ${what}; answered with a new revision.`,
    );
    this.#publish(name !== undefined ? `PackML state: ${next.state}.` : `Unit mode: ${next.mode}.`);
    this.#schedule();
  }

  /** Stop the timers and the machine. */
  #halt(): void {
    window.clearTimeout(this.#acting);
    window.clearInterval(this.#ticking);
    this.#acting = 0;
    this.#ticking = 0;
    this.#machine = null;
  }

  /** The timers the state needs: SC after an acting state's delay, and
   * the seconds in Execute, Held and Suspended. */
  #schedule(): void {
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

  #complete(): void {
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

  #tick(): void {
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

  /** The machine with the setpoint typed in the entry, read from the
   * overlay, where the page hosts the entry's edits. */
  #setpoint(machine: Machine): Machine {
    const typed = this.#host.edited().setpoint;
    return withSetpoint(machine, typeof typed === "string" ? typed : null);
  }

  /** One change: the parameters into the overlay, one new revision, and
   * `said` announced once it is drawn. A step that changes nothing the
   * screen shows gives no revision. */
  #publish(said: string | null): void {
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

  #report(): void {
    const machine = this.#machine;
    if (machine !== null) {
      this.#host.status(
        `Running: the page acts as the PLC. PackML state ${machine.state}, unit mode ${machine.mode}.`,
        true,
      );
    }
  }
}
