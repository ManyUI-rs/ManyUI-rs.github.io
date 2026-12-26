/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// The playground (MUI-067): a template and its values on the left,
// checked and filled by the page engine, and the document drawn on the
// right, by the web component (Web), by the webterminal component, which
// is manyui-tui in the page (Web terminal), by manyui-raster (Raster), as
// lines by manyui-cli (Line mode) or as JSON. The page acts as a host that
// shows every intent and executes none, but for the edits of text entries,
// which it applies to an overlay over the values, as a product applies
// them to its own (PG-03), and for the commands of an example whose host
// is simulated in the page (simulation.ts), which writes through the same
// overlay.
//
// Everything is fetched from the site itself, by URLs relative to this
// module, so that the page works under any base path (GitHub Pages serves
// it at /playground/): the modules and the gallery (PG-10). The web
// terminal's package and the raster module are fetched only when their tab
// is first opened (PG-32).

import { init } from "../vendor/web/engine.js";
import type { Event as Intent, Refusal } from "../vendor/web/engine.js";
import { LABELS, mount } from "../vendor/web/component.js";
import { Editor } from "./editor.js";
import { Filler } from "./filler.js";
import type { EntryOutcome, FillError, Overlay, Parameter } from "./filler.js";
import { IntentsPane } from "./intents.js";
import { pretty } from "./pretty.js";
import { RasterView } from "./raster.js";
import { TerminalView } from "./webterminal.js";
import { decodeShare, encodeShare, PREFIX, ShareError } from "./share.js";
import { simulationFor } from "./simulation.js";
import type { Simulation, SimulationHost } from "./simulation.js";
import { Tabs } from "./tabs.js";

/** The vendored web package's module (playground/vendor/web/README.md). */
const WEB_PACKAGE = "manyui_web-06da67da6a47-core-ebb59d91b0ab.wasm";
const WEB_MODULE = new URL(`../vendor/web/${WEB_PACKAGE}`, import.meta.url);
/**
 * The anywidget-instruments-industrial bundle the web package ships in its
 * instruments/ (MUI-056), served from this origin: the Web view draws each
 * instrument with the library's own front end, and falls back to its text
 * equivalent on any failure.
 */
const INSTRUMENTS = {
  module: new URL("../vendor/web/instruments/index.js", import.meta.url),
  css: new URL("../vendor/web/instruments/index.css", import.meta.url),
  contract: new URL("../vendor/web/instruments/contract.json", import.meta.url),
  isolation: "page" as const,
};
/**
 * The vendored webterminal package's module
 * (playground/vendor/webterminal/README.md), loaded with the package's
 * engine.js and terminal.js when the Web terminal tab is first opened
 * (PG-32).
 */
const WEBTERMINAL_PACKAGE = "manyui_webterminal-56de7b6cc294-core-410082d792d3.wasm";
const WEBTERMINAL = new URL("../vendor/webterminal/", import.meta.url);
/** The page engine, built by scripts/build-playground.sh. */
const ENGINE_MODULE = new URL("../wasm/manyui_playground.wasm", import.meta.url);
/** The raster module, built by scripts/build-playground.sh, loaded on
 * demand (PG-32). */
const RASTER_MODULE = new URL("../wasm/manyui_playground_raster.wasm", import.meta.url);
const GALLERY = new URL("../gallery/", import.meta.url);
/** The example opened first. */
const FIRST_EXAMPLE = "settings";
/** The pause in typing after which the page checks and redraws (PG-01). */
const PAUSE_MS = 300;

interface Example {
  id: string;
  label: string;
  description: string;
  template: string;
  values: string;
  /** The host simulated in the page for this example, if any. */
  simulation?: string;
}

/**
 * The document's base direction (MUI-057): "rtl" when it sets `dir = "rtl"`,
 * else "ltr", the page's and a document's default.
 */
function documentDir(document: string): "rtl" | "ltr" {
  try {
    const parsed: unknown = JSON.parse(document);
    return typeof parsed === "object" && parsed !== null && (parsed as { dir?: unknown }).dir === "rtl" ? "rtl" : "ltr";
  } catch {
    return "ltr";
  }
}

/** A view of the right column: it draws the last good document when open. */
interface View {
  draw(document: string): void;
}

/** An element the page cannot work without. */
function element<T extends HTMLElement>(id: string, type: { new (): T }): T {
  const found = document.getElementById(id);
  if (!(found instanceof type)) {
    throw new Error(`playground: no #${id}`);
  }
  return found;
}

/** The label of an error's source, as the page names its texts. */
function sourceLabel(error: FillError): string {
  switch (error.source) {
    case "template":
      return "Template";
    case "values":
      return "Values";
    case "overlay":
      return "Edited values";
    case "fill":
      return "Filling";
    case "intent":
      return "Intent";
    case "lines":
      return "Line mode";
    case "document":
      return "Document";
    default:
      return "Page engine";
  }
}

/** Starter values for the parameters: a sample of each type, to edit. */
function starter(parameters: Parameter[]): string {
  const lines = ["# Starter values: one key per parameter (TP-15). Replace each sample."];
  for (const parameter of parameters) {
    lines.push("", `# ${parameter.takes}`, `${parameter.name} = ${sample(parameter)}`);
  }
  return lines.join("\n") + "\n";
}

function sample({ name, type, member }: Parameter): string {
  const text = JSON.stringify(name);
  switch (type) {
    case "text":
      return text;
    case "optional_text":
    case "optional_integer":
      return "{ absent = true }";
    case "integer":
      return "0";
    case "boolean":
      return "false";
    case "widget":
      return `{ type = "text", id = ${text}, text = ${text} }`;
    case "widgets":
      return "[]";
    case "structured":
      switch (member) {
        case "table.rows":
        case "tree.rows":
        case "tiles":
        case "ancestors":
        case "columns":
          return "[]";
        default:
          return "{ absent = true }";
      }
    default:
      return '""';
  }
}

async function start(): Promise<void> {
  const boot = element("boot", HTMLElement);
  const announce = element("announce", HTMLElement);
  const status = element("check-status", HTMLElement);
  const errorList = element("errors", HTMLUListElement);
  const viewSection = element("view", HTMLElement);
  const stale = element("stale", HTMLElement);
  const nothing = element("nothing", HTMLElement);
  const frame = element("frame", HTMLElement);
  const webScroll = element("web-scroll", HTMLElement);
  const webHost = element("web-host", HTMLElement);
  const jsonCode = element("json", HTMLElement);
  const linesText = element("lines", HTMLElement);
  const linesError = element("lines-error", HTMLElement);
  const parameterList = element("parameters", HTMLUListElement);
  const parameterCount = element("parameter-count", HTMLElement);
  const examples = element("examples", HTMLUListElement);
  const exampleCount = element("example-count", HTMLElement);
  const examplesStatus = element("examples-status", HTMLElement);
  const overlayBox = element("overlay", HTMLElement);
  const overlayList = element("overlay-list", HTMLElement);
  const overlayBadge = element("overlay-badge", HTMLElement);
  const shared = element("shared", HTMLElement);
  const sharedState = element("shared-state", HTMLElement);
  const shareBox = element("share-box", HTMLElement);
  const shareLink = element("share-link", HTMLInputElement);

  const template = new Editor(element("template", HTMLTextAreaElement), element("template-lines", HTMLElement));
  const values = new Editor(element("values", HTMLTextAreaElement), element("values-lines", HTMLElement));
  const intents = new IntentsPane(element("intents", HTMLUListElement), element("intents-empty", HTMLElement));

  const [manyui, filler] = await Promise.all([init(WEB_MODULE), Filler.load(ENGINE_MODULE)]);

  // What the page shows, and the last good document (PG-01).
  let good: string | null = null;
  let parameters: Parameter[] = [];
  let parametersFor: string | null = null;
  let generation = 0;
  let timer = 0;
  let announced = "";
  /** The values edited in the view, over the Values text (PG-03). Never a
   * secret entry's: the engine edits text entries only (PG-13). */
  let overlay: Overlay = {};
  /** The last revision given; every fill gives a new one, so that each
   * edit is answered by exactly one new revision of the screen. */
  let revision = 0;
  /** Whether the source came from a shared link (PG-15), and checked. */
  let fromLink = false;
  /** The web view's last refusal, set by its onError during a render. */
  const refused: { last: Refusal | null } = { last: null };

  // The engine's calls run one at a time, in order: an edit composes on
  // the document the edit before it gave.
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(job: () => Promise<T>): Promise<T> => {
    const run = chain.then(job);
    chain = run.catch(() => undefined);
    return run;
  };

  const say = (text: string) => {
    // Announced once per change, not at every pause in typing.
    if (text !== announced) {
      announced = text;
      announce.textContent = text;
    }
  };

  const sourceTabs = new Tabs(element("source-tabs", HTMLElement));

  /** An event of the Web, Web terminal or Raster view: shown, and an
   * edit of a text entry hosted by the page (PG-03). */
  const received = (event: Intent) => {
    const note = intents.add(event);
    if (event.type === "entry") {
      void serial(() => hostEntry(event, note));
    } else {
      simulation?.intent(event, note);
    }
  };

  // The page's scheme at load, as the Web terminal and Raster views read
  // it too (PG-05).
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;

  // A host simulated in the page, for an example that opts in
  // (simulation.ts): it writes through the overlay, one revision a change.
  const simulationBox = element("simulation", HTMLElement);
  const simulationStatus = element("simulation-status", HTMLElement);
  const simulationRun = element("simulation-run", HTMLButtonElement);
  let simulation: Simulation | null = null;
  const simulationHost: SimulationHost = {
    apply: (values, said) => {
      setOverlay({ ...overlay, ...values });
      // Quiet: the state change is said instead of "No errors".
      void update(true).then(() => {
        if (said !== null) say(said);
      });
    },
    edited: () => overlay,
    status: (text, running) => {
      simulationStatus.textContent = text;
      simulationRun.textContent = running ? "Restart the simulated PLC" : "Run the simulated PLC";
    },
    say: (text) => say(text),
  };
  /** Stop the simulation of the example left, and make the one `example`
   * names, stopped until the example is drawn. */
  const leaveSimulation = (example: Example | null) => {
    simulation?.stop("Stopped.");
    simulation = example?.simulation ? simulationFor(example.simulation, simulationHost) : null;
    simulationBox.hidden = simulation === null;
  };
  simulationRun.addEventListener("click", () => {
    if (!simulation) return;
    simulation.stop("Starting from the Values…");
    // From the Values text: the edited values, the simulation's among
    // them, are reset first.
    setOverlay({});
    const shown = good;
    void update().then(() => {
      if (simulation && good !== null && good !== shown) simulation.start(JSON.parse(good));
    });
  });

  const web = mount(webHost, {
    manyui,
    labels: { ...LABELS },
    // The Theme control's, the page's at load (PG-05): the component's own
    // palettes, light and dark.
    scheme: dark ? "dark" : "light",
    // Links are shown, never followed (PG-11): no external origin.
    externalOrigins: [],
    instruments: INSTRUMENTS,
    onIntent: received,
    // OK on a screen without choices, and Back (MUI-052): no event, but an
    // outcome a host handles itself, shown in words as the Raster view's.
    onOutcome: (outcome) =>
      intents.note(
        outcome === "confirm"
          ? "Web: OK on a screen without choices (the confirm outcome), which the host handles as its Enter. It is no manyui-intent/1 event."
          : "Web: Back (the cancel outcome), which the host handles as its Escape: the person leaves this screen without choosing. It is no manyui-intent/1 event.",
      ),
    // A defensive path: the page engine checks every document with the
    // same manyui-core first, so a refusal here means the two disagree
    // (the build machine's check never saw one fire).
    onError: (refusal: Refusal) => {
      if (refusal.code.startsWith("instruments.")) {
        // Not a refusal of the document: an instrument is drawn as its
        // text equivalent instead of by the library (MUI-056).
        const widget = refusal.widget ? ` (widget \`${refusal.widget}\`)` : "";
        say(`Instruments are drawn as text: ${refusal.code}${widget}`);
        console.warn(`manyui-web: ${refusal.code}${widget}`);
        return;
      }
      refused.last = refusal;
    },
  });

  // Line mode's order (PG-23): logical with isolates, or visual.
  let logical = true;

  // The Raster view (step 4b): its module is loaded when its tab is first
  // opened, or its fonts' notices asked for (PG-32, PG-33).
  const raster = new RasterView(
    RASTER_MODULE,
    { onIntent: received, onNote: (text) => intents.note(text), say },
    {
      panel: element("panel-raster", HTMLElement),
      stage: element("raster-stage", HTMLElement),
      canvas: element("raster-canvas", HTMLCanvasElement),
      status: element("raster-status", HTMLElement),
      error: element("raster-error", HTMLElement),
      scale: element("raster-scale", HTMLElement),
      size: element("raster-size", HTMLSelectElement),
      custom: element("raster-custom", HTMLElement),
      width: element("raster-width", HTMLInputElement),
      height: element("raster-height", HTMLInputElement),
      tree: element("raster-tree", HTMLElement),
      notices: element("font-notices", HTMLDetailsElement),
      noticesList: element("font-notices-list", HTMLElement),
    },
  );

  // The Web terminal view (step 4c): its package is loaded when its tab is
  // first opened (PG-32).
  const terminal = new TerminalView(
    { directory: WEBTERMINAL, module: WEBTERMINAL_PACKAGE },
    { onIntent: received, onNote: (text) => intents.note(text), say },
    {
      panel: element("panel-webterminal", HTMLElement),
      host: element("terminal-host", HTMLElement),
      status: element("terminal-status", HTMLElement),
      error: element("terminal-error", HTMLElement),
      size: element("terminal-size", HTMLSelectElement),
    },
  );

  const views: Record<string, View> = {
    "tab-web": {
      draw(document) {
        // The scroller takes the document's direction, so that a frame
        // wider than the column opens at its inline start, the right edge
        // of a right-to-left screen, and not cut there. A new direction
        // opens at that start again (scrollLeft 0 is the start in both).
        const direction = documentDir(document);
        if (webScroll.dir !== direction) {
          webScroll.dir = direction;
          webScroll.scrollLeft = 0;
        }
        refused.last = null;
        if (!web.render(document)) {
          // A document the filler's manyui-core accepted and the web
          // view's refused: shown as an error, the other views drawn.
          const refusal = refused.last as Refusal | null;
          show([webError(refusal ?? { code: "refused" })]);
        }
      },
    },
    "tab-webterminal": {
      draw(document) {
        terminal.draw(document);
      },
    },
    "tab-lines": {
      draw(document) {
        void serial(async () => {
          const answer = await filler.lines(document, logical);
          // Logical order: each line a paragraph in the document's
          // direction. Visual order: already ordered, so left to right,
          // aligned to the right for a right-to-left document
          // (playground.css).
          const direction = documentDir(document);
          linesText.dir = logical ? direction : "ltr";
          linesText.dataset.documentDir = direction;
          if ("lines" in answer) {
            linesText.textContent = answer.lines;
            linesError.hidden = true;
          } else {
            linesText.textContent = "";
            linesError.textContent = `${sourceLabel(answer.error)}: ${answer.error.message}`;
            linesError.hidden = false;
          }
        });
      },
    },
    "tab-raster": {
      draw(document) {
        raster.draw(document);
      },
    },
    "tab-json": {
      draw(document) {
        jsonCode.textContent = pretty(document);
      },
    },
  };
  /** The document each view last drew. */
  const drawn = new Map<string, string>();

  const drawOpen = () => {
    const id = viewTabs.selected;
    const view = views[id];
    if (view && good !== null && drawn.get(id) !== good) {
      drawn.set(id, good);
      view.draw(good);
    }
  };
  const viewTabs = new Tabs(element("view-tabs", HTMLElement), () => drawOpen());

  for (const input of document.querySelectorAll<HTMLInputElement>('input[name="order"]')) {
    input.addEventListener("change", () => {
      if (!input.checked) return;
      logical = input.value === "logical";
      linesText.classList.toggle("visual", !logical);
      drawn.delete("tab-lines");
      drawOpen();
    });
  }

  const webError = (refusal: Refusal): FillError => ({
    source: "document",
    message: `the web view refused the document: ${refusal.code}${refusal.widget ? ` (widget \`${refusal.widget}\`)` : ""}`,
  });

  /** Show the errors, or none; mark the drawing out of date if any. */
  const show = (errors: FillError[], quiet = false) => {
    errorList.replaceChildren(...errors.map(errorItem));
    const outOfDate = errors.length > 0;
    viewSection.dataset.stale = String(outOfDate && good !== null);
    stale.hidden = !(outOfDate && good !== null);
    nothing.hidden = good !== null;
    if (outOfDate) {
      const first = errors[0]!;
      const where = first.line !== undefined ? `, line ${first.line}, column ${first.column ?? 1}` : "";
      status.textContent = errors.length === 1 ? "1 error." : `${errors.length} errors.`;
      say(`${sourceLabel(first)}${where}: ${first.message}`);
    } else {
      status.textContent = "No errors: the template and the values check.";
      if (!quiet) say("No errors: the view is up to date.");
    }
  };

  /** An error of the list: a button that puts the cursor at its place
   * (PG-01): its line and column, else its parameter's key in the Values,
   * else the start of its text. */
  const errorItem = (error: FillError): HTMLLIElement => {
    const item = document.createElement("li");
    const where = error.line !== undefined ? `, line ${error.line}, column ${error.column ?? 1}` : "";
    const text = `${sourceLabel(error)}${where}: ${error.message}`;
    const editor =
      error.source === "template"
        ? template
        : error.source === "values" || error.source === "fill" || error.source === "overlay"
          ? values
          : null;
    if (!editor) {
      item.textContent = text;
      return item;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.addEventListener("click", () => {
      sourceTabs.select(editor === template ? "tab-template" : "tab-values");
      if (error.line !== undefined) {
        editor.goTo(error.line, error.column ?? 1);
      } else if (error.parameter !== undefined && editor === values) {
        if (!values.goToKey(error.parameter)) {
          say(`The Values have no key \`${error.parameter}\`: the caret is at their end.`);
        }
      } else {
        editor.textarea.focus();
      }
    });
    item.append(button);
    return item;
  };

  const showParameters = (list: Parameter[]) => {
    parameters = list;
    parameterCount.textContent = String(list.length);
    parameterList.replaceChildren(
      ...list.map((parameter) => {
        const item = document.createElement("li");
        const name = document.createElement("code");
        name.textContent = parameter.name;
        item.append(name, `: ${parameter.takes}`);
        return item;
      }),
    );
    // Edited values of parameters the template no longer has go.
    const names = new Set(list.map((parameter) => parameter.name));
    const kept = Object.fromEntries(Object.entries(overlay).filter(([name]) => names.has(name)));
    if (Object.keys(kept).length !== Object.keys(overlay).length) {
      setOverlay(kept);
    }
  };

  /** The overlay, shown next to the Values tab, with Reset. */
  const setOverlay = (next: Overlay) => {
    overlay = next;
    const entries = Object.entries(overlay);
    overlayBox.hidden = entries.length === 0;
    overlayBadge.hidden = entries.length === 0;
    overlayList.replaceChildren(
      ...entries.map(([name, value]) => {
        const item = document.createElement("li");
        const code = document.createElement("code");
        code.textContent = `${name} = ${JSON.stringify(value)}`;
        item.append(code);
        return item;
      }),
    );
  };

  /** A good document: drawn in the open view, the intents' reference. */
  const accept = (document: string, quiet = false) => {
    good = document;
    try {
      intents.document(JSON.parse(document));
    } catch {
      intents.document(null);
    }
    drawn.clear();
    show([], quiet);
    if (fromLink) {
      sharedState.textContent = "It passes the check, and is drawn; it is still not an example of this site.";
    }
    drawOpen();
  };

  /** Check and fill, then redraw the open view (PG-01). */
  const update = (quiet = false) =>
    serial(async () => {
      window.clearTimeout(timer);
      const mine = ++generation;
      const templateText = template.value;
      const answer = await filler.fill(templateText, values.value, { overlay, revision: ++revision });
      if (mine !== generation) {
        return;
      }
      if ("document" in answer) {
        accept(answer.document, quiet);
      } else {
        show([answer.error]);
      }
      const loaded = !("error" in answer && answer.error.source === "template");
      if (loaded && parametersFor !== templateText) {
        const list = await filler.parameters(templateText);
        if (mine === generation && "parameters" in list) {
          parametersFor = templateText;
          showParameters(list.parameters);
        }
      }
    });

  /** An edit of a text entry, applied by the page as the host (PG-03):
   * answered by exactly one new revision, or left unanswered only when the
   * source no longer checks. */
  const hostEntry = async (event: Intent, note: (text: string) => void) => {
    if (good === null) {
      note("Not applied: nothing is drawn.");
      return;
    }
    const answer = await filler.entry({
      template: template.value,
      values: values.value,
      overlay,
      revision: ++revision,
      document: good,
      intent: event,
    });
    if ("error" in answer) {
      show([answer.error]);
      note(`Not applied: ${answer.error.message}.`);
      return;
    }
    const outcome: EntryOutcome = answer.entry;
    setOverlay(outcome.overlay);
    accept(outcome.document);
    note(
      outcome.refused
        ? `Refused by the page, acting as the host (${outcome.refused.code}): the screen is answered unchanged, at revision ${revision}.`
        : `Applied by the page, acting as the host, to \`${outcome.parameter ?? "?"}\` in the edited values${outcome.clipped ? ", clipped to the entry's maximum length" : ""}; answered at revision ${revision}.`,
    );
  };

  const later = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void update(), PAUSE_MS);
  };
  // Editing the source stops a simulated host: its machine no longer
  // matches what is typed (simulation.ts).
  const edited = () => {
    if (simulation?.running) {
      simulation.stop("Stopped: the template or the Values were edited. Run it again to start from the Values.");
    }
    later();
  };
  template.textarea.addEventListener("input", edited);
  values.textarea.addEventListener("input", edited);

  element("reset", HTMLButtonElement).addEventListener("click", () => {
    if (simulation?.running) {
      simulation.stop("Stopped by Reset: the view shows the Values again. Run it again to start from them.");
    }
    setOverlay({});
    say("The edited values were reset: the view shows the Values text again.");
    void update();
  });

  // The size and theme of the web view (PG-04, PG-05).
  const sizes = document.querySelectorAll<HTMLInputElement>('input[name="width"]');
  for (const input of sizes) {
    input.addEventListener("change", () => {
      if (input.checked) frame.dataset.width = input.value;
    });
    if (input.checked) frame.dataset.width = input.value;
  }
  const themes = document.querySelectorAll<HTMLInputElement>('input[name="theme"]');
  for (const input of themes) {
    input.checked = input.value === (dark ? "dark" : "light");
    input.addEventListener("change", () => {
      if (input.checked && (input.value === "light" || input.value === "dark")) {
        frame.dataset.theme = input.value;
        web.scheme(input.value);
      }
    });
  }
  frame.dataset.theme = dark ? "dark" : "light";

  element("starter", HTMLButtonElement).addEventListener("click", () => {
    if (parametersFor !== template.value) {
      say("The template does not check: there are no parameters to start from.");
      return;
    }
    if (values.value.trim() !== "" && !window.confirm("Replace the values with a sample of each parameter?")) {
      return;
    }
    values.value = starter(parameters);
    void update();
    values.textarea.focus();
  });

  element("copy-template", HTMLButtonElement).addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(template.value);
      say("The template was copied.");
    } catch {
      sourceTabs.select("tab-template");
      template.textarea.focus();
      template.textarea.select();
      say("Copying was refused: the template is selected, to copy with the keyboard.");
    }
  });

  element("clear-intents", HTMLButtonElement).addEventListener("click", () => intents.clear());

  // Share (PG-06): the template and the values, never the edited values,
  // in the fragment, which the browser never sends to the server.
  element("share", HTMLButtonElement).addEventListener("click", async () => {
    try {
      const fragment = await encodeShare(template.value, values.value);
      history.replaceState(null, "", `#${fragment}`);
      shareLink.value = location.href;
      shareBox.hidden = false;
      try {
        await navigator.clipboard.writeText(location.href);
        say("The link is in the address bar, and was copied.");
      } catch {
        shareLink.focus();
        shareLink.select();
        say("The link is in the address bar and below, selected to copy.");
      }
    } catch (error) {
      say(`The source cannot be shared: ${error instanceof Error ? error.message : String(error)}.`);
    }
  });

  /** Leave a shared link: an example of this site is open. */
  const leaveLink = () => {
    fromLink = false;
    shared.hidden = true;
    shareBox.hidden = true;
    if (location.hash !== "") {
      history.replaceState(null, "", location.pathname + location.search);
    }
  };

  // The gallery (PG-20, PG-22): one click opens an example.
  const open = async (example: Example, button: HTMLButtonElement | null) => {
    const [templateText, valuesText] = await Promise.all(
      [example.template, example.values].map(async (name) => {
        const response = await fetch(new URL(name, GALLERY));
        if (!response.ok) {
          throw new Error(`fetching ${name} failed (${response.status})`);
        }
        return response.text();
      }),
    );
    leaveLink();
    leaveSimulation(example);
    template.value = templateText ?? "";
    values.value = valuesText ?? "";
    setOverlay({});
    for (const other of examples.querySelectorAll("button[aria-current]")) {
      other.removeAttribute("aria-current");
    }
    button?.setAttribute("aria-current", "true");
    examplesStatus.textContent = `Open: ${example.label}.`;
    const shown = good;
    await update();
    // Only from this example's document, once it is drawn.
    if (simulation && good !== null && good !== shown) {
      simulation.start(JSON.parse(good));
    }
  };

  /**
   * Open a shared link (PG-15): bounded, decoded, then shown as an
   * unchecked draft until it passes the check, and never as an example of
   * this site. Nothing of it is stored. False when the link is refused.
   */
  const openLink = async (): Promise<boolean> => {
    if (!location.hash.startsWith(`#${PREFIX}`)) {
      return false;
    }
    shared.hidden = false;
    try {
      const source = await decodeShare(location.hash.slice(1));
      template.value = source.template;
      values.value = source.values;
      setOverlay({});
      fromLink = true;
      // A shared link is no example of this site: no simulated host.
      leaveSimulation(null);
      good = null;
      for (const other of examples.querySelectorAll("button[aria-current]")) {
        other.removeAttribute("aria-current");
      }
      examplesStatus.textContent = "";
      sharedState.textContent = "An unchecked draft, until it passes the check.";
      say("Shown from a shared link, not an example of this site.");
      await update();
      return true;
    } catch (error) {
      fromLink = false;
      sharedState.textContent = `The shared link was refused, and nothing of it was loaded: ${
        error instanceof ShareError ? error.message : "it could not be read"
      }.`;
      say("The shared link was refused.");
      return false;
    }
  };
  window.addEventListener("hashchange", () => void openLink());

  const response = await fetch(new URL("index.json", GALLERY));
  if (!response.ok) {
    throw new Error(`fetching the gallery failed (${response.status})`);
  }
  const index = (await response.json()) as { examples: Example[] };
  exampleCount.textContent = String(index.examples.length);
  const buttons = new Map<string, HTMLButtonElement>();
  examples.replaceChildren(
    ...index.examples.map((example) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = example.label;
      const description = document.createElement("p");
      description.id = `example-${example.id.replace(/[^A-Za-z0-9-]/g, "-")}`;
      description.textContent = example.description;
      button.setAttribute("aria-describedby", description.id);
      button.addEventListener("click", () => {
        open(example, button).catch((error: unknown) => {
          examplesStatus.textContent = `The example could not be opened: ${String(error)}`;
        });
      });
      item.append(button, description);
      buttons.set(example.id, button);
      return item;
    }),
  );

  boot.hidden = true;
  if (await openLink()) {
    return;
  }
  const first = index.examples.find((example) => example.id === FIRST_EXAMPLE) ?? index.examples[0];
  if (first) {
    // A refused link's notice stays shown above the example opened.
    const notice = shared.hidden ? null : sharedState.textContent;
    await open(first, buttons.get(first.id) ?? null);
    if (notice !== null) {
      shared.hidden = false;
      sharedState.textContent = notice;
    }
  } else {
    await update();
  }
}

start().catch((error: unknown) => {
  const boot = document.getElementById("boot");
  if (boot) {
    boot.hidden = false;
    boot.textContent =
      `The playground could not start: ${error instanceof Error ? error.message : String(error)}. ` +
      "It needs JavaScript, WebAssembly and its built files (see MANIFEST.md).";
  }
});
