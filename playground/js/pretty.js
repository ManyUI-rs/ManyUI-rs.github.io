/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */
export function pretty(json, indent = "  ") {
  const out = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  const newline = () => out.push(`
`, indent.repeat(depth));
  for (let at = 0;at < json.length; at++) {
    const char = json[at];
    if (inString) {
      out.push(char);
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    switch (char) {
      case '"':
        inString = true;
        out.push(char);
        break;
      case "{":
      case "[": {
        const close = char === "{" ? "}" : "]";
        let next = at + 1;
        while (next < json.length && isSpace(json[next]))
          next++;
        if (json[next] === close) {
          out.push(char, close);
          at = next;
          break;
        }
        depth++;
        out.push(char);
        newline();
        break;
      }
      case "}":
      case "]":
        depth = Math.max(0, depth - 1);
        newline();
        out.push(char);
        break;
      case ",":
        out.push(char);
        newline();
        break;
      case ":":
        out.push(": ");
        break;
      default:
        if (!isSpace(char))
          out.push(char);
    }
  }
  return out.join("");
}
function isSpace(char) {
  return char === " " || char === `
` || char === "\r" || char === "\t";
}
