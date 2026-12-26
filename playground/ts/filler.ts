/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// The page engine's loader (engine/, MUI-067): the template filler, the
// host of the text entries and line mode, manyui-template, manyui-json and
// manyui-cli compiled to WebAssembly. The module imports nothing; JSON
// goes in and out of its memory, as with web's module: a buffer from
// `playground_alloc`, filled with the request, given to `playground_fill`,
// `playground_parameters`, `playground_entry` or `playground_lines`, which
// answer its length, read at `playground_answer`.

/** Why the source did not give a document. */
export interface FillError {
  /**
   * Where: `template` (loading it), `values` (reading them), `overlay`
   * (reading them with the values edited in the view), `fill` (filling
   * the template with them), `document` (reading or writing a document),
   * `intent` (reading an intent), `lines` (line mode), `request` (the
   * page's request), or `engine` (the module stopped).
   */
  source: "template" | "values" | "overlay" | "fill" | "document" | "intent" | "lines" | "request" | "engine";
  /** The error's text, which names keys and parameters, never a value. */
  message: string;
  /** From 1, in the text `source` names, when the error has a position. */
  line?: number;
  column?: number;
  /** The parameter a fill error names, to find its key in the Values. */
  parameter?: string;
  /** A refused document's stable code and IDs. */
  code?: string;
  widget?: string;
  item?: string;
  trait?: string;
}

export type FillAnswer = { document: string } | { error: FillError };

/** A template parameter, as `Template::parameters` gives it. */
export interface Parameter {
  name: string;
  /** `text`, `optional_text`, `integer`, `optional_integer`, `boolean`,
   * `widget`, `widgets`, `structured` or `other`. */
  type: string;
  /** For `structured`: the member, such as `table.rows`. */
  member?: string;
  /** What the parameter takes, in words: "a text". */
  takes: string;
}

export type ParametersAnswer = { parameters: Parameter[] } | { error: FillError };

/**
 * A value of the overlay: JSON of its parameter's type (engine/src/overlay.rs):
 * a text, an integer, a boolean, an object or an array for a structured
 * value such as an instrument's traits, or `{ absent: true }` where the key
 * may be absent.
 */
export type OverlayValue = string | number | boolean | OverlayValue[] | { [key: string]: OverlayValue };

/** The values edited in the view, or written by a simulated host
 * (simulation.ts), by parameter, over the Values text. */
export type Overlay = Record<string, OverlayValue>;

/** An edit of a text entry, as the page applied it as the host. */
export interface EntryOutcome {
  widget: string;
  /** The overlay with the edit applied; unchanged when refused. */
  overlay: Overlay;
  /** The document filled again at the new revision, as encode wrote it. */
  document: string;
  /** The parameter the entry's value names, when applied. */
  parameter?: string;
  /** Whether an insert was cut to fit the entry's maximum length. */
  clipped?: boolean;
  /** Why the intent did not apply; the screen is answered unchanged. */
  refused?: { code: string };
}

export type EntryAnswer = { entry: EntryOutcome } | { error: FillError };

export type LinesAnswer = { lines: string } | { error: FillError };

interface Exports {
  memory: WebAssembly.Memory;
  playground_alloc(len: number): number;
  playground_free(ptr: number, len: number): void;
  playground_fill(ptr: number, len: number): number;
  playground_parameters(ptr: number, len: number): number;
  playground_entry(ptr: number, len: number): number;
  playground_lines(ptr: number, len: number): number;
  playground_answer(): number;
}

type Call = "playground_fill" | "playground_parameters" | "playground_entry" | "playground_lines";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
/** How the engine's answer begins when it holds a document. */
const DOCUMENT = '{"document":';

async function instantiate(module: WebAssembly.Module): Promise<Exports> {
  const instance = await WebAssembly.instantiate(module, {});
  return instance.exports as unknown as Exports;
}

export class Filler {
  readonly #module: WebAssembly.Module;
  #ready: Promise<Exports>;

  private constructor(module: WebAssembly.Module) {
    this.#module = module;
    this.#ready = instantiate(module);
  }

  /** Load the module from the site, the only place it is fetched from. */
  static async load(url: URL): Promise<Filler> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`fetching the page engine failed (${response.status})`);
    }
    const module = await WebAssembly.compile(await response.arrayBuffer());
    const filler = new Filler(module);
    await filler.#ready;
    return filler;
  }

  /**
   * Fill `template` with `values`, both TOML. The document comes back as
   * the text `manyui_json::encode` wrote: the engine's answer is exactly
   * `{"document":` + that text + `}`.
   */
  async fill(
    template: string,
    values: string,
    { overlay = {}, revision }: { overlay?: Overlay; revision?: number } = {},
  ): Promise<FillAnswer> {
    const request = revision === undefined ? { template, values, overlay } : { template, values, overlay, revision };
    const text = await this.#run("playground_fill", request);
    if (text === null) {
      return stopped();
    }
    if (text.startsWith(DOCUMENT) && text.endsWith("}")) {
      return { document: text.slice(DOCUMENT.length, -1) };
    }
    return { error: errorOf(text) };
  }

  /** The template's parameters, sorted by name. */
  async parameters(template: string): Promise<ParametersAnswer> {
    const text = await this.#run("playground_parameters", { template });
    if (text === null) {
      return stopped();
    }
    try {
      const answer: unknown = JSON.parse(text);
      if (isObject(answer) && Array.isArray(answer.parameters)) {
        return { parameters: answer.parameters as Parameter[] };
      }
    } catch {
      // Below.
    }
    return { error: errorOf(text) };
  }

  /**
   * Apply an entry intent as the host (PG-03): checked against `document`,
   * the document shown, applied to the overlay, and answered with the
   * document filled again at `revision`, a new one.
   */
  async entry(request: {
    template: string;
    values: string;
    overlay: Overlay;
    revision: number;
    document: string;
    intent: unknown;
  }): Promise<EntryAnswer> {
    const text = await this.#run("playground_entry", request);
    if (text === null) {
      return stopped();
    }
    try {
      const answer: unknown = JSON.parse(text);
      if (isObject(answer) && typeof answer.document_text === "string" && isObject(answer.overlay)) {
        const outcome = answer as unknown as Omit<EntryOutcome, "document"> & { document_text: string };
        return {
          entry: {
            widget: outcome.widget,
            overlay: outcome.overlay,
            document: outcome.document_text,
            parameter: outcome.parameter,
            clipped: outcome.clipped,
            refused: outcome.refused,
          },
        };
      }
    } catch {
      // Below.
    }
    return { error: errorOf(text) };
  }

  /** A document drawn as `manyui-cli` writes it (PG-23): in logical order
   * with its isolates, or in visual order. */
  async lines(document: string, terminalBidi: boolean): Promise<LinesAnswer> {
    const text = await this.#run("playground_lines", { document, terminal_bidi: terminalBidi });
    if (text === null) {
      return stopped();
    }
    try {
      const answer: unknown = JSON.parse(text);
      if (isObject(answer) && typeof answer.lines === "string") {
        return { lines: answer.lines };
      }
    } catch {
      // Below.
    }
    return { error: errorOf(text) };
  }

  /** Call the module; null if it trapped, in which case a new instance is
   * made from the same compiled module for the next call. */
  async #run(name: Call, request: object): Promise<string | null> {
    const exports = await this.#ready;
    try {
      const bytes = encoder.encode(JSON.stringify(request));
      const ptr = exports.playground_alloc(bytes.length) >>> 0;
      new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
      const length = exports[name](ptr, bytes.length) >>> 0;
      const at = exports.playground_answer() >>> 0;
      // The memory may have grown during the call: its buffer is read again.
      return decoder.decode(new Uint8Array(exports.memory.buffer, at, length));
    } catch (error) {
      if (!(error instanceof WebAssembly.RuntimeError)) {
        throw error;
      }
      // A panic aborts (panic = "abort"): the instance is left unusable.
      this.#ready = instantiate(this.#module);
      return null;
    }
  }
}

function stopped(): { error: FillError } {
  return {
    error: { source: "engine", message: "the page engine stopped on this source, and was started again" },
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The error of an answer that holds no document. */
function errorOf(text: string): FillError {
  try {
    const answer: unknown = JSON.parse(text);
    if (isObject(answer) && isObject(answer.error) && typeof answer.error.message === "string") {
      return answer.error as unknown as FillError;
    }
  } catch {
    // Below.
  }
  return { source: "engine", message: "the page engine gave an answer of another shape" };
}
