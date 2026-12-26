/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

export class Editor {
  textarea;
  #gutter;
  #lines = 0;
  constructor(textarea, gutter) {
    this.textarea = textarea;
    this.#gutter = gutter;
    textarea.addEventListener("input", () => this.#number());
    textarea.addEventListener("scroll", () => this.#follow());
    new ResizeObserver(() => this.#follow()).observe(textarea);
    this.#number();
  }
  get value() {
    return this.textarea.value;
  }
  set value(text) {
    this.textarea.value = text;
    this.textarea.setSelectionRange(0, 0);
    this.textarea.scrollTop = 0;
    this.textarea.scrollLeft = 0;
    this.#number();
    this.#follow();
  }
  goTo(line, column) {
    const text = this.textarea.value;
    let offset = 0;
    for (let at = 1;at < line; at++) {
      const next = text.indexOf(`
`, offset);
      if (next < 0) {
        offset = text.length;
        break;
      }
      offset = next + 1;
    }
    for (let at = 1;at < column && offset < text.length && text[offset] !== `
`; at++) {
      const point = text.codePointAt(offset) ?? 0;
      offset += point > 65535 ? 2 : 1;
    }
    this.placeAt(offset);
  }
  goToKey(name) {
    const text = this.textarea.value;
    const key = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const spelled = `(?:${key}|"${key}"|'${key}')`;
    const pattern = new RegExp(`^([ \\t]*)(?:${spelled}[ \\t]*[=.]|\\[\\[?[ \\t]*${spelled}[ \\t]*[\\].])`, "m");
    const match = pattern.exec(text);
    if (!match) {
      this.placeAt(text.length);
      return false;
    }
    this.placeAt(match.index + (match[1]?.length ?? 0));
    return true;
  }
  placeAt(offset) {
    const text = this.textarea.value;
    offset = Math.max(0, Math.min(offset, text.length));
    this.textarea.focus();
    this.textarea.setSelectionRange(offset, offset);
    let line = 1;
    for (let at = text.indexOf(`
`);at >= 0 && at < offset; at = text.indexOf(`
`, at + 1)) {
      line++;
    }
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
  #number() {
    let lines = 1;
    const text = this.textarea.value;
    for (let at = text.indexOf(`
`);at >= 0; at = text.indexOf(`
`, at + 1)) {
      lines++;
    }
    if (lines === this.#lines) {
      return;
    }
    this.#lines = lines;
    const numbers = [];
    for (let n = 1;n <= lines; n++) {
      numbers.push(String(n));
    }
    this.#gutter.textContent = numbers.join(`
`);
  }
  #follow() {
    this.#gutter.scrollTop = this.textarea.scrollTop;
  }
}
