/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */
function parseGrid(value) {
  const match = /^(\d+)x(\d+)$/.exec(value);
  return match ? { columns: Number(match[1]), rows: Number(match[2]) } : null;
}
const FIT = "fit";
export function fitGrid(width, cell) {
  if (!(width > 0) || !(cell.width > 0) || !(cell.height > 0)) {
    return null;
  }
  const columns = Math.max(1, Math.floor(width / cell.width));
  const rows = Math.max(24, Math.floor(width * 24 / 80 / cell.width));
  return { columns, rows };
}

export class TerminalView {
  #package;
  #host;
  #at;
  #terminal = null;
  #loading = null;
  #document = null;
  #grid = { columns: 80, rows: 24 };
  #leaving = false;
  #fitFrame = 0;
  constructor(terminalPackage, host, elements) {
    this.#package = terminalPackage;
    this.#host = host;
    this.#at = elements;
    this.#grid = parseGrid(elements.size.value) ?? this.#grid;
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    elements.host.dataset.scheme = dark ? "dark" : "light";
    for (const input of elements.panel.querySelectorAll('input[name="terminal-scheme"]')) {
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
    elements.host.addEventListener("keydown", (event) => {
      if (event.key === "Tab" && this.#leaving) {
        this.#leaving = false;
        event.stopPropagation();
        return;
      }
      this.#leaving = event.key === "Escape";
    }, { capture: true });
    elements.host.addEventListener("keydown", () => this.#mirror());
  }
  #regrid(grid) {
    this.#grid = grid;
    if (this.#terminal) {
      this.#clearError();
      this.#terminal.grid(grid);
      this.#mirror();
    }
  }
  #fitted() {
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
    const option = this.#at.size.querySelector(`option[value="${FIT}"]`);
    if (grid && option) {
      option.textContent = `Fit the column: ${grid.columns} × ${grid.rows}`;
    }
    return grid;
  }
  draw(document) {
    this.#document = document;
    if (this.#terminal) {
      this.#render(this.#terminal, document);
      return;
    }
    this.#load().then((terminal) => {
      if (terminal && this.#document === document) {
        this.#render(terminal, document);
      }
    });
  }
  #load() {
    if (this.#terminal) {
      return Promise.resolve(this.#terminal);
    }
    if (!this.#loading) {
      const status = this.#at.status;
      status.textContent = "Loading the web terminal: the webterminal component and its module, fetched once…";
      status.hidden = false;
      this.#loading = this.#mount().then((terminal) => {
        this.#terminal = terminal;
        status.textContent = "";
        status.hidden = true;
        return terminal;
      }, (error) => {
        this.#loading = null;
        status.textContent = `The web terminal could not be loaded: ${error instanceof Error ? error.message : String(error)}. The other views still work.`;
        status.hidden = false;
        this.#host.say("The web terminal could not be loaded.");
        return null;
      });
    }
    return this.#loading;
  }
  async#mount() {
    const { directory, module } = this.#package;
    await stylesheet(new URL("manyui-webterminal.css", directory));
    const engine = await import(new URL("engine.js", directory).href);
    const component = await import(new URL("terminal.js", directory).href);
    const manyui = await engine.init(new URL(module, directory));
    if (this.#at.size.value === FIT) {
      this.#grid = this.#fitted() ?? this.#grid;
    }
    return component.mount(this.#at.host, {
      manyui,
      grid: this.#grid,
      onIntent: (event) => this.#host.onIntent(event),
      onOutcome: (outcome) => this.#host.onNote(outcome === "cancel" ? "Web terminal: Escape (Outcome::Cancel), which the host handles: the person leaves this screen without choosing. It is no manyui-intent/1 event." : "Web terminal: Ctrl+C (Outcome::Interrupt), which the host handles. It is no manyui-intent/1 event."),
      onError: (refusal) => this.#refused(refusal)
    });
  }
  #render(terminal, document) {
    this.#clearError();
    terminal.render(document);
    this.#mirror();
  }
  #clearError() {
    this.#at.error.hidden = true;
    this.#at.error.textContent = "";
  }
  #refused(refusal) {
    const where = refusal.widget ? `, widget \`${refusal.widget}\`` : "";
    const text = refusal.code === "area-too-small" || refusal.code === "focused-choice-too-wide" ? `Web terminal: the screen does not fit in ${this.#grid.columns} × ${this.#grid.rows} cells (${refusal.code}${where}); choose a larger grid.` : `Web terminal: the document is refused (${refusal.code}${where}), and nothing is drawn, as in the TUI.`;
    this.#at.error.textContent = text;
    this.#at.error.hidden = false;
    this.#host.say(text);
  }
  #mirror() {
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
function stylesheet(url) {
  const present = document.querySelector(`link[rel="stylesheet"][href="${url.href}"]`);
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
