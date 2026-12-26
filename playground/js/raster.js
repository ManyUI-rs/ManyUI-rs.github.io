/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */
const encoder = new TextEncoder;
const decoder = new TextDecoder("utf-8", { fatal: true });
async function instantiate(module) {
  const instance = await WebAssembly.instantiate(module, {});
  return instance.exports;
}
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export class RasterModule {
  #module;
  #ready;
  restarted = false;
  constructor(module) {
    this.#module = module;
    this.#ready = instantiate(module);
  }
  static async load(url) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`fetching the raster module failed (${response.status})`);
    }
    const module = await WebAssembly.compile(await response.arrayBuffer());
    const raster = new RasterModule(module);
    await raster.#ready;
    return raster;
  }
  async draw(request) {
    return this.#run("raster_draw", request);
  }
  async key(request) {
    return this.#run("raster_key", request);
  }
  async pointer(request) {
    return this.#run("raster_pointer", request);
  }
  async notices() {
    const exports = await this.#ready;
    const length = exports.raster_notices() >>> 0;
    const at = exports.raster_answer() >>> 0;
    const answer = JSON.parse(decoder.decode(new Uint8Array(exports.memory.buffer, at, length)));
    return isObject(answer) && Array.isArray(answer.fonts) ? answer.fonts : [];
  }
  async#run(name, request) {
    const exports = await this.#ready;
    try {
      const bytes = encoder.encode(JSON.stringify(request));
      const ptr = exports.raster_alloc(bytes.length) >>> 0;
      new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
      const length = exports[name](ptr, bytes.length) >>> 0;
      const at = exports.raster_answer() >>> 0;
      const text = decoder.decode(new Uint8Array(exports.memory.buffer, at, length));
      let answer;
      try {
        const parsed = JSON.parse(text);
        answer = isObject(parsed) ? parsed : { error: shape() };
      } catch {
        answer = { error: shape() };
      }
      let pixels = null;
      if (answer.frame) {
        const start = exports.raster_pixels() >>> 0;
        const size = exports.raster_pixels_len() >>> 0;
        pixels = new Uint8ClampedArray(exports.memory.buffer, start, size).slice();
      }
      return { answer, pixels };
    } catch (error) {
      if (!(error instanceof WebAssembly.RuntimeError)) {
        throw error;
      }
      this.#ready = instantiate(this.#module);
      this.restarted = true;
      return {
        answer: { error: { source: "engine", message: "the raster module stopped on this document, and was started again" } },
        pixels: null
      };
    }
  }
}
function shape() {
  return { source: "engine", message: "the raster module gave an answer of another shape" };
}
function keyRequest(event, entry) {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return null;
  }
  switch (event.key) {
    case "Tab":
      return { key: event.shiftKey ? "previous_zone" : "next_zone" };
    case "ArrowUp":
      return { key: "previous" };
    case "ArrowDown":
      return { key: "next" };
    case "ArrowLeft":
      return { key: "left" };
    case "ArrowRight":
      return { key: "right" };
    case "PageUp":
      return { key: "page_up" };
    case "PageDown":
      return { key: "page_down" };
    case "Home":
      return { key: "top" };
    case "End":
      return { key: "bottom" };
    case "Enter":
      return { key: "activate" };
    case "Escape":
      return { key: "cancel" };
    case "Backspace":
      return { key: entry ? "backspace" : "zoom_out" };
    case "Delete":
      return entry ? { key: "delete" } : null;
  }
  if (Array.from(event.key).length === 1) {
    if (entry) {
      return { key: "insert", text: event.key };
    }
    if (event.key === "s") {
      return { key: "sort_next" };
    }
    if (event.key === "S") {
      return { key: "sort_reverse" };
    }
  }
  return null;
}
const ROLES = {
  window: "Window",
  heading: "Heading",
  text: "Text",
  group: "Group",
  link: "Link",
  button: "Button",
  list_item: "List item",
  progress: "Progress",
  masked_field: "Masked field",
  tree: "Tree",
  tree_item: "Tree item",
  table: "Table",
  row: "Row",
  cell: "Cell",
  column_header: "Column header",
  tiles: "Tiles",
  tile: "Tile",
  drawing: "Drawing",
  instrument: "Instrument",
  text_input: "Text entry"
};
const MIN_WIDTH = 320;
const MIN_HEIGHT = 240;
const MAX_WIDTH = 3840;
const MAX_HEIGHT = 2160;

export class RasterView {
  #url;
  #host;
  #at;
  #module = null;
  #loading = null;
  #document = null;
  #frame = null;
  #scheme;
  #missing = "refuse";
  #size = { width: 1024, height: 768 };
  #leaving = false;
  #chain = Promise.resolve();
  constructor(url, host, elements) {
    this.#url = url;
    this.#host = host;
    this.#at = elements;
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    this.#scheme = dark ? "dark" : "light";
    for (const input of elements.panel.querySelectorAll('input[name="raster-scheme"]')) {
      input.checked = input.value === this.#scheme;
      input.addEventListener("change", () => {
        if (input.checked && (input.value === "light" || input.value === "dark")) {
          this.#scheme = input.value;
          this.#redraw();
        }
      });
    }
    for (const input of elements.panel.querySelectorAll('input[name="raster-missing"]')) {
      input.checked = input.value === this.#missing;
      input.addEventListener("change", () => {
        if (input.checked && (input.value === "replace" || input.value === "refuse")) {
          this.#missing = input.value;
          this.#redraw();
        }
      });
    }
    elements.size.addEventListener("change", () => this.#sized());
    elements.width.addEventListener("change", () => this.#sized());
    elements.height.addEventListener("change", () => this.#sized());
    this.#sized(false);
    elements.stage.addEventListener("keydown", (event) => this.#key(event));
    elements.canvas.addEventListener("pointerdown", (event) => this.#pointer(event, "down"));
    elements.canvas.addEventListener("pointerup", (event) => this.#pointer(event, "up"));
    elements.canvas.addEventListener("wheel", (event) => this.#wheel(event), { passive: false });
    elements.notices.addEventListener("toggle", () => {
      if (elements.notices.open) {
        this.#showNotices();
      }
    });
  }
  draw(document) {
    this.#document = document;
    this.#serial(async () => {
      const module = await this.#load();
      if (module && this.#document === document) {
        await this.#drawWith(module, document);
      }
    });
  }
  #serial(job) {
    const run = this.#chain.then(job);
    this.#chain = run.catch(() => {
      return;
    });
    return run;
  }
  #load() {
    if (this.#module) {
      return Promise.resolve(this.#module);
    }
    if (!this.#loading) {
      const status = this.#at.status;
      status.textContent = "Loading the raster renderer: one module of a few megabytes with its embedded fonts, fetched once…";
      status.hidden = false;
      this.#loading = RasterModule.load(this.#url).then((module) => {
        this.#module = module;
        status.textContent = "";
        status.hidden = true;
        if (this.#at.notices.open) {
          this.#showNotices();
        }
        return module;
      }, (error) => {
        this.#loading = null;
        status.textContent = `The raster renderer could not be loaded: ${error instanceof Error ? error.message : String(error)}. The other views still work.`;
        status.hidden = false;
        this.#host.say("The raster renderer could not be loaded.");
        return null;
      });
    }
    return this.#loading;
  }
  async#drawWith(module, document) {
    module.restarted = false;
    const { answer, pixels } = await module.draw({
      document,
      scheme: this.#scheme,
      missing: this.#missing,
      width: this.#size.width,
      height: this.#size.height
    });
    this.#take(answer, pixels);
  }
  #redraw() {
    if (this.#document !== null && this.#module) {
      const document = this.#document;
      this.#serial(async () => {
        if (this.#module)
          await this.#drawWith(this.#module, document);
      });
    }
  }
  #sized(draw = true) {
    const { size, custom, width, height, error } = this.#at;
    custom.hidden = size.value !== "custom";
    let next = null;
    if (size.value === "custom") {
      const w = Number(width.value);
      const h = Number(height.value);
      if (Number.isInteger(w) && Number.isInteger(h) && w >= MIN_WIDTH && w <= MAX_WIDTH && h >= MIN_HEIGHT && h <= MAX_HEIGHT) {
        next = { width: w, height: h };
      } else {
        error.textContent = `A custom size is from ${MIN_WIDTH} × ${MIN_HEIGHT} to ${MAX_WIDTH} × ${MAX_HEIGHT} pixels, in whole pixels.`;
        error.hidden = false;
        return;
      }
    } else {
      const match = /^(\d+)x(\d+)$/.exec(size.value);
      if (match) {
        next = { width: Number(match[1]), height: Number(match[2]) };
      }
    }
    if (next && (next.width !== this.#size.width || next.height !== this.#size.height)) {
      this.#size = next;
      if (draw)
        this.#redraw();
    }
  }
  #take(answer, pixels) {
    const { stage, canvas, error } = this.#at;
    if (answer.error) {
      const refusal = answer.error;
      const detail = refusal.code === "missing-glyph" ? ` (script ${refusal.script ?? "?"}, at offset ${refusal.offset ?? "?"} of its field)` : refusal.code ? ` (${refusal.code}${refusal.widget ? `, widget \`${refusal.widget}\`` : ""})` : "";
      error.textContent = `${this.#frame ? "Out of date. " : ""}Raster: ${refusal.message}${detail}.${refusal.code === "missing-glyph" && this.#missing === "refuse" ? " The KMS preset refuses a character without a glyph; Replace draws it as U+FFFD." : ""}`;
      error.hidden = false;
      stage.dataset.stale = String(this.#frame !== null);
      this.#host.say(`Raster: ${refusal.message}${detail}.`);
      if (this.#module?.restarted && this.#document !== null) {
        this.#frame = null;
      }
    }
    if (answer.frame && pixels && pixels.length === answer.frame.width * answer.frame.height * 4) {
      const frame = answer.frame;
      if (canvas.width !== frame.width || canvas.height !== frame.height) {
        canvas.width = frame.width;
        canvas.height = frame.height;
      }
      canvas.style.width = `${frame.width / (window.devicePixelRatio || 1)}px`;
      canvas.getContext("2d")?.putImageData(new ImageData(pixels, frame.width, frame.height), 0, 0);
      canvas.hidden = false;
      this.#frame = frame;
      if (!answer.error) {
        error.hidden = true;
        error.textContent = "";
        stage.dataset.stale = "false";
      }
      stage.dataset.entry = frame.focused_entry === null ? "false" : "true";
      this.#at.scale.textContent = `Scale ${frame.scale}× (${frame.quarters} quarters), chosen by Scale::for_display for ${frame.width} × ${frame.height}.`;
      this.#mirror(frame);
    }
    for (const outcome of [answer.outcome, answer.released]) {
      if (outcome)
        this.#outcome(outcome);
    }
    if (answer.refused) {
      this.#host.say(answer.refused.code === "not-on-screen" ? "The key acted on nothing: the frame on screen is not the document's (see the refusal above)." : `The key acted on nothing (${answer.refused.code}).`);
    }
  }
  #outcome(outcome) {
    switch (outcome.type) {
      case "intent":
        this.#host.onIntent(outcome.intent);
        break;
      case "confirm":
        this.#host.onNote("Raster: OK on a screen without choices (RasterOutcome::Confirm), which the host handles as its Enter. It is no manyui-intent/1 event.");
        break;
      case "cancel":
        this.#host.onNote("Raster: Back or Escape (RasterOutcome::Cancel), which the host handles: the person leaves this screen without choosing. It is no manyui-intent/1 event.");
        break;
      case "interrupt":
        this.#host.onNote("Raster: an interrupt (RasterOutcome::Interrupt), which the host handles.");
        break;
      default:
        break;
    }
  }
  #key(event) {
    if (event.key === "Tab" && this.#leaving) {
      this.#leaving = false;
      return;
    }
    const request = keyRequest(event, this.#frame?.focused_entry != null);
    this.#leaving = event.key === "Escape";
    if (!request || !this.#module || this.#frame === null) {
      return;
    }
    event.preventDefault();
    const module = this.#module;
    this.#serial(async () => {
      const { answer, pixels } = await module.key(request);
      this.#take(answer, pixels);
    });
  }
  #pointer(event, type) {
    if (event.button !== 0 || !this.#module || this.#frame === null) {
      return;
    }
    if (type === "down") {
      this.#at.stage.focus({ preventScroll: true });
      event.preventDefault();
    }
    const canvas = this.#at.canvas;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const x = (event.clientX - rect.left) * (canvas.width / rect.width);
    const y = (event.clientY - rect.top) * (canvas.height / rect.height);
    const module = this.#module;
    const time = event.timeStamp;
    this.#serial(async () => {
      const { answer, pixels } = await module.pointer({ type, x, y, time_ms: time });
      this.#take(answer, pixels);
    });
  }
  #wheel(event) {
    if (!this.#module || this.#frame === null || document.activeElement !== this.#at.stage || event.deltaY === 0) {
      return;
    }
    event.preventDefault();
    const module = this.#module;
    const steps = event.deltaY < 0 ? 1 : -1;
    this.#serial(async () => {
      const { answer, pixels } = await module.pointer({ type: "wheel", steps });
      this.#take(answer, pixels);
    });
  }
  #mirror(frame) {
    const nodes = frame.access.nodes;
    const seen = new Set;
    const item = (index) => {
      const node = nodes[index];
      if (!node || seen.has(index)) {
        return null;
      }
      seen.add(index);
      const li = document.createElement("li");
      li.dataset.key = node.key;
      li.dataset.role = node.role;
      if (node.bounds) {
        li.dataset.bounds = node.bounds.join(",");
      }
      const parts = [`${ROLES[node.role] ?? node.role}: ${node.name}`];
      if (node.value !== undefined)
        parts.push(`value ${node.value}`);
      if (node.description !== undefined)
        parts.push(node.description);
      if (node.focused)
        parts.push("focused");
      if (node.selected)
        parts.push("selected");
      if (node.expanded !== undefined)
        parts.push(node.expanded ? "expanded" : "collapsed");
      if (node.checked !== undefined)
        parts.push(node.checked ? "passed" : "failed");
      if (node.disabled)
        parts.push("unavailable");
      if (node.level !== undefined)
        parts.push(`level ${node.level}`);
      if (node.position)
        parts.push(`${node.position[0]} of ${node.position[1]}`);
      if (node.offscreen)
        parts.push("scrolled away");
      li.textContent = parts.join(", ");
      if (node.focused) {
        li.setAttribute("aria-current", "true");
      }
      const children = node.children.map(item).filter((child) => child !== null);
      if (children.length > 0) {
        const ul = document.createElement("ul");
        ul.append(...children);
        li.append(ul);
      }
      return li;
    };
    const root = item(0);
    this.#at.tree.replaceChildren(...root ? [root] : []);
  }
  async#showNotices() {
    const list = this.#at.noticesList;
    if (list.dataset.filled === "true") {
      return;
    }
    const module = await this.#load();
    if (!module) {
      list.textContent = "The notices are in the raster module, which could not be loaded.";
      return;
    }
    const notices = await module.notices();
    list.replaceChildren(...notices.map((notice) => {
      const section = document.createElement("section");
      const title = document.createElement("h3");
      title.textContent = `${notice.family} ${notice.version}`;
      const where = document.createElement("p");
      where.textContent = `manyui-raster's ${notice.directory}, embedded unmodified; SIL Open Font License 1.1:`;
      const text = document.createElement("pre");
      text.textContent = notice.licence;
      text.tabIndex = 0;
      section.append(title, where, text);
      return section;
    }));
    list.dataset.filled = "true";
  }
}
