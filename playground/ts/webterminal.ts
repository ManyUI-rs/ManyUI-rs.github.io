/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// The Web terminal view (MUI-067, step 4c): the document drawn by the
// `webterminal` component, which runs manyui-tui over a cell buffer in
// WebAssembly, so that it is also the TUI's view (MUI-035).
//
// Its package (vendor/webterminal/) is loaded only when the tab is first
// opened (PG-32): the stylesheet, then the component's modules, imported
// by URL so that the page code does not depend on them until then, then
// its module. The grid is fixed: by default as many cells as fit the
// view's column (`fitGrid`), measured in the terminal's font and fitted
// again when the column's width changes, or a preset such as a terminal's
// 80 x 24, scrolled when wider than the column. The keys the person
// presses while the view has the focus go to the terminal, decoded as the
// TUI decodes them. What the component gives is
// the manyui-intent/1 event a host would receive: the page shows it, and
// hosts text entry edits as for the Web and Raster views (PG-03).
// Escape and Ctrl+C are outcomes a host handles itself, shown in words.
//
// Secret entries (PG-13, MUI-047): the component never focuses one and
// sends no edit for it, so their characters never reach the page.

import type { Event as Intent } from "../vendor/web/engine.js";

/** A grid, in cells. */
export interface Grid {
  columns: number;
  rows: number;
}

/** Why the component refused a document or a size: a code and IDs. */
interface Refusal {
  code: string;
  widget?: string;
  item?: string;
}

/** What the page uses of vendor/webterminal/terminal.js. */
interface Terminal {
  render(document: string): boolean;
  grid(size: Grid | null): void;
  size(): Grid;
  focusedEntry(): string | null;
  unmount(): void;
}

interface TerminalModule {
  mount(
    element: HTMLElement,
    options: {
      manyui: unknown;
      onIntent?: (event: Intent) => void;
      onOutcome?: (outcome: "cancel" | "interrupt") => void;
      onError?: (refusal: Refusal) => void;
      grid?: Grid;
    },
  ): Terminal;
}

/** What the page uses of vendor/webterminal/engine.js. */
interface EngineModule {
  init(source: URL): Promise<unknown>;
}

/** Where the package is, and its module's name (main.ts). */
export interface TerminalPackage {
  /** The package's directory, ending with a slash. */
  directory: URL;
  /** Its .wasm, named by the revisions it was built from. */
  module: string;
}

/** What the view needs of the page. */
export interface TerminalHost {
  /** Every manyui-intent/1 event, as from the Web view. */
  onIntent(event: Intent): void;
  /** An outcome a host handles itself (cancel, interrupt), in words. */
  onNote(text: string): void;
  /** Announce a change once, politely. */
  say(text: string): void;
}

export interface TerminalElements {
  panel: HTMLElement;
  host: HTMLElement;
  status: HTMLElement;
  error: HTMLElement;
  size: HTMLSelectElement;
}

/** The grid sizes offered (PG-04), as the size control's values say them;
 * null for "fit", which `fitGrid` computes. */
function parseGrid(value: string): Grid | null {
  const match = /^(\d+)x(\d+)$/.exec(value);
  return match ? { columns: Number(match[1]), rows: Number(match[2]) } : null;
}

/** The size control's value for the grid that fits the column. */
const FIT = "fit";

/**
 * The grid that fits `width` CSS pixels, for cells of `cell` CSS pixels:
 * as many whole columns as fit, and the rows that keep an 80 x 24 grid's
 * shape at that width (its height 24/80 of its width in cells), never
 * fewer than 24; null when nothing is laid out (a hidden tab) or the font
 * is not measured yet.
 */
export function fitGrid(width: number, cell: { width: number; height: number }): Grid | null {
  if (!(width > 0) || !(cell.width > 0) || !(cell.height > 0)) {
    return null;
  }
  const columns = Math.max(1, Math.floor(width / cell.width));
  const rows = Math.max(24, Math.floor((width * 24) / 80 / cell.width));
  return { columns, rows };
}

export class TerminalView {
  readonly #package: TerminalPackage;
  readonly #host: TerminalHost;
  readonly #at: TerminalElements;
  #terminal: Terminal | null = null;
  #loading: Promise<Terminal | null> | null = null;
  /** The last good document, and the one drawn. */
  #document: string | null = null;
  #grid: Grid = { columns: 80, rows: 24 };
  /** Escape was the last key: the next Tab leaves the view. */
  #leaving = false;
  /** A fit waiting for the next frame, after the column's size changed. */
  #fitFrame = 0;

  constructor(terminalPackage: TerminalPackage, host: TerminalHost, elements: TerminalElements) {
    this.#package = terminalPackage;
    this.#host = host;
    this.#at = elements;
    this.#grid = parseGrid(elements.size.value) ?? this.#grid;
    // The scheme follows the page's (PG-05), and can be switched.
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    elements.host.dataset.scheme = dark ? "dark" : "light";
    for (const input of elements.panel.querySelectorAll<HTMLInputElement>('input[name="terminal-scheme"]')) {
      input.checked = input.value === elements.host.dataset.scheme;
      input.addEventListener("change", () => {
        if (input.checked && (input.value === "light" || input.value === "dark")) {
          elements.host.dataset.scheme = input.value;
        }
      });
    }
    elements.size.addEventListener("change", () => {
      const grid = elements.size.value === FIT ? this.#fitted() : parseGrid(elements.size.value);
      if (grid) {
        this.#regrid(grid);
      }
    });
    // Fit again when the column's width changes (the window, the page's
    // layout, the tab shown), in the next frame, never within the
    // observation, since a new grid changes the size observed.
    const column = elements.host.parentElement;
    if (column) {
      new ResizeObserver(() => {
        cancelAnimationFrame(this.#fitFrame);
        this.#fitFrame = requestAnimationFrame(() => {
          this.#fitFrame = 0;
          if (elements.size.value !== FIT) {
            return;
          }
          const grid = this.#fitted();
          if (grid && (grid.columns !== this.#grid.columns || grid.rows !== this.#grid.rows)) {
            this.#regrid(grid);
          }
        });
      }).observe(column);
    }
    // Before the component's own listener, on the terminal inside: Escape
    // then Tab lets the browser move the focus out of the view, so that
    // the keyboard is never trapped (PG-35).
    elements.host.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Tab" && this.#leaving) {
          this.#leaving = false;
          event.stopPropagation();
          return;
        }
        this.#leaving = event.key === "Escape";
      },
      { capture: true },
    );
    // After it: what the component now focuses, for the page and its test.
    elements.host.addEventListener("keydown", () => this.#mirror());
  }

  /** Draw at `grid`, once the terminal is there. */
  #regrid(grid: Grid): void {
    this.#grid = grid;
    if (this.#terminal) {
      this.#clearError();
      this.#terminal.grid(grid);
      this.#mirror();
    }
  }

  /**
   * The grid that fits the view's column, from one cell measured in the
   * terminal's font, as the component measures it: a probe of its class,
   * placed in the host for the host's font and removed at once. Null
   * before the package's stylesheet applies or while the tab is hidden.
   */
  #fitted(): Grid | null {
    const host = this.#at.host;
    const column = host.parentElement;
    if (!column || !document.querySelector('link[rel="stylesheet"][href$="/manyui-webterminal.css"]')) {
      return null;
    }
    const probe = document.createElement("span");
    probe.className = "manyui-terminal-probe";
    probe.setAttribute("aria-hidden", "true");
    probe.textContent = "M".repeat(10);
    host.append(probe);
    const box = probe.getBoundingClientRect();
    probe.remove();
    const grid = fitGrid(column.clientWidth, { width: box.width / 10, height: box.height });
    const option = this.#at.size.querySelector<HTMLOptionElement>(`option[value="${FIT}"]`);
    if (grid && option) {
      option.textContent = `Fit the column: ${grid.columns} × ${grid.rows}`;
    }
    return grid;
  }

  /** Draw a document, loading the package first if it is not yet. */
  draw(document: string): void {
    this.#document = document;
    if (this.#terminal) {
      // At once: each revision the host answers an edit with is drawn, in
      // order, so that a key held meanwhile is released (MUI-048).
      this.#render(this.#terminal, document);
      return;
    }
    void this.#load().then((terminal) => {
      if (terminal && this.#document === document) {
        this.#render(terminal, document);
      }
    });
  }

  /** The component, mounted once; null if the package could not be loaded. */
  #load(): Promise<Terminal | null> {
    if (this.#terminal) {
      return Promise.resolve(this.#terminal);
    }
    if (!this.#loading) {
      const status = this.#at.status;
      status.textContent = "Loading the web terminal: the webterminal component and its module, fetched once…";
      status.hidden = false;
      this.#loading = this.#mount().then(
        (terminal) => {
          this.#terminal = terminal;
          status.textContent = "";
          status.hidden = true;
          return terminal;
        },
        (error: unknown) => {
          // Shown, and tried again the next time the view draws.
          this.#loading = null;
          status.textContent = `The web terminal could not be loaded: ${
            error instanceof Error ? error.message : String(error)
          }. The other views still work.`;
          status.hidden = false;
          this.#host.say("The web terminal could not be loaded.");
          return null;
        },
      );
    }
    return this.#loading;
  }

  async #mount(): Promise<Terminal> {
    const { directory, module } = this.#package;
    // The stylesheet first: the grid is measured in the terminal's font.
    await stylesheet(new URL("manyui-webterminal.css", directory));
    // Imported by URL, from this origin only (PG-10).
    const engine = (await import(new URL("engine.js", directory).href)) as EngineModule;
    const component = (await import(new URL("terminal.js", directory).href)) as TerminalModule;
    const manyui = await engine.init(new URL(module, directory));
    // Measured now that the terminal's font applies.
    if (this.#at.size.value === FIT) {
      this.#grid = this.#fitted() ?? this.#grid;
    }
    return component.mount(this.#at.host, {
      manyui,
      grid: this.#grid,
      onIntent: (event) => this.#host.onIntent(event),
      onOutcome: (outcome) =>
        this.#host.onNote(
          outcome === "cancel"
            ? "Web terminal: Escape (Outcome::Cancel), which the host handles: the person leaves this screen without choosing. It is no manyui-intent/1 event."
            : "Web terminal: Ctrl+C (Outcome::Interrupt), which the host handles. It is no manyui-intent/1 event.",
        ),
      onError: (refusal) => this.#refused(refusal),
    });
  }

  #render(terminal: Terminal, document: string): void {
    this.#clearError();
    terminal.render(document);
    this.#mirror();
  }

  #clearError(): void {
    this.#at.error.hidden = true;
    this.#at.error.textContent = "";
  }

  /** A refusal of the document or of the grid: nothing partial is drawn
   * (MUI-010), so the view says why. */
  #refused(refusal: Refusal): void {
    const where = refusal.widget ? `, widget \`${refusal.widget}\`` : "";
    const text =
      refusal.code === "area-too-small" || refusal.code === "focused-choice-too-wide"
        ? `Web terminal: the screen does not fit in ${this.#grid.columns} × ${this.#grid.rows} cells (${refusal.code}${where}); choose a larger grid.`
        : `Web terminal: the document is refused (${refusal.code}${where}), and nothing is drawn, as in the TUI.`;
    this.#at.error.textContent = text;
    this.#at.error.hidden = false;
    this.#host.say(text);
  }

  /** The grid and the focused entry, as data of the view. */
  #mirror(): void {
    const host = this.#at.host;
    const terminal = this.#terminal;
    if (!terminal) {
      return;
    }
    const { columns, rows } = terminal.size();
    host.dataset.grid = `${columns}x${rows}`;
    host.dataset.entry = terminal.focusedEntry() ?? "";
  }
}

/** Add a stylesheet of this origin, once, and wait until it applies. */
function stylesheet(url: URL): Promise<void> {
  const present = document.querySelector<HTMLLinkElement>(`link[rel="stylesheet"][href="${url.href}"]`);
  if (present) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = url.href;
    link.addEventListener("load", () => resolve());
    link.addEventListener("error", () => {
      link.remove();
      reject(new Error(`fetching ${url.pathname.split("/").pop() ?? "the stylesheet"} failed`));
    });
    document.head.append(link);
  });
}
