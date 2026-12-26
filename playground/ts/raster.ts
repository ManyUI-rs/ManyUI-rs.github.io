/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// The Raster view (MUI-067, step 4b): the document drawn by manyui-raster,
// as on KMS and the desktop, into a canvas.
//
// Its module (engine-raster/) is loaded only when the tab is first opened,
// or when the fonts' notices are asked for (PG-32): it is the largest, with
// its embedded fonts. It imports nothing; JSON goes in and out of its
// memory as with the page engine: a buffer from `raster_alloc`, filled with
// the request, given to `raster_draw`, `raster_key` or `raster_pointer`,
// which answer its length, read at `raster_answer`; the frame's RGBA
// pixels are at `raster_pixels`, `raster_pixels_len` bytes.
//
// The module keeps the renderer and its gate, so that keys and the pointer
// act on the frame on screen, as on KMS (PG-03): the page sends the keys
// the person presses while the view has the focus, and pointer presses in
// frame pixels, converted from CSS pixels (the canvas's offset, times its
// frame pixels per CSS pixel, which is devicePixelRatio when it is shown at
// its own size). What the module answers is the manyui-intent/1 event a
// host would receive; the page shows it and hosts text entry edits as for
// the Web view. The canvas is a visual preview (PG-35): it is labelled as
// an image, and the frame's accessibility tree is mirrored below it as a
// list, the Web and Line mode views being the accessible ones.

import type { Event as Intent } from "../vendor/web/engine.js";

/** Why the module drew nothing, or refused a request. */
export interface RasterError {
  /** `raster` (the renderer or its gate), `document` (manyui-json refused
   * the document), `request`, or `engine` (the module stopped). */
  source: "raster" | "document" | "request" | "engine";
  /** Names no document text. */
  message: string;
  /** A stable code: `missing-glyph`, `too-small`, `on-screen-only`… */
  code?: string;
  /** A missing glyph's script (`Han`) and offset in its field. */
  script?: string;
  offset?: number;
  widget?: string;
  item?: string;
  trait?: string;
}

/** One node of the frame's accessibility tree, as manyui-raster builds it. */
export interface AccessNode {
  key: string;
  role: string;
  name: string;
  value?: string;
  description?: string;
  /** x, y, width, height, in frame pixels. */
  bounds?: [number, number, number, number];
  offscreen: boolean;
  focused: boolean;
  disabled: boolean;
  selected?: boolean;
  expanded?: boolean;
  checked?: boolean;
  level?: number;
  position?: [number, number];
  rows?: number;
  columns?: number;
  caret?: number;
  children: number[];
}

/** A frame drawn and presented. */
export interface Frame {
  width: number;
  height: number;
  /** The text scale `Scale::for_display` chose: 1, 1.25, 1.5 or 2. */
  scale: number;
  quarters: number;
  scheme: "light" | "dark";
  missing: "replace" | "refuse";
  screen: string;
  revision: number | null;
  /** The focused text entry's widget ID: typed text goes to it. */
  focused_entry: string | null;
  access: { focus: string | null; nodes: AccessNode[] };
}

/** What a key or a press gave. */
export type Outcome =
  | { type: "intent"; intent: Intent }
  | { type: "confirm" | "cancel" | "interrupt" | "continue" | "none" | "other" };

export interface Answer {
  frame?: Frame;
  outcome?: Outcome;
  /** A key held while edits were in flight, given once they are answered. */
  released?: Outcome;
  /** The gate refused the key: `not-on-screen`, `unseen-focus`… */
  refused?: { code: string };
  error?: RasterError;
}

/** An embedded font's notice (PG-33), from the module's FONT_NOTICES. */
export interface FontNotice {
  family: string;
  version: string;
  directory: string;
  /** The family's OFL.txt, unmodified. */
  licence: string;
}

export interface DrawRequest {
  document: string;
  scheme: "light" | "dark";
  missing: "replace" | "refuse";
  width: number;
  height: number;
}

interface Exports {
  memory: WebAssembly.Memory;
  raster_alloc(len: number): number;
  raster_free(ptr: number, len: number): void;
  raster_draw(ptr: number, len: number): number;
  raster_key(ptr: number, len: number): number;
  raster_pointer(ptr: number, len: number): number;
  raster_notices(): number;
  raster_answer(): number;
  raster_pixels(): number;
  raster_pixels_len(): number;
}

type Call = "raster_draw" | "raster_key" | "raster_pointer";

/** A frame's RGBA pixels, copied out of the module's memory. */
type Pixels = Uint8ClampedArray<ArrayBuffer>;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

async function instantiate(module: WebAssembly.Module): Promise<Exports> {
  const instance = await WebAssembly.instantiate(module, {});
  return instance.exports as unknown as Exports;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The raster module, loaded from the site. */
export class RasterModule {
  readonly #module: WebAssembly.Module;
  #ready: Promise<Exports>;
  /** Whether the instance was made again after a trap: its session, the
   * document and focus, is gone, and must be drawn again. */
  restarted = false;

  private constructor(module: WebAssembly.Module) {
    this.#module = module;
    this.#ready = instantiate(module);
  }

  static async load(url: URL): Promise<RasterModule> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`fetching the raster module failed (${response.status})`);
    }
    const module = await WebAssembly.compile(await response.arrayBuffer());
    const raster = new RasterModule(module);
    await raster.#ready;
    return raster;
  }

  /** Draw a document; the frame's pixels come with it, copied. */
  async draw(request: DrawRequest): Promise<{ answer: Answer; pixels: Pixels | null }> {
    return this.#run("raster_draw", request);
  }

  async key(request: { key: string; text?: string }): Promise<{ answer: Answer; pixels: Pixels | null }> {
    return this.#run("raster_key", request);
  }

  async pointer(
    request: { type: "down" | "up"; x: number; y: number; time_ms: number } | { type: "wheel"; steps: number },
  ): Promise<{ answer: Answer; pixels: Pixels | null }> {
    return this.#run("raster_pointer", request);
  }

  /** The embedded fonts' notices. */
  async notices(): Promise<FontNotice[]> {
    const exports = await this.#ready;
    const length = exports.raster_notices() >>> 0;
    const at = exports.raster_answer() >>> 0;
    const answer: unknown = JSON.parse(decoder.decode(new Uint8Array(exports.memory.buffer, at, length)));
    return isObject(answer) && Array.isArray(answer.fonts) ? (answer.fonts as FontNotice[]) : [];
  }

  /** Call the module. A trap makes a new instance from the same compiled
   * module for the next call, and answers an `engine` error. */
  async #run(name: Call, request: object): Promise<{ answer: Answer; pixels: Pixels | null }> {
    const exports = await this.#ready;
    try {
      const bytes = encoder.encode(JSON.stringify(request));
      const ptr = exports.raster_alloc(bytes.length) >>> 0;
      new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
      const length = exports[name](ptr, bytes.length) >>> 0;
      // The memory may have grown during the call: its buffer is read again.
      const at = exports.raster_answer() >>> 0;
      const text = decoder.decode(new Uint8Array(exports.memory.buffer, at, length));
      let answer: Answer;
      try {
        const parsed: unknown = JSON.parse(text);
        answer = isObject(parsed) ? (parsed as Answer) : { error: shape() };
      } catch {
        answer = { error: shape() };
      }
      let pixels: Pixels | null = null;
      if (answer.frame) {
        const start = exports.raster_pixels() >>> 0;
        const size = exports.raster_pixels_len() >>> 0;
        // A copy: the module's memory may grow, or be overwritten, later.
        pixels = new Uint8ClampedArray(exports.memory.buffer, start, size).slice();
      }
      return { answer, pixels };
    } catch (error) {
      if (!(error instanceof WebAssembly.RuntimeError)) {
        throw error;
      }
      // A panic aborts (panic = "abort"): the instance is left unusable.
      this.#ready = instantiate(this.#module);
      this.restarted = true;
      return {
        answer: { error: { source: "engine", message: "the raster module stopped on this document, and was started again" } },
        pixels: null,
      };
    }
  }
}

function shape(): RasterError {
  return { source: "engine", message: "the raster module gave an answer of another shape" };
}

/** A key the person pressed, as the module names it; null for a key the
 * view leaves to the browser. Typed text goes to the focused text entry,
 * as the browser resolved it (its dead keys and input method included). */
function keyRequest(event: KeyboardEvent, entry: boolean): { key: string; text?: string } | null {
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
  // One character: a printable key, as the browser resolved it.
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

/** A role's name for people. */
const ROLES: Record<string, string> = {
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
  text_input: "Text entry",
};

/** What the view needs of the page. */
export interface RasterHost {
  /** Every manyui-intent/1 event, as from the Web view. */
  onIntent(event: Intent): void;
  /** An outcome a host handles itself (confirm, cancel), in words. */
  onNote(text: string): void;
  /** Announce a change once, politely. */
  say(text: string): void;
}

export interface RasterElements {
  panel: HTMLElement;
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  status: HTMLElement;
  error: HTMLElement;
  scale: HTMLElement;
  size: HTMLSelectElement;
  custom: HTMLElement;
  width: HTMLInputElement;
  height: HTMLInputElement;
  tree: HTMLElement;
  notices: HTMLDetailsElement;
  noticesList: HTMLElement;
}

/** The bounds of a custom size, as the module's. */
const MIN_WIDTH = 320;
const MIN_HEIGHT = 240;
const MAX_WIDTH = 3840;
const MAX_HEIGHT = 2160;

export class RasterView {
  readonly #url: URL;
  readonly #host: RasterHost;
  readonly #at: RasterElements;
  #module: RasterModule | null = null;
  #loading: Promise<RasterModule | null> | null = null;
  /** The last good document, and whether it is drawn. */
  #document: string | null = null;
  #frame: Frame | null = null;
  #scheme: "light" | "dark";
  #missing: "replace" | "refuse" = "refuse";
  #size: { width: number; height: number } = { width: 1024, height: 768 };
  /** Escape was the last key: the next Tab leaves the view. */
  #leaving = false;
  /** The module's calls, one at a time, in order. */
  #chain: Promise<unknown> = Promise.resolve();

  constructor(url: URL, host: RasterHost, elements: RasterElements) {
    this.#url = url;
    this.#host = host;
    this.#at = elements;
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    this.#scheme = dark ? "dark" : "light";
    for (const input of elements.panel.querySelectorAll<HTMLInputElement>('input[name="raster-scheme"]')) {
      input.checked = input.value === this.#scheme;
      input.addEventListener("change", () => {
        if (input.checked && (input.value === "light" || input.value === "dark")) {
          this.#scheme = input.value;
          this.#redraw();
        }
      });
    }
    for (const input of elements.panel.querySelectorAll<HTMLInputElement>('input[name="raster-missing"]')) {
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
        void this.#showNotices();
      }
    });
  }

  /** Draw a document, loading the module first if it is not yet. */
  draw(document: string): void {
    this.#document = document;
    void this.#serial(async () => {
      const module = await this.#load();
      if (module && this.#document === document) {
        await this.#drawWith(module, document);
      }
    });
  }

  /** Run `job` after the calls before it. */
  #serial(job: () => Promise<void>): Promise<void> {
    const run = this.#chain.then(job);
    this.#chain = run.catch(() => undefined);
    return run;
  }

  /** The module, loaded once; null if it could not be. */
  #load(): Promise<RasterModule | null> {
    if (this.#module) {
      return Promise.resolve(this.#module);
    }
    if (!this.#loading) {
      const status = this.#at.status;
      status.textContent = "Loading the raster renderer: one module of a few megabytes with its embedded fonts, fetched once…";
      status.hidden = false;
      this.#loading = RasterModule.load(this.#url).then(
        (module) => {
          this.#module = module;
          status.textContent = "";
          status.hidden = true;
          if (this.#at.notices.open) {
            void this.#showNotices();
          }
          return module;
        },
        (error: unknown) => {
          // Shown, and tried again the next time the view draws.
          this.#loading = null;
          status.textContent = `The raster renderer could not be loaded: ${
            error instanceof Error ? error.message : String(error)
          }. The other views still work.`;
          status.hidden = false;
          this.#host.say("The raster renderer could not be loaded.");
          return null;
        },
      );
    }
    return this.#loading;
  }

  async #drawWith(module: RasterModule, document: string): Promise<void> {
    module.restarted = false;
    const { answer, pixels } = await module.draw({
      document,
      scheme: this.#scheme,
      missing: this.#missing,
      width: this.#size.width,
      height: this.#size.height,
    });
    this.#take(answer, pixels);
  }

  /** Draw the last document again, with the options changed. */
  #redraw(): void {
    if (this.#document !== null && this.#module) {
      const document = this.#document;
      void this.#serial(async () => {
        if (this.#module) await this.#drawWith(this.#module, document);
      });
    }
  }

  /** The size control: a KMS size, or a custom one within the bounds. */
  #sized(draw = true): void {
    const { size, custom, width, height, error } = this.#at;
    custom.hidden = size.value !== "custom";
    let next: { width: number; height: number } | null = null;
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
      if (draw) this.#redraw();
    }
  }

  /** Show an answer: the frame, an outcome, a refusal or an error. */
  #take(answer: Answer, pixels: Pixels | null): void {
    const { stage, canvas, error } = this.#at;
    if (answer.error) {
      // The last good drawing stays, marked out of date (PG-07, PG-01).
      const refusal = answer.error;
      const detail =
        refusal.code === "missing-glyph"
          ? ` (script ${refusal.script ?? "?"}, at offset ${refusal.offset ?? "?"} of its field)`
          : refusal.code
            ? ` (${refusal.code}${refusal.widget ? `, widget \`${refusal.widget}\`` : ""})`
            : "";
      error.textContent = `${this.#frame ? "Out of date. " : ""}Raster: ${refusal.message}${detail}.${
        refusal.code === "missing-glyph" && this.#missing === "refuse"
          ? " The KMS preset refuses a character without a glyph; Replace draws it as U+FFFD."
          : ""
      }`;
      error.hidden = false;
      stage.dataset.stale = String(this.#frame !== null);
      this.#host.say(`Raster: ${refusal.message}${detail}.`);
      if (this.#module?.restarted && this.#document !== null) {
        // The session went with the instance: the next draw starts afresh.
        this.#frame = null;
      }
    }
    if (answer.frame && pixels && pixels.length === answer.frame.width * answer.frame.height * 4) {
      const frame = answer.frame;
      if (canvas.width !== frame.width || canvas.height !== frame.height) {
        canvas.width = frame.width;
        canvas.height = frame.height;
      }
      // Shown at the page's devicePixelRatio, one frame pixel to one
      // device pixel, so that it is sharp on HiDPI screens; narrower when
      // the column is (the stylesheet's max-width). The CSSOM, not a style
      // attribute: no inline style (PG-10).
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
      if (outcome) this.#outcome(outcome);
    }
    if (answer.refused) {
      this.#host.say(
        answer.refused.code === "not-on-screen"
          ? "The key acted on nothing: the frame on screen is not the document's (see the refusal above)."
          : `The key acted on nothing (${answer.refused.code}).`,
      );
    }
  }

  #outcome(outcome: Outcome): void {
    switch (outcome.type) {
      case "intent":
        this.#host.onIntent(outcome.intent);
        break;
      case "confirm":
        this.#host.onNote(
          "Raster: OK on a screen without choices (RasterOutcome::Confirm), which the host handles as its Enter. It is no manyui-intent/1 event.",
        );
        break;
      case "cancel":
        this.#host.onNote(
          "Raster: Back or Escape (RasterOutcome::Cancel), which the host handles: the person leaves this screen without choosing. It is no manyui-intent/1 event.",
        );
        break;
      case "interrupt":
        this.#host.onNote("Raster: an interrupt (RasterOutcome::Interrupt), which the host handles.");
        break;
      default:
        break;
    }
  }

  #key(event: KeyboardEvent): void {
    if (event.key === "Tab" && this.#leaving) {
      // Escape, then Tab: the browser moves the focus out of the view, so
      // that the keyboard is never trapped (PG-35).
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
    void this.#serial(async () => {
      const { answer, pixels } = await module.key(request);
      this.#take(answer, pixels);
    });
  }

  /** A press or release of the primary button, in frame pixels. */
  #pointer(event: PointerEvent, type: "down" | "up"): void {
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
    // CSS pixels to frame pixels: the offset in the canvas, times its
    // frame pixels per CSS pixel (devicePixelRatio at its own size).
    const x = (event.clientX - rect.left) * (canvas.width / rect.width);
    const y = (event.clientY - rect.top) * (canvas.height / rect.height);
    const module = this.#module;
    const time = event.timeStamp;
    void this.#serial(async () => {
      const { answer, pixels } = await module.pointer({ type, x, y, time_ms: time });
      this.#take(answer, pixels);
    });
  }

  /** Wheel steps scroll the frame, while the view has the focus. */
  #wheel(event: WheelEvent): void {
    if (!this.#module || this.#frame === null || document.activeElement !== this.#at.stage || event.deltaY === 0) {
      return;
    }
    event.preventDefault();
    const module = this.#module;
    // Positive away from the person, as evdev counts it.
    const steps = event.deltaY < 0 ? 1 : -1;
    void this.#serial(async () => {
      const { answer, pixels } = await module.pointer({ type: "wheel", steps });
      this.#take(answer, pixels);
    });
  }

  /** The frame's accessibility tree, as nested lists (PG-35). */
  #mirror(frame: Frame): void {
    const nodes = frame.access.nodes;
    const seen = new Set<number>();
    const item = (index: number): HTMLLIElement | null => {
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
      if (node.value !== undefined) parts.push(`value ${node.value}`);
      if (node.description !== undefined) parts.push(node.description);
      if (node.focused) parts.push("focused");
      if (node.selected) parts.push("selected");
      if (node.expanded !== undefined) parts.push(node.expanded ? "expanded" : "collapsed");
      if (node.checked !== undefined) parts.push(node.checked ? "passed" : "failed");
      if (node.disabled) parts.push("unavailable");
      if (node.level !== undefined) parts.push(`level ${node.level}`);
      if (node.position) parts.push(`${node.position[0]} of ${node.position[1]}`);
      if (node.offscreen) parts.push("scrolled away");
      li.textContent = parts.join(", ");
      if (node.focused) {
        li.setAttribute("aria-current", "true");
      }
      const children = node.children.map(item).filter((child): child is HTMLLIElement => child !== null);
      if (children.length > 0) {
        const ul = document.createElement("ul");
        ul.append(...children);
        li.append(ul);
      }
      return li;
    };
    const root = item(0);
    this.#at.tree.replaceChildren(...(root ? [root] : []));
  }

  /** The fonts' notices, from the module itself, so that they are those of
   * the fonts it embeds (PG-33). */
  async #showNotices(): Promise<void> {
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
    list.replaceChildren(
      ...notices.map((notice) => {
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
      }),
    );
    list.dataset.filled = "true";
  }
}
