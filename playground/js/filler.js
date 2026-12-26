/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */
const encoder = new TextEncoder;
const decoder = new TextDecoder("utf-8", { fatal: true });
const DOCUMENT = '{"document":';
async function instantiate(module) {
  const instance = await WebAssembly.instantiate(module, {});
  return instance.exports;
}

export class Filler {
  #module;
  #ready;
  constructor(module) {
    this.#module = module;
    this.#ready = instantiate(module);
  }
  static async load(url) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`fetching the page engine failed (${response.status})`);
    }
    const module = await WebAssembly.compile(await response.arrayBuffer());
    const filler = new Filler(module);
    await filler.#ready;
    return filler;
  }
  async fill(template, values, { overlay = {}, revision } = {}) {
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
  async parameters(template) {
    const text = await this.#run("playground_parameters", { template });
    if (text === null) {
      return stopped();
    }
    try {
      const answer = JSON.parse(text);
      if (isObject(answer) && Array.isArray(answer.parameters)) {
        return { parameters: answer.parameters };
      }
    } catch {}
    return { error: errorOf(text) };
  }
  async entry(request) {
    const text = await this.#run("playground_entry", request);
    if (text === null) {
      return stopped();
    }
    try {
      const answer = JSON.parse(text);
      if (isObject(answer) && typeof answer.document_text === "string" && isObject(answer.overlay)) {
        const outcome = answer;
        return {
          entry: {
            widget: outcome.widget,
            overlay: outcome.overlay,
            document: outcome.document_text,
            parameter: outcome.parameter,
            clipped: outcome.clipped,
            refused: outcome.refused
          }
        };
      }
    } catch {}
    return { error: errorOf(text) };
  }
  async lines(document, terminalBidi) {
    const text = await this.#run("playground_lines", { document, terminal_bidi: terminalBidi });
    if (text === null) {
      return stopped();
    }
    try {
      const answer = JSON.parse(text);
      if (isObject(answer) && typeof answer.lines === "string") {
        return { lines: answer.lines };
      }
    } catch {}
    return { error: errorOf(text) };
  }
  async#run(name, request) {
    const exports = await this.#ready;
    try {
      const bytes = encoder.encode(JSON.stringify(request));
      const ptr = exports.playground_alloc(bytes.length) >>> 0;
      new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
      const length = exports[name](ptr, bytes.length) >>> 0;
      const at = exports.playground_answer() >>> 0;
      return decoder.decode(new Uint8Array(exports.memory.buffer, at, length));
    } catch (error) {
      if (!(error instanceof WebAssembly.RuntimeError)) {
        throw error;
      }
      this.#ready = instantiate(this.#module);
      return null;
    }
  }
}
function stopped() {
  return {
    error: { source: "engine", message: "the page engine stopped on this source, and was started again" }
  };
}
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function errorOf(text) {
  try {
    const answer = JSON.parse(text);
    if (isObject(answer) && isObject(answer.error) && typeof answer.error.message === "string") {
      return answer.error;
    }
  } catch {}
  return { source: "engine", message: "the page engine gave an answer of another shape" };
}
