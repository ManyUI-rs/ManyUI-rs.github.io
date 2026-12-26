/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */
import { init } from "../vendor/web/engine.js";
import { LABELS, mount } from "../vendor/web/component.js";
import { Editor } from "./editor.js";
import { Filler } from "./filler.js";
import { IntentsPane } from "./intents.js";
import { pretty } from "./pretty.js";
import { Tabs } from "./tabs.js";
const WEB_PACKAGE = "manyui_web-1c7fbb7294a7-core-ebb59d91b0ab.wasm";
const WEB_MODULE = new URL(`../vendor/web/${WEB_PACKAGE}`, import.meta.url);
const ENGINE_MODULE = new URL("../wasm/manyui_playground.wasm", import.meta.url);
const GALLERY = new URL("../gallery/", import.meta.url);
const FIRST_EXAMPLE = "settings";
const PAUSE_MS = 300;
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
    case "fill":
      return "Filling";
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
  const webHost = element("web-host", HTMLElement);
  const jsonCode = element("json", HTMLElement);
  const parameterList = element("parameters", HTMLUListElement);
  const parameterCount = element("parameter-count", HTMLElement);
  const examples = element("examples", HTMLUListElement);
  const exampleCount = element("example-count", HTMLElement);
  const examplesStatus = element("examples-status", HTMLElement);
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
  const refused = { last: null };
  const say = (text) => {
    if (text !== announced) {
      announced = text;
      announce.textContent = text;
    }
  };
  const sourceTabs = new Tabs(element("source-tabs", HTMLElement));
  const web = mount(webHost, {
    manyui,
    labels: { ...LABELS },
    externalOrigins: [],
    onIntent: (event) => intents.add(event),
    onError: (refusal) => {
      refused.last = refusal;
    }
  });
  const views = {
    "tab-web": {
      draw(document) {
        refused.last = null;
        if (!web.render(document)) {
          const refusal = refused.last;
          show([webError(refusal ?? { code: "refused" })]);
        }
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
  const webError = (refusal) => ({
    source: "document",
    message: `the web view refused the document: ${refusal.code}${refusal.widget ? ` (widget \`${refusal.widget}\`)` : ""}`
  });
  const show = (errors) => {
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
      say("No errors: the view is up to date.");
    }
  };
  const errorItem = (error) => {
    const item = document.createElement("li");
    const where = error.line !== undefined ? `, line ${error.line}, column ${error.column ?? 1}` : "";
    const text = `${sourceLabel(error)}${where}: ${error.message}`;
    const editor = error.source === "template" ? template : error.source === "values" || error.source === "fill" ? values : null;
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
  };
  const update = async () => {
    window.clearTimeout(timer);
    const mine = ++generation;
    const templateText = template.value;
    const answer = await filler.fill(templateText, values.value);
    if (mine !== generation) {
      return;
    }
    if ("document" in answer) {
      good = answer.document;
      try {
        intents.document(JSON.parse(good));
      } catch {
        intents.document(null);
      }
      drawn.clear();
      show([]);
      drawOpen();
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
  };
  const later = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void update(), PAUSE_MS);
  };
  template.textarea.addEventListener("input", later);
  values.textarea.addEventListener("input", later);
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
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  for (const input of themes) {
    input.checked = input.value === (dark ? "dark" : "light");
    input.addEventListener("change", () => {
      if (input.checked)
        frame.dataset.theme = input.value;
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
  const open = async (example, button) => {
    const [templateText, valuesText] = await Promise.all([example.template, example.values].map(async (name) => {
      const response = await fetch(new URL(name, GALLERY));
      if (!response.ok) {
        throw new Error(`fetching ${name} failed (${response.status})`);
      }
      return response.text();
    }));
    template.value = templateText ?? "";
    values.value = valuesText ?? "";
    for (const other of examples.querySelectorAll("button[aria-current]")) {
      other.removeAttribute("aria-current");
    }
    button?.setAttribute("aria-current", "true");
    examplesStatus.textContent = `Open: ${example.label}.`;
    await update();
  };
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
  const first = index.examples.find((example) => example.id === FIRST_EXAMPLE) ?? index.examples[0];
  if (first) {
    await open(first, buttons.get(first.id) ?? null);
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
