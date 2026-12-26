/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// The page engine's loader (engine/, MUI-067): the template filler,
// manyui-template and manyui-json compiled to WebAssembly. The module
// imports nothing; JSON goes in and out of its memory, as with web's
// module: a buffer from `playground_alloc`, filled with the request, given
// to `playground_fill` or `playground_parameters`, which answer its
// length, read at `playground_answer`.

/** Why the source did not give a document. */
export interface FillError {
  /**
   * Where: `template` (loading it), `values` (reading them), `fill`
   * (filling the template with them), `document` (writing the result),
   * `request` (the page's request), or `engine` (the module stopped).
   */
  source: "template" | "values" | "fill" | "document" | "request" | "engine";
  /** The error's text, which names keys and parameters, never a value. */
  message: string;
  /** From 1, in the text `source` names, when the error has a position. */
  line?: number;
  column?: number;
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

interface Exports {
  memory: WebAssembly.Memory;
  playground_alloc(len: number): number;
  playground_free(ptr: number, len: number): void;
  playground_fill(ptr: number, len: number): number;
  playground_parameters(ptr: number, len: number): number;
  playground_answer(): number;
}

type Call = "playground_fill" | "playground_parameters";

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
  async fill(template: string, values: string, revision?: number): Promise<FillAnswer> {
    const request = revision === undefined ? { template, values } : { template, values, revision };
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
