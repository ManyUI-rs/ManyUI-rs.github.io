/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */
const KEEP = 100;

export class IntentsPane {
  #list;
  #empty;
  #types = new Map;
  constructor(list, empty) {
    this.#list = list;
    this.#empty = empty;
  }
  document(document) {
    this.#types = widgetTypes(document);
  }
  add(event) {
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
    return (text) => {
      note.textContent = text;
      note.hidden = text === "";
    };
  }
  note(text) {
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
  clear() {
    this.#list.replaceChildren();
    this.#empty.hidden = false;
  }
  #redacted(event) {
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
        note: `A secret entry: only the count of characters is shown (${count}).`
      };
    }
    return { event, note: "Sent to the page, acting as the host…" };
  }
}
function widgetTypes(document) {
  const types = new Map;
  const visit = (widget) => {
    if (typeof widget !== "object" || widget === null) {
      return;
    }
    const { id, type, children } = widget;
    if (typeof id === "string" && typeof type === "string") {
      types.set(id, type);
    }
    if (Array.isArray(children)) {
      children.forEach(visit);
    }
  };
  if (typeof document === "object" && document !== null) {
    const { root, footer } = document;
    visit(root);
    if (Array.isArray(footer)) {
      footer.forEach(visit);
    }
  }
  return types;
}
