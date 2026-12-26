/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */
import { init } from "../vendor/web/engine.js";
import { LABELS, mount } from "../vendor/web/component.js";
import { Editor } from "./editor.js";
import { Filler } from "./filler.js";
import { IntentsPane } from "./intents.js";
import { pretty } from "./pretty.js";
import { RasterView } from "./raster.js";
import { TerminalView } from "./webterminal.js";
import { decodeShare, encodeShare, PREFIX, ShareError } from "./share.js";
import { simulationFor } from "./simulation.js";
import { Tabs } from "./tabs.js";
const WEB_PACKAGE = "manyui_web-06da67da6a47-core-ebb59d91b0ab.wasm";
const WEB_MODULE = new URL(`../vendor/web/${WEB_PACKAGE}`, import.meta.url);
const INSTRUMENTS = {
  module: new URL("../vendor/web/instruments/index.js", import.meta.url),
  css: new URL("../vendor/web/instruments/index.css", import.meta.url),
  contract: new URL("../vendor/web/instruments/contract.json", import.meta.url),
  isolation: "page"
};
const WEBTERMINAL_PACKAGE = "manyui_webterminal-56de7b6cc294-core-410082d792d3.wasm";
const WEBTERMINAL = new URL("../vendor/webterminal/", import.meta.url);
const ENGINE_MODULE = new URL("../wasm/manyui_playground.wasm", import.meta.url);
const RASTER_MODULE = new URL("../wasm/manyui_playground_raster.wasm", import.meta.url);
const GALLERY = new URL("../gallery/", import.meta.url);
const FIRST_EXAMPLE = "settings";
const PAUSE_MS = 300;
function documentDir(document) {
  try {
    const parsed = JSON.parse(document);
    return typeof parsed === "object" && parsed !== null && parsed.dir === "rtl" ? "rtl" : "ltr";
  } catch {
    return "ltr";
  }
}
function element(id, type) {
  const found = document.getElementById(id);
  if (!(found instanceof type)) {
    throw new Error(`playground: no #${id}`);
  }
  return found;
}
function sourceLabel(error) {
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
function starter(parameters) {
  const lines = ["# Starter values: one key per parameter (TP-15). Replace each sample."];
  for (const parameter of parameters) {
    lines.push("", `# ${parameter.takes}`, `${parameter.name} = ${sample(parameter)}`);
  }
  return lines.join(`
`) + `
`;
}
function sample({ name, type, member }) {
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
async function start() {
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
  let good = null;
  let parameters = [];
  let parametersFor = null;
  let generation = 0;
  let timer = 0;
  let announced = "";
  let overlay = {};
  let revision = 0;
  let fromLink = false;
  const refused = { last: null };
  let chain = Promise.resolve();
  const serial = (job) => {
    const run = chain.then(job);
    chain = run.catch(() => {
      return;
    });
    return run;
  };
  const say = (text) => {
    if (text !== announced) {
      announced = text;
      announce.textContent = text;
    }
  };
  const sourceTabs = new Tabs(element("source-tabs", HTMLElement));
  const received = (event) => {
    const note = intents.add(event);
    if (event.type === "entry") {
      serial(() => hostEntry(event, note));
    } else {
      simulation?.intent(event, note);
    }
  };
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const simulationBox = element("simulation", HTMLElement);
  const simulationStatus = element("simulation-status", HTMLElement);
  const simulationRun = element("simulation-run", HTMLButtonElement);
  let simulation = null;
  const simulationHost = {
    apply: (values, said) => {
      setOverlay({ ...overlay, ...values });
      update(true).then(() => {
        if (said !== null)
          say(said);
      });
    },
    edited: () => overlay,
    status: (text, running) => {
      simulationStatus.textContent = text;
      simulationRun.textContent = running ? "Restart the simulated PLC" : "Run the simulated PLC";
    },
    say: (text) => say(text)
  };
  const leaveSimulation = (example) => {
    simulation?.stop("Stopped.");
    simulation = example?.simulation ? simulationFor(example.simulation, simulationHost) : null;
    simulationBox.hidden = simulation === null;
  };
  simulationRun.addEventListener("click", () => {
    if (!simulation)
      return;
    simulation.stop("Starting from the Values…");
    setOverlay({});
    const shown = good;
    update().then(() => {
      if (simulation && good !== null && good !== shown)
        simulation.start(JSON.parse(good));
    });
  });
  const web = mount(webHost, {
    manyui,
    labels: { ...LABELS },
    scheme: dark ? "dark" : "light",
    externalOrigins: [],
    instruments: INSTRUMENTS,
    onIntent: received,
    onOutcome: (outcome) => intents.note(outcome === "confirm" ? "Web: OK on a screen without choices (the confirm outcome), which the host handles as its Enter. It is no manyui-intent/1 event." : "Web: Back (the cancel outcome), which the host handles as its Escape: the person leaves this screen without choosing. It is no manyui-intent/1 event."),
    onError: (refusal) => {
      if (refusal.code.startsWith("instruments.")) {
        const widget = refusal.widget ? ` (widget \`${refusal.widget}\`)` : "";
        say(`Instruments are drawn as text: ${refusal.code}${widget}`);
        console.warn(`manyui-web: ${refusal.code}${widget}`);
        return;
      }
      refused.last = refusal;
    }
  });
  let logical = true;
  const raster = new RasterView(RASTER_MODULE, { onIntent: received, onNote: (text) => intents.note(text), say }, {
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
    noticesList: element("font-notices-list", HTMLElement)
  });
  const terminal = new TerminalView({ directory: WEBTERMINAL, module: WEBTERMINAL_PACKAGE }, { onIntent: received, onNote: (text) => intents.note(text), say }, {
    panel: element("panel-webterminal", HTMLElement),
    host: element("terminal-host", HTMLElement),
    status: element("terminal-status", HTMLElement),
    error: element("terminal-error", HTMLElement),
    size: element("terminal-size", HTMLSelectElement)
  });
  const views = {
    "tab-web": {
      draw(document) {
        const direction = documentDir(document);
        if (webScroll.dir !== direction) {
          webScroll.dir = direction;
          webScroll.scrollLeft = 0;
        }
        refused.last = null;
        if (!web.render(document)) {
          const refusal = refused.last;
          show([webError(refusal ?? { code: "refused" })]);
        }
      }
    },
    "tab-webterminal": {
      draw(document) {
        terminal.draw(document);
      }
    },
    "tab-lines": {
      draw(document) {
        serial(async () => {
          const answer = await filler.lines(document, logical);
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
      }
    },
    "tab-raster": {
      draw(document) {
        raster.draw(document);
      }
    },
    "tab-json": {
      draw(document) {
        jsonCode.textContent = pretty(document);
      }
    }
  };
  const drawn = new Map;
  const drawOpen = () => {
    const id = viewTabs.selected;
    const view = views[id];
    if (view && good !== null && drawn.get(id) !== good) {
      drawn.set(id, good);
      view.draw(good);
    }
  };
  const viewTabs = new Tabs(element("view-tabs", HTMLElement), () => drawOpen());
  for (const input of document.querySelectorAll('input[name="order"]')) {
    input.addEventListener("change", () => {
      if (!input.checked)
        return;
      logical = input.value === "logical";
      linesText.classList.toggle("visual", !logical);
      drawn.delete("tab-lines");
      drawOpen();
    });
  }
  const webError = (refusal) => ({
    source: "document",
    message: `the web view refused the document: ${refusal.code}${refusal.widget ? ` (widget \`${refusal.widget}\`)` : ""}`
  });
  const show = (errors, quiet = false) => {
    errorList.replaceChildren(...errors.map(errorItem));
    const outOfDate = errors.length > 0;
    viewSection.dataset.stale = String(outOfDate && good !== null);
    stale.hidden = !(outOfDate && good !== null);
    nothing.hidden = good !== null;
    if (outOfDate) {
      const first = errors[0];
      const where = first.line !== undefined ? `, line ${first.line}, column ${first.column ?? 1}` : "";
      status.textContent = errors.length === 1 ? "1 error." : `${errors.length} errors.`;
      say(`${sourceLabel(first)}${where}: ${first.message}`);
    } else {
      status.textContent = "No errors: the template and the values check.";
      if (!quiet)
        say("No errors: the view is up to date.");
    }
  };
  const errorItem = (error) => {
    const item = document.createElement("li");
    const where = error.line !== undefined ? `, line ${error.line}, column ${error.column ?? 1}` : "";
    const text = `${sourceLabel(error)}${where}: ${error.message}`;
    const editor = error.source === "template" ? template : error.source === "values" || error.source === "fill" || error.source === "overlay" ? values : null;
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
  const showParameters = (list) => {
    parameters = list;
    parameterCount.textContent = String(list.length);
    parameterList.replaceChildren(...list.map((parameter) => {
      const item = document.createElement("li");
      const name = document.createElement("code");
      name.textContent = parameter.name;
      item.append(name, `: ${parameter.takes}`);
      return item;
    }));
    const names = new Set(list.map((parameter) => parameter.name));
    const kept = Object.fromEntries(Object.entries(overlay).filter(([name]) => names.has(name)));
    if (Object.keys(kept).length !== Object.keys(overlay).length) {
      setOverlay(kept);
    }
  };
  const setOverlay = (next) => {
    overlay = next;
    const entries = Object.entries(overlay);
    overlayBox.hidden = entries.length === 0;
    overlayBadge.hidden = entries.length === 0;
    overlayList.replaceChildren(...entries.map(([name, value]) => {
      const item = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = `${name} = ${JSON.stringify(value)}`;
      item.append(code);
      return item;
    }));
  };
  const accept = (document, quiet = false) => {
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
  const update = (quiet = false) => serial(async () => {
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
    const loaded = !(("error" in answer) && answer.error.source === "template");
    if (loaded && parametersFor !== templateText) {
      const list = await filler.parameters(templateText);
      if (mine === generation && "parameters" in list) {
        parametersFor = templateText;
        showParameters(list.parameters);
      }
    }
  });
  const hostEntry = async (event, note) => {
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
      intent: event
    });
    if ("error" in answer) {
      show([answer.error]);
      note(`Not applied: ${answer.error.message}.`);
      return;
    }
    const outcome = answer.entry;
    setOverlay(outcome.overlay);
    accept(outcome.document);
    note(outcome.refused ? `Refused by the page, acting as the host (${outcome.refused.code}): the screen is answered unchanged, at revision ${revision}.` : `Applied by the page, acting as the host, to \`${outcome.parameter ?? "?"}\` in the edited values${outcome.clipped ? ", clipped to the entry's maximum length" : ""}; answered at revision ${revision}.`);
  };
  const later = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void update(), PAUSE_MS);
  };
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
    update();
  });
  const sizes = document.querySelectorAll('input[name="width"]');
  for (const input of sizes) {
    input.addEventListener("change", () => {
      if (input.checked)
        frame.dataset.width = input.value;
    });
    if (input.checked)
      frame.dataset.width = input.value;
  }
  const themes = document.querySelectorAll('input[name="theme"]');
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
    update();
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
  const leaveLink = () => {
    fromLink = false;
    shared.hidden = true;
    shareBox.hidden = true;
    if (location.hash !== "") {
      history.replaceState(null, "", location.pathname + location.search);
    }
  };
  const open = async (example, button) => {
    const [templateText, valuesText] = await Promise.all([example.template, example.values].map(async (name) => {
      const response = await fetch(new URL(name, GALLERY));
      if (!response.ok) {
        throw new Error(`fetching ${name} failed (${response.status})`);
      }
      return response.text();
    }));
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
    if (simulation && good !== null && good !== shown) {
      simulation.start(JSON.parse(good));
    }
  };
  const openLink = async () => {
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
      sharedState.textContent = `The shared link was refused, and nothing of it was loaded: ${error instanceof ShareError ? error.message : "it could not be read"}.`;
      say("The shared link was refused.");
      return false;
    }
  };
  window.addEventListener("hashchange", () => void openLink());
  const response = await fetch(new URL("index.json", GALLERY));
  if (!response.ok) {
    throw new Error(`fetching the gallery failed (${response.status})`);
  }
  const index = await response.json();
  exampleCount.textContent = String(index.examples.length);
  const buttons = new Map;
  examples.replaceChildren(...index.examples.map((example) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = example.label;
    const description = document.createElement("p");
    description.id = `example-${example.id.replace(/[^A-Za-z0-9-]/g, "-")}`;
    description.textContent = example.description;
    button.setAttribute("aria-describedby", description.id);
    button.addEventListener("click", () => {
      open(example, button).catch((error) => {
        examplesStatus.textContent = `The example could not be opened: ${String(error)}`;
      });
    });
    item.append(button, description);
    buttons.set(example.id, button);
    return item;
  }));
  boot.hidden = true;
  if (await openLink()) {
    return;
  }
  const first = index.examples.find((example) => example.id === FIRST_EXAMPLE) ?? index.examples[0];
  if (first) {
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
start().catch((error) => {
  const boot = document.getElementById("boot");
  if (boot) {
    boot.hidden = false;
    boot.textContent = `The playground could not start: ${error instanceof Error ? error.message : String(error)}. ` + "It needs JavaScript, WebAssembly and its built files (see MANIFEST.md).";
  }
});
