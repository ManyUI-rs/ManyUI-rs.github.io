// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT
//
// The playground in headless Chromium (MUI-067, step 4a), for the build
// machine. It serves the repository as the site serves it, with no header
// of its own, so that the page's meta content security policy is the one
// in force (PG-10), opens /playground/ over the DevTools protocol, and
// checks, as a person would use it:
//
// - an example loads and checks;
// - typing into a text entry updates the value through the edited values
//   (the overlay), never the Values text, and Reset restores the value
//   (PG-03);
// - Share puts the source in the fragment, and the link opened in a fresh
//   page shows the same document, marked as shared (PG-06, PG-15);
// - a fragment that inflates beyond the bound is refused, quickly;
// - a secret entry's characters never appear in the intents pane, the
//   edited values or the shared link (PG-13);
// - the Line mode tab draws the document, the right-to-left example
//   included, in both orders (PG-23);
// - a Values error without a position puts the caret on its key;
// - the instruments example's tank, gauge and LED are drawn by the
//   anywidget-instruments library, not as their text, under the page's
//   policy, which allows no inline style (MUI-056);
// - no content security policy violation, and no exception.
//
// No dependency: node's http server, WebSocket and zlib. It needs the
// built page (scripts/build-playground.sh) and a Chromium:
//
//   nix-shell nix/shell.nix --run 'node tests/playground-check.mjs'
//
// CHROME names the browser (nix/shell.nix sets it). It prints one line a
// check and exits with 1 if any failed.

import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync, inflateRawSync } from "node:zlib";

const root = fileURLToPath(new URL("..", import.meta.url));
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8",
  ".toml": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** manyui-template's MAX_TEMPLATE_BYTES, as playground/ts/share.ts. */
const MAX_TEMPLATE_BYTES = 262_144;

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok || !detail ? "" : `: ${detail}`}`);
}

/** The repository, as GitHub Pages serves the site: a directory's
 * index.html, the file's type, nothing else. */
function serve() {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://x");
    let asked = decodeURIComponent(url.pathname);
    if (asked.endsWith("/")) asked += "index.html";
    const path = normalize(join(root, asked));
    if (!path.startsWith(root.endsWith(sep) ? root : root + sep)) {
      response.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(path);
      response.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

/** A shared link's fragment for a payload, as share.ts writes one. */
function fragment(payload) {
  return "share=" + deflateRawSync(payload).toString("base64url");
}

/** The payload share.ts compresses: version 1, the template's length, the
 * template, the values. */
function payload(templateBytes, valuesBytes) {
  const head = Buffer.alloc(5);
  head[0] = 1;
  head.writeUInt32LE(templateBytes.length, 1);
  return Buffer.concat([head, templateBytes, valuesBytes]);
}

async function browser(binary) {
  const profile = await mkdtemp(join(tmpdir(), "manyui-playground-"));
  const child = spawn(
    binary,
    [
      "--headless",
      "--no-sandbox",
      "--disable-gpu",
      "--window-size=1400,1000",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let port = null;
  for (let i = 0; i < 100 && !port; i++) {
    await sleep(100);
    port = await readFile(join(profile, "DevToolsActivePort"), "utf8")
      .then((text) => text.split("\n")[0])
      .catch(() => null);
  }
  if (!port) throw new Error("the browser did not start");
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve);
    socket.addEventListener("error", reject);
  });
  let id = 0;
  const waiting = new Map();
  const problems = [];
  socket.addEventListener("message", (message) => {
    const data = JSON.parse(message.data);
    if (data.method === "Runtime.exceptionThrown") {
      problems.push(`exception: ${data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text}`);
    }
    if (data.method === "Log.entryAdded" && /Content.Security.Policy|Refused to/i.test(data.params.entry.text)) {
      problems.push(`CSP: ${data.params.entry.text}`);
    }
    // main.ts warns once for each instrument drawn as its text.
    if (data.method === "Runtime.consoleAPICalled" && data.params.type === "warning") {
      const said = data.params.args.map((arg) => arg.value ?? "").join(" ");
      if (said.startsWith("manyui-web: instruments.")) problems.push(`instruments: ${said}`);
    }
    waiting.get(data.id)?.(data);
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      waiting.set(++id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  // Recorded in every page from its start, outside the page's policy.
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source:
      "window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));",
  });
  const close = async () => {
    socket.close();
    if (child.exitCode === null && child.signalCode === null) {
      const gone = new Promise((resolve) => child.once("exit", resolve));
      child.kill();
      await gone;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  return { send, problems, close };
}

async function main() {
  const binary = process.env.CHROME;
  if (!binary) {
    console.error("playground-check: set CHROME to a Chromium (nix-shell nix/shell.nix sets it)");
    process.exit(2);
  }
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/playground/`;
  const { send, problems, close } = await browser(binary);

  /** Evaluate in the page; promises are awaited, values returned. */
  const page = async (expression) => {
    const answer = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (answer.result?.exceptionDetails) {
      throw new Error(`${expression}: ${answer.result.exceptionDetails.exception?.description ?? answer.result.exceptionDetails.text}`);
    }
    return answer.result?.result?.value;
  };
  /** Wait until `expression` is truthy; false after `ms`. */
  const until = async (expression, ms = 10_000) => {
    for (let waited = 0; waited < ms; waited += 100) {
      if (await page(expression).catch(() => false)) return true;
      await sleep(100);
    }
    return false;
  };
  const READY = `document.getElementById("boot")?.hidden === true && /^No errors/.test(document.getElementById("check-status")?.textContent ?? "")`;
  const open = async (url) => {
    await send("Page.navigate", { url: "about:blank" });
    await sleep(100);
    await send("Page.navigate", { url });
  };
  const text = (id) => page(`document.getElementById(${JSON.stringify(id)})?.textContent ?? ""`);
  const click = (selector) => page(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; e.click(); return true; })()`);
  const openExample = (label) =>
    page(`(() => { const b = [...document.querySelectorAll("#examples button")].find((b) => b.textContent === ${JSON.stringify(label)}); if (!b) return false; b.click(); return true; })()`);
  const field = (index) => `document.querySelectorAll('#web-host .manyui-entry-field[contenteditable="true"]')[${index}]`;
  const type = (index, data) =>
    page(`(() => { const f = ${field(index)}; if (!f) return false; f.focus(); f.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertText", data: ${JSON.stringify(data)}, bubbles: true, cancelable: true })); return true; })()`);
  const key = (index, name) =>
    page(`(() => { const f = ${field(index)}; if (!f) return false; f.focus(); f.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(name)}, bubbles: true, cancelable: true })); return true; })()`);
  const csp = () => page("window.__csp ?? []");

  try {
    // An example loads and checks.
    await open(base);
    check("the page starts and the first example checks", await until(READY, 20_000), await text("boot"));
    check("the gallery lists its examples", Number(await text("example-count")) >= 17, await text("example-count"));
    check("the settings example is open", await until(`document.querySelector("#examples button[aria-current]")?.textContent === "Settings"`));
    check("the web view draws it", (await text("web-host")).includes("node-a"));

    // Text entries hosted by the page (PG-03).
    check("the device name field is editable", await type(0, "x"));
    await type(0, "y");
    check(
      "typing goes through the edited values",
      await until(`document.getElementById("overlay-list").textContent.includes('"node-axy"')`),
      await text("overlay-list"),
    );
    check("the web view shows the edited value", await until(`document.getElementById("web-host").textContent.includes("node-axy")`));
    const valuesText = await page(`document.getElementById("values").value`);
    check("the Values text is never rewritten", valuesText.includes('device_name = "node-a"') && !valuesText.includes("node-ax"));
    check("the Values tab says it is edited", await page(`!document.getElementById("overlay-badge").hidden`));
    check("the intents pane says the edit was applied", (await page(`document.querySelector("#intents li .note")?.textContent ?? ""`)).startsWith("Applied"));
    await key(0, "Backspace");
    check("a backspace is applied", await until(`document.getElementById("overlay-list").textContent.includes('"node-ax"')`), await text("overlay-list"));
    await click("#reset");
    check(
      "Reset restores the value",
      await until(`!document.getElementById("web-host").textContent.includes("node-ax") && document.getElementById("web-host").textContent.includes("node-a") && document.getElementById("overlay").hidden`),
    );

    // A Values error without a position puts the caret on its key.
    await page(`(() => { const v = document.getElementById("values"); v.value = v.value.replace('time_server = "192.0.2.123"', "time_server = 5"); v.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    check("a wrong type is reported by name", await until(`document.getElementById("errors").textContent.includes("time_server")`), await text("errors"));
    await click("#errors button");
    const caret = await page(`(() => { const v = document.getElementById("values"); return v.value.slice(v.selectionStart, v.selectionStart + 11); })()`);
    check("its button puts the caret on its key", caret === "time_server", JSON.stringify(caret));

    // Share (PG-06), then the link in a fresh page (PG-15).
    await openExample("Settings");
    await until(READY);
    const source = await page(`({ template: document.getElementById("template").value, values: document.getElementById("values").value, view: document.getElementById("web-host").textContent })`);
    await click("#share");
    check("Share puts the source in the fragment", await until(`location.hash.startsWith("#share=")`));
    const link = await page("location.href");
    await open(link);
    check("the shared link opens and checks", await until(READY, 20_000), await text("check-status"));
    const opened = await page(`({ template: document.getElementById("template").value, values: document.getElementById("values").value, view: document.getElementById("web-host").textContent })`);
    check("it holds the same template and values", opened.template === source.template && opened.values === source.values);
    check("it shows the same document", opened.view === source.view);
    check(
      "it is marked as shared, not as an example",
      (await page(`!document.getElementById("shared").hidden`)) &&
        (await text("shared")).includes("Shown from a shared link, not an example of this site") &&
        (await page(`document.querySelector("#examples button[aria-current]") === null`)),
    );

    // Fragments over the bound are refused, without inflating them whole.
    const big = Buffer.alloc(64 * 1024 * 1024, 0x20);
    const started = Date.now();
    await open(`${base}#${fragment(payload(Buffer.from("x"), big))}`);
    check("a fragment inflating to 64 MiB is refused", await until(`(document.getElementById("shared-state")?.textContent ?? "").includes("refused")`, 20_000), await text("shared-state"));
    check("it is refused quickly", Date.now() - started < 15_000, `${Date.now() - started} ms`);
    check("nothing of it is loaded", (await page(`document.getElementById("values").value.length`)) < MAX_TEMPLATE_BYTES);
    await open(`${base}#${fragment(payload(Buffer.alloc(MAX_TEMPLATE_BYTES + 1, 0x61), Buffer.from("")))}`);
    check("a template over the bound is refused", await until(`(document.getElementById("shared-state")?.textContent ?? "").includes("refused")`), await text("shared-state"));

    // Secret entries (PG-13): nothing typed reaches the page.
    await open(base);
    await until(READY, 20_000);
    await openExample("Notes unlock");
    check("the unlock example opens", await until(`document.getElementById("web-host").textContent.includes("Mot de passe")`));
    const secret = "Zq9secret";
    await page(`(() => {
      const targets = [...document.querySelectorAll("#web-host .manyui-secret, #web-host .manyui-secret *")];
      for (const target of targets) {
        target.dispatchEvent(new InputEvent("beforeinput", { inputType: "insertText", data: ${JSON.stringify(secret)}, bubbles: true, cancelable: true }));
        for (const c of ${JSON.stringify(secret)}) target.dispatchEvent(new KeyboardEvent("keydown", { key: c, bubbles: true, cancelable: true }));
      }
      return targets.length;
    })()`);
    await click("#web-host .manyui-secret");
    await send("Input.insertText", { text: secret });
    await sleep(800);
    check("secret characters never reach the intents pane", !(await text("intents")).includes("Zq9"));
    check("nor the edited values", !(await text("overlay-list")).includes("Zq9"));
    check("nor the Values text", !(await page(`document.getElementById("values").value`)).includes("Zq9"));
    await click("#share");
    await until(`location.hash.startsWith("#share=")`);
    const shared = await page("location.href");
    const inflated = inflateRawSync(Buffer.from(shared.split("#share=")[1], "base64url")).toString("utf8");
    check("nor the shared link, decoded", !shared.includes("Zq9") && !inflated.includes("Zq9"));

    // Line mode (PG-23).
    await click("#tab-lines");
    check("Line mode draws the document", await until(`document.getElementById("lines").textContent.includes("Mot de passe")`), await text("lines"));
    check(
      "it is a labelled text region",
      await page(`(() => { const l = document.getElementById("lines"); return l.getAttribute("role") === "region" && !!l.getAttribute("aria-label"); })()`),
    );
    await openExample("Right to left");
    check("it draws the right-to-left example in logical order", await until(`document.getElementById("lines").textContent.includes("الإعدادات")`), await text("lines"));
    check("with its isolates", await page(`/[\\u2066-\\u2069]/.test(document.getElementById("lines").textContent)`));
    await click('input[name="order"][value="visual"]');
    check(
      "and in visual order, without formatting characters",
      await until(`document.getElementById("lines").classList.contains("visual") && document.getElementById("lines").textContent.includes("English") && !/[\\u2066-\\u2069\\u202A-\\u202E\\u200E\\u200F\\u061C]/.test(document.getElementById("lines").textContent)`),
      await text("lines"),
    );

    // Instruments (MUI-056): the library draws each one in the Web view.
    await click("#tab-web");
    await openExample("Instruments");
    check("the instruments example opens", await until(`document.getElementById("web-host").textContent.includes("Tank level")`), await text("web-host"));
    for (const kind of ["tank", "gauge", "led"]) {
      check(
        `the library draws the ${kind}`,
        await until(`!!document.querySelector('#web-host .manyui-instrument-drawn[data-kind="${kind}"] .awi-root.awi-${kind} svg.awi-svg')`),
        await page(`document.querySelector('#web-host [data-kind="${kind}"]')?.outerHTML.slice(0, 200) ?? "none"`),
      );
    }
    check(
      "no instrument is drawn as its text",
      (await page(`document.querySelectorAll("#web-host p.manyui-instrument:not(.manyui-hidden)").length === 0`)) &&
        !problems.some((p) => p.startsWith("instruments")) &&
        !(await text("announce")).includes("drawn as text"),
      [await text("announce"), ...problems.filter((p) => p.startsWith("instruments"))].join("; "),
    );
    check(
      "each keeps its text for assistive technologies",
      await page(`(() => { const drawn = [...document.querySelectorAll("#web-host .manyui-instrument-drawn")]; return drawn.length === 3 && drawn.every((b) => b.querySelector("p.manyui-instrument.manyui-hidden")?.textContent.includes(":") && b.querySelector(".manyui-instrument-view")?.getAttribute("aria-hidden") === "true"); })()`),
    );
    check("the library adds no style element", await page(`document.querySelectorAll("style").length === 0`));
    check("they are drawn under the page's policy", (await csp()).length === 0, JSON.stringify(await csp()));

    const violations = await csp();
    check("no content security policy violation", violations.length === 0 && !problems.some((p) => p.startsWith("CSP")), JSON.stringify([...violations, ...problems]));
    check("no exception", !problems.some((p) => p.startsWith("exception")), problems.join("; "));
  } catch (error) {
    check("the check ran to its end", false, String(error?.stack ?? error));
  } finally {
    await close();
    server.close();
  }
  const failed = results.filter((result) => !result.ok).length;
  console.log(`${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

await main();
