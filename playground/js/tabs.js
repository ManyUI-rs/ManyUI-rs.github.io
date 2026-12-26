/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

export class Tabs {
  #tabs;
  #onSelect;
  #selected = "";
  constructor(list, onSelect = () => {}) {
    this.#tabs = Array.from(list.querySelectorAll('[role="tab"]'));
    this.#onSelect = onSelect;
    if (this.#tabs.length === 0) {
      throw new Error("playground: a tab list without tabs");
    }
    for (const tab of this.#tabs) {
      tab.addEventListener("click", () => this.select(tab.id));
    }
    list.addEventListener("keydown", (event) => this.#key(event));
    const first = this.#tabs.find((tab) => tab.getAttribute("aria-selected") === "true") ?? this.#tabs[0];
    this.#selected = first.id;
    this.#show(first);
  }
  get selected() {
    return this.#selected;
  }
  select(id, focus = false) {
    const chosen = this.#tabs.find((tab) => tab.id === id);
    if (!chosen) {
      return;
    }
    this.#show(chosen);
    if (focus) {
      chosen.focus();
    }
    const changed = this.#selected !== id;
    this.#selected = id;
    if (changed) {
      this.#onSelect(id);
    }
  }
  #show(chosen) {
    for (const tab of this.#tabs) {
      const on = tab === chosen;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(tab.getAttribute("aria-controls") ?? "");
      if (panel) {
        panel.hidden = !on;
      }
    }
  }
  #key(event) {
    const at = this.#tabs.findIndex((tab) => tab === event.target);
    if (at < 0 || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const last = this.#tabs.length - 1;
    let next;
    switch (event.key) {
      case "ArrowRight":
        next = at === last ? 0 : at + 1;
        break;
      case "ArrowLeft":
        next = at === 0 ? last : at - 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.select(this.#tabs[next].id, true);
  }
}
