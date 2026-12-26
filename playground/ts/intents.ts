/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// The intents pane (PG-03): each `manyui-intent/1` event the view gives,
// as JSON, newest first, the Web, Web terminal and Raster views alike; and,
// in words, what the raster and terminal views give that is no event (OK's
// confirm, Back's or Escape's cancel), which a host handles itself. Nothing
// is executed: the page shows what a host would receive. Only the edits of
// text entries are acted on, by the page acting as the host (main.ts), and
// their note says what it did.
//
// Secret entries (PG-13, MUI-047): neither the web component, the
// webterminal component nor the raster view makes a secret entry editable
// (the raster module also drops an edit naming anything but a text entry),
// so no event carries its characters. Should one ever name a secret entry,
// its text is replaced by its count before it is shown, and the text
// itself is dropped.

import type { Event as Intent } from "../vendor/web/engine.js";

/** The most events kept; older ones are removed. */
const KEEP = 100;

export class IntentsPane {
  readonly #list: HTMLElement;
  readonly #empty: HTMLElement;
  /** Widget types by ID, of the document drawn. */
  #types = new Map<string, string>();

  constructor(list: HTMLElement, empty: HTMLElement) {
    this.#list = list;
    this.#empty = empty;
  }

  /** The document drawn, whose widgets the events name. */
  document(document: unknown): void {
    this.#types = widgetTypes(document);
  }

  /** Show an event; the function returned replaces its note. */
  add(event: Intent): (note: string) => void {
    const item = document.createElement("li");
    const shown = this.#redacted(event);
    const code = document.createElement("pre");
    code.textContent = JSON.stringify(shown.event, null, 2);
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = shown.note;
    note.hidden = shown.note === "";
    item.append(code, note);
    this.#list.prepend(item);
    while (this.#list.childElementCount > KEEP) {
      this.#list.lastElementChild?.remove();
    }
    this.#empty.hidden = true;
    return (text: string) => {
      note.textContent = text;
      note.hidden = text === "";
    };
  }

  /** Show what a view gave that is no manyui-intent/1 event, such as the
   * raster view's OK or Back, or the web terminal's Escape, which a host
   * handles itself. */
  note(text: string): void {
    const item = document.createElement("li");
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = text;
    item.append(note);
    this.#list.prepend(item);
    while (this.#list.childElementCount > KEEP) {
      this.#list.lastElementChild?.remove();
    }
    this.#empty.hidden = true;
  }

  clear(): void {
    this.#list.replaceChildren();
    this.#empty.hidden = false;
  }

  /** The event as shown, and a note on it. */
  #redacted(event: Intent): { event: unknown; note: string } {
    if (event.type !== "entry") {
      return { event, note: "" };
    }
    const type = this.#types.get(event.widget);
    if (type === "secret_entry") {
      const edit = event.edit;
      const count = typeof edit === "object" && "insert" in edit ? Array.from(edit.insert).length : 0;
      const hidden = typeof edit === "object" && "insert" in edit ? { insert: `<${count} hidden>` } : edit;
      return {
        event: { ...event, edit: hidden },
        note: `A secret entry: only the count of characters is shown (${count}).`,
      };
    }
    return { event, note: "Sent to the page, acting as the host…" };
  }
}

/** The type of every widget of a `manyui-document/1` document, by ID. */
function widgetTypes(document: unknown): Map<string, string> {
  const types = new Map<string, string>();
  const visit = (widget: unknown) => {
    if (typeof widget !== "object" || widget === null) {
      return;
    }
    const { id, type, children } = widget as { id?: unknown; type?: unknown; children?: unknown };
    if (typeof id === "string" && typeof type === "string") {
      types.set(id, type);
    }
    if (Array.isArray(children)) {
      children.forEach(visit);
    }
  };
  if (typeof document === "object" && document !== null) {
    const { root, footer } = document as { root?: unknown; footer?: unknown };
    visit(root);
    if (Array.isArray(footer)) {
      footer.forEach(visit);
    }
  }
  return types;
}
