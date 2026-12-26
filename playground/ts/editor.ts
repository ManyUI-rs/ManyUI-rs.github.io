/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// A plain text area with line numbers (PG-34): the numbers are a gutter
// beside it, hidden from assistive technology, scrolled with it. Lines do
// not wrap, so that each number stays beside its line. Tab keeps its
// usual meaning and moves the focus on: the editor never traps the
// keyboard (PG-35).

export class Editor {
  readonly textarea: HTMLTextAreaElement;
  readonly #gutter: HTMLElement;
  #lines = 0;

  constructor(textarea: HTMLTextAreaElement, gutter: HTMLElement) {
    this.textarea = textarea;
    this.#gutter = gutter;
    textarea.addEventListener("input", () => this.#number());
    textarea.addEventListener("scroll", () => this.#follow());
    // A resized text area may scroll differently.
    new ResizeObserver(() => this.#follow()).observe(textarea);
    this.#number();
  }

  get value(): string {
    return this.textarea.value;
  }

  /** Replace the text, as loading an example does; the caret to the start. */
  set value(text: string) {
    this.textarea.value = text;
    this.textarea.setSelectionRange(0, 0);
    this.textarea.scrollTop = 0;
    this.textarea.scrollLeft = 0;
    this.#number();
    this.#follow();
  }

  /**
   * Put the caret at `line` and `column`, from 1, as the template crate
   * counts them: lines by line feeds, columns in Unicode scalar values (a
   * character outside the BMP is two UTF-16 units here). A position past
   * the end of its line or of the text goes to that end.
   */
  goTo(line: number, column: number): void {
    const text = this.textarea.value;
    let offset = 0;
    for (let at = 1; at < line; at++) {
      const next = text.indexOf("\n", offset);
      if (next < 0) {
        offset = text.length;
        break;
      }
      offset = next + 1;
    }
    for (let at = 1; at < column && offset < text.length && text[offset] !== "\n"; at++) {
      const point = text.codePointAt(offset) ?? 0;
      offset += point > 0xffff ? 2 : 1;
    }
    this.textarea.focus();
    this.textarea.setSelectionRange(offset, offset);
    const height = parseFloat(getComputedStyle(this.textarea).lineHeight);
    if (Number.isFinite(height) && height > 0) {
      const top = (line - 1) * height;
      const view = this.textarea.clientHeight;
      if (top < this.textarea.scrollTop || top + height > this.textarea.scrollTop + view) {
        this.textarea.scrollTop = Math.max(0, top - view / 2);
      }
    }
    this.#follow();
  }

  /** Number the lines, when their count changed. */
  #number(): void {
    let lines = 1;
    const text = this.textarea.value;
    for (let at = text.indexOf("\n"); at >= 0; at = text.indexOf("\n", at + 1)) {
      lines++;
    }
    if (lines === this.#lines) {
      return;
    }
    this.#lines = lines;
    const numbers: string[] = [];
    for (let n = 1; n <= lines; n++) {
      numbers.push(String(n));
    }
    this.#gutter.textContent = numbers.join("\n");
  }

  /** Scroll the gutter with the text. */
  #follow(): void {
    this.#gutter.scrollTop = this.textarea.scrollTop;
  }
}
