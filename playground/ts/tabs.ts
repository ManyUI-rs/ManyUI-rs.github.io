/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// ARIA tabs (PG-35): a tab list whose tabs control one panel each. One tab
// is in the tab order at a time (roving tabindex); Left and Right move
// between tabs and select them, Home and End go to the first and last,
// and a click selects.

export class Tabs {
  readonly #tabs: HTMLElement[];
  readonly #onSelect: (id: string) => void;
  #selected = "";

  /** `onSelect(id)` runs when a tab is selected, with the tab's ID. */
  constructor(list: HTMLElement, onSelect: (id: string) => void = () => {}) {
    this.#tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'));
    this.#onSelect = onSelect;
    if (this.#tabs.length === 0) {
      throw new Error("playground: a tab list without tabs");
    }
    for (const tab of this.#tabs) {
      tab.addEventListener("click", () => this.select(tab.id));
    }
    list.addEventListener("keydown", (event) => this.#key(event));
    // The tab the page marks selected, without `onSelect`: the caller is
    // still being set up.
    const first = this.#tabs.find((tab) => tab.getAttribute("aria-selected") === "true") ?? this.#tabs[0]!;
    this.#selected = first.id;
    this.#show(first);
  }

  /** The selected tab's ID. */
  get selected(): string {
    return this.#selected;
  }

  /** Select the tab with this ID and show its panel; focus it if asked. */
  select(id: string, focus = false): void {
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

  /** Mark `chosen` selected, in the tab order, and show its panel only. */
  #show(chosen: HTMLElement): void {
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

  #key(event: KeyboardEvent): void {
    const at = this.#tabs.findIndex((tab) => tab === event.target);
    if (at < 0 || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const last = this.#tabs.length - 1;
    let next: number;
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
    this.select(this.#tabs[next]!.id, true);
  }
}
