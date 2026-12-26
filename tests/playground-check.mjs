// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT
//
// The playground in headless Chromium (MUI-067, steps 4a to 4c), for the build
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
//   included, in both orders (PG-23): in logical order its lines are
//   paragraphs in the document's direction, and in visual order left to
//   right, aligned to the right for a right-to-left document only;
// - the Web view's scroller takes the document's direction, so that the
//   right-to-left example's frame, wider than the column, opens at its
//   start, the right edge, its title not cut (MUI-057), and draws Back
//   and OK, OK giving the intent of the choice marked current, Back shown
//   as the host's outcome (MUI-052; needs web's rtl-fixes);
// - a Values error without a position puts the caret on its key;
// - the instruments example's tank, gauge and LED are drawn by the
//   anywidget-instruments library, not as their text, under the page's
//   policy, which allows no inline style (MUI-056);
// - the Web view starts in the page's scheme, and the Theme control
//   switches the component's own (PG-05; needs web's scheme option);
// - the Raster tab (step 4b): its module is fetched only when the tab is
//   opened (PG-32); it draws a canvas that is not blank, labelled as an
//   image, with its accessibility tree mirrored (PG-35); Tab moves the
//   focus through the gate; typing in a text entry goes through the edited
//   values (PG-03); a click on OK, converted from CSS to frame pixels,
//   gives the choice's intent; the scheme and a KMS size redraw (PG-04,
//   PG-05); the KMS preset refuses a character without a glyph by script
//   and offset, keeping the last frame out of date, and Replace draws it
//   (PG-07); a secret entry's characters typed there reach no pane
//   (PG-13); the fonts' OFL notices are shown (PG-33);
// - the Web terminal tab (step 4c): its package is fetched only when the
//   tab is opened (PG-32); the terminal draws the document's text, by
//   default at a grid that fits the column, so that at a 1400 px window
//   the column does not scroll sideways, and at 80 x 24 cells when chosen;
//   Tab and the arrows move the focus; typing in a text entry goes
//   through the edited values and the terminal draws the host's answer
//   (PG-03); Enter on a choice gives its intent, and Escape is shown as the
//   host's outcome; the scheme and a grid size redraw (PG-04, PG-05); a
//   secret entry's characters typed there reach no pane (PG-13);
// - a simulated host (the PackML example's PLC, simulation.ts): its
//   state table; the Web view disabling the commands the state does not
//   allow, and no emergency stop; a second Start, clicked before the next
//   revision, refused by the PLC with the screen unchanged; Start going
//   through Starting to Execute, the counts advancing; Hold then Unhold;
//   Abort, Clear, then Stopped, where Reset is needed before Start; each
//   state change announced once; editing the Values stopping it, and Run
//   starting it again; Reset and another example stopping its timers;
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
    // The Web view's scheme (PG-05): the page's at load, then the Theme
    // control's, in the component's own palette.
    const webScheme = `document.querySelector("#web-host .manyui")?.dataset.scheme`;
    const theme = await page(`document.querySelector('input[name="theme"]:checked')?.value`);
    check("the web view starts in the page's scheme", (await page(webScheme)) === theme, `${await page(webScheme)} ${theme}`);
    const otherTheme = theme === "dark" ? "light" : "dark";
    const webBackground = `getComputedStyle(document.querySelector("#web-host .manyui")).backgroundColor`;
    const webShade = await page(webBackground);
    await click(`input[name="theme"][value="${otherTheme}"]`);
    check(
      "the Theme control switches the web view's scheme",
      await until(`${webScheme} === ${JSON.stringify(otherTheme)} && ${webBackground} !== ${JSON.stringify(webShade)}`),
      `${await page(webScheme)} ${await page(webBackground)}`,
    );
    await click(`input[name="theme"][value="${theme}"]`);
    check("and back", await until(`${webScheme} === ${JSON.stringify(theme)}`), await page(webScheme));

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
    const linesDirection = `(() => { const l = document.getElementById("lines"); const style = getComputedStyle(l); return [l.dir, style.direction, style.textAlign].join(" "); })()`;
    check(
      "in logical order, its lines are right-to-left paragraphs, as the document's dir",
      await until(`${linesDirection}.startsWith("rtl rtl")`),
      await page(linesDirection),
    );
    await click('input[name="order"][value="visual"]');
    check(
      "and in visual order, without formatting characters",
      await until(`document.getElementById("lines").classList.contains("visual") && document.getElementById("lines").textContent.includes("English") && !/[\\u2066-\\u2069\\u202A-\\u202E\\u200E\\u200F\\u061C]/.test(document.getElementById("lines").textContent)`),
      await text("lines"),
    );
    check(
      "left to right, as already ordered, and aligned to the right",
      (await page(linesDirection)) === "ltr ltr right",
      await page(linesDirection),
    );
    await openExample("Settings");
    check(
      "a left-to-right document's lines are not aligned to the right",
      await until(`document.getElementById("lines").textContent.includes("node-a") && ${linesDirection} === "ltr ltr start"`),
      await page(linesDirection),
    );
    await click('input[name="order"][value="logical"]');
    check(
      "nor in logical order",
      await until(`!document.getElementById("lines").classList.contains("visual") && ${linesDirection} === "ltr ltr start"`),
      await page(linesDirection),
    );

    // The right-to-left example in the Web view (MUI-057): a frame wider
    // than the column opens at its inline start, the right edge, never cut
    // there, since the scroller takes the document's direction.
    await openExample("Right to left");
    await until(`document.getElementById("lines").textContent.includes("الإعدادات")`);
    await click("#tab-web");
    await click('input[name="width"][value="expanded"]');
    const webScroll = `(() => { const s = document.getElementById("web-scroll"); return [s.dir, getComputedStyle(s).direction].join(" "); })()`;
    check(
      "the Web view's scroller takes the document's direction",
      await until(`document.querySelector("#web-host .manyui")?.getAttribute("dir") === "rtl" && ${webScroll} === "rtl rtl"`),
      await page(webScroll),
    );
    const startShown = `(() => {
      const s = document.getElementById("web-scroll");
      const box = s.getBoundingClientRect();
      const frame = document.getElementById("frame").getBoundingClientRect();
      const title = document.querySelector("#web-host .manyui-title bdi")?.getBoundingClientRect();
      return s.scrollWidth > s.clientWidth && frame.right <= box.right + 1 && !!title && title.right <= box.right + 1 && title.left >= box.left - 1;
    })()`;
    check(
      "and opens at its start: the frame is wider than the column, and its title is not cut",
      await until(startShown),
      JSON.stringify(await page(`(() => { const s = document.getElementById("web-scroll"); return { scrollLeft: s.scrollLeft, scrollWidth: s.scrollWidth, clientWidth: s.clientWidth }; })()`)),
    );
    await click('input[name="width"][value="medium"]');
    // OK and Back (MUI-052), as the Raster view draws them (needs web's
    // rtl-fixes): OK answers the first enabled choice, marked current, and
    // Back is the host's Escape.
    const webButtons = `JSON.stringify([...document.querySelectorAll("#web-host .manyui-buttons button")].map((b) => b.dataset.part))`;
    check("the Web view draws Back then OK", (await page(webButtons)) === '["back","ok"]', await page(webButtons));
    check(
      "the choice OK answers is marked current",
      await page(`document.querySelector('#web-host [aria-current="true"]')?.dataset.choice === "arabic"`),
    );
    await click('#web-host .manyui-buttons [data-part="ok"]');
    check(
      "OK gives that choice's intent",
      await until(`(document.querySelector("#intents li pre")?.textContent ?? "").includes('"choice": "arabic"')`),
      await text("intents"),
    );
    await click('#web-host .manyui-buttons [data-part="back"]');
    check(
      "Back is shown as the host's outcome, no intent",
      await until(`(document.querySelector("#intents li .note")?.textContent ?? "").startsWith("Web: Back")`),
      await text("intents"),
    );

    // Instruments (MUI-056): the library draws each one in the Web view.
    await click("#tab-web");
    await openExample("Instruments");
    check("the instruments example opens", await until(`document.getElementById("web-host").textContent.includes("Tank level")`), await text("web-host"));
    check("a left-to-right document gives the scroller its direction back", (await page(webScroll)) === "ltr ltr", await page(webScroll));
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
    // The Raster tab (step 4b, PG-32, PG-03, PG-05, PG-07, PG-13, PG-35).
    await open(base);
    check("the page starts again for the raster checks", await until(READY, 20_000), await text("boot"));
    const rasterFetched = `performance.getEntriesByType("resource").some((e) => e.name.endsWith("/manyui_playground_raster.wasm"))`;
    check("the raster module is not fetched with the page", !(await page(rasterFetched)));
    await click("#tab-raster");
    check("opening the Raster tab fetches its module", await until(rasterFetched, 20_000));
    check(
      "the raster view draws a frame",
      await until(`!document.getElementById("raster-canvas").hidden && document.getElementById("raster-status").hidden`, 30_000),
      `${await text("raster-status")} ${await text("raster-error")}`,
    );
    /** Distinct colours over a grid of the canvas's pixels. */
    const colours = () =>
      page(`(() => {
        const c = document.getElementById("raster-canvas");
        const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        const seen = new Set();
        for (let y = 0; y < c.height; y += 7) for (let x = 0; x < c.width; x += 7) {
          const i = (y * c.width + x) * 4;
          seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
        }
        return seen.size;
      })()`);
    check("the canvas is not blank", (await colours()) > 2, String(await colours()));
    check(
      "the canvas is labelled as an image",
      await page(`(() => { const c = document.getElementById("raster-canvas"); return c.getAttribute("role") === "img" && !!c.getAttribute("aria-label"); })()`),
    );
    check(
      "its accessibility tree is mirrored",
      await until(`document.querySelectorAll("#raster-tree li").length > 3 && document.getElementById("raster-tree").textContent.includes("Text entry: Device name")`),
      await text("raster-tree"),
    );
    const focused = () => page(`document.querySelector('#raster-tree [aria-current="true"]')?.dataset.key ?? ""`);
    const rasterKey = (name, shift = false) =>
      page(`(() => { const s = document.getElementById("raster-stage"); s.focus(); return s.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(name)}, shiftKey: ${shift}, bubbles: true, cancelable: true })); })()`);
    check("the focus starts in the first text entry", (await focused()) === "widget:device-name", await focused());
    await rasterKey("Tab");
    check("Tab moves the focus, as on KMS", await until(`document.querySelector('#raster-tree [aria-current="true"]')?.dataset.key === "widget:time-server"`), await focused());
    await rasterKey("Tab", true);
    await until(`document.querySelector('#raster-tree [aria-current="true"]')?.dataset.key === "widget:device-name"`);
    await rasterKey("z");
    check(
      "typing in a text entry goes through the edited values",
      await until(`document.getElementById("overlay-list").textContent.includes('"node-az"')`),
      await text("overlay-list"),
    );
    check("the raster view draws the edited value", await until(`document.getElementById("raster-tree").textContent.includes("node-az")`), await text("raster-tree"));
    check("the edit is in the intents pane", (await page(`document.querySelector("#intents li pre")?.textContent ?? ""`)).includes('"insert": "z"'));
    // A click on OK, at its place in frame pixels, converted to CSS pixels.
    const clickNode = (key) =>
      page(`(() => {
        const node = document.querySelector('#raster-tree li[data-key=${JSON.stringify(key)}]');
        const c = document.getElementById("raster-canvas");
        if (!node || !node.dataset.bounds) return false;
        const [x, y, w, h] = node.dataset.bounds.split(",").map(Number);
        const r = c.getBoundingClientRect();
        const at = { clientX: r.left + (x + w / 2) * r.width / c.width, clientY: r.top + (y + h / 2) * r.height / c.height, button: 0, isPrimary: true, bubbles: true, cancelable: true };
        c.dispatchEvent(new PointerEvent("pointerdown", at));
        c.dispatchEvent(new PointerEvent("pointerup", at));
        return true;
      })()`);
    const before = await page(`document.querySelectorAll("#intents li").length`);
    check("OK is drawn, with its place", await clickNode("manyui.ok"));
    check(
      "a click on OK gives the choice's intent",
      await until(`document.querySelectorAll("#intents li").length > ${before} && (document.querySelector("#intents li pre")?.textContent ?? "").includes('"type": "choice"')`),
      await text("intents"),
    );
    // The scheme (PG-05).
    const corner = () => page(`Array.from(document.getElementById("raster-canvas").getContext("2d").getImageData(1, 1, 1, 1).data).join(",")`);
    const light = await corner();
    const other = (await page(`document.querySelector('input[name="raster-scheme"]:checked')?.value`)) === "dark" ? "light" : "dark";
    await click(`input[name="raster-scheme"][value="${other}"]`);
    check("the scheme switch draws the other scheme", await until(`Array.from(document.getElementById("raster-canvas").getContext("2d").getImageData(1, 1, 1, 1).data).join(",") !== ${JSON.stringify(light)}`), await corner());
    // A size (PG-04): the scale shown is the module's.
    await page(`(() => { const s = document.getElementById("raster-size"); s.value = "1920x1080"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    check("a KMS size draws at its size and scale", await until(`document.getElementById("raster-canvas").width === 1920 && document.getElementById("raster-scale").textContent.includes("5 quarters")`), await text("raster-scale"));
    // Missing glyphs (PG-07): the KMS preset refuses, Replace draws.
    check("the KMS preset is the default", (await page(`document.querySelector('input[name="raster-missing"]:checked')?.value`)) === "refuse");
    await openExample("Disk confirmation (CJK variant)");
    check(
      "a character without a glyph is refused, by script and offset",
      await until(`!document.getElementById("raster-error").hidden && /missing glyph|glyph/.test(document.getElementById("raster-error").textContent) && document.getElementById("raster-error").textContent.includes("script Han")`, 15_000),
      await text("raster-error"),
    );
    check("the last frame stays, marked out of date", await page(`document.getElementById("raster-stage").dataset.stale === "true" && !document.getElementById("raster-canvas").hidden`));
    await click('input[name="raster-missing"][value="replace"]');
    check("Replace draws it", await until(`document.getElementById("raster-error").hidden && document.getElementById("raster-stage").dataset.stale === "false"`), await text("raster-error"));
    // Secret entries (PG-13): typed into the raster view, nothing reaches the page.
    await openExample("Notes unlock");
    await until(`document.getElementById("raster-tree").textContent.includes("Masked field")`);
    for (const c of secret) await rasterKey(c);
    await rasterKey("Tab");
    for (const c of secret) await rasterKey(c);
    await sleep(800);
    check("secret characters typed in the raster view reach no pane", !(await text("intents")).includes("Zq9") && !(await text("overlay-list")).includes("Zq9") && !(await text("raster-tree")).includes("Zq9"));
    // The fonts' notices (PG-33).
    await page(`(() => { const d = document.getElementById("font-notices"); d.open = true; d.dispatchEvent(new Event("toggle")); })()`);
    check("the fonts' OFL notices are shown", await until(`document.getElementById("font-notices-list").textContent.includes("Noto Sans Hebrew") && /Open Font License/i.test(document.getElementById("font-notices-list").textContent)`), await text("font-notices-list"));

    // The Web terminal tab (step 4c, PG-32, PG-03, PG-04, PG-05, PG-13).
    await open(base);
    check("the page starts again for the web terminal checks", await until(READY, 20_000), await text("boot"));
    const terminalFetched = `performance.getEntriesByType("resource").some((e) => e.name.includes("/vendor/webterminal/"))`;
    check("the web terminal package is not fetched with the page", !(await page(terminalFetched)));
    await click("#tab-webterminal");
    const terminalModule = `performance.getEntriesByType("resource").some((e) => /\\/vendor\\/webterminal\\/manyui_webterminal-[0-9a-f]{12}-core-[0-9a-f]{12}\\.wasm$/.test(e.name))`;
    check("opening the Web terminal tab fetches its module", await until(terminalModule, 20_000));
    const screenText = `(document.querySelector("#terminal-host .manyui-terminal")?.textContent ?? "")`;
    check(
      "the terminal draws the document's text",
      await until(`${screenText}.includes("Device name") && ${screenText}.includes("node-a")`, 20_000),
      `${await text("terminal-status")} ${await text("terminal-error")}`,
    );
    // By default, the grid that fits the column (PG-04): whole cells, as
    // many columns as fit, at least 24 rows, and no sideways scrolling.
    const terminalGrid = () => page(`document.getElementById("terminal-host").dataset.grid`);
    check("the grid fits the column by default", (await page(`document.getElementById("terminal-size").value`)) === "fit");
    check(
      "at the fitted grid's cells",
      await page(`(() => { const host = document.getElementById("terminal-host"); const [columns, rows] = host.dataset.grid.split("x").map(Number); const lines = [...host.querySelectorAll(".manyui-line")]; return columns > 20 && rows >= 24 && lines.length === rows && lines.every((l) => [...l.textContent].length === columns) && document.querySelector('#terminal-size option[value="fit"]').textContent.endsWith(\`\${columns} × \${rows}\`); })()`),
      await terminalGrid(),
    );
    const noSideways = `(() => { const host = document.getElementById("terminal-host"); const column = host.parentElement; return window.innerWidth === 1400 && column.scrollWidth <= column.clientWidth && host.getBoundingClientRect().right <= column.getBoundingClientRect().right + 0.5; })()`;
    check(
      "at a 1400 px window, the terminal host has no horizontal overflow by default",
      await page(noSideways),
      await page(`(() => { const c = document.getElementById("terminal-host").parentElement; return \`\${window.innerWidth} \${c.scrollWidth} \${c.clientWidth}\`; })()`),
    );
    const fitted = await terminalGrid();
    // 80 x 24 stays a choice.
    await page(`(() => { const s = document.getElementById("terminal-size"); s.value = "80x24"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    check(
      "at 80 × 24 cells when chosen",
      await until(`(() => { const lines = [...document.querySelectorAll("#terminal-host .manyui-line")]; return document.getElementById("terminal-host").dataset.grid === "80x24" && lines.length === 24 && lines.every((l) => [...l.textContent].length === 80); })()`),
      await terminalGrid(),
    );
    await page(`(() => { const s = document.getElementById("terminal-size"); s.value = "fit"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    check("then fitted again", await until(`document.getElementById("terminal-host").dataset.grid === ${JSON.stringify(fitted)}`), await terminalGrid());
    await page(`(() => { const s = document.getElementById("terminal-size"); s.value = "80x24"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    check("and 80 × 24 for the checks below", await until(`document.getElementById("terminal-host").dataset.grid === "80x24"`), await terminalGrid());
    const terminalKey = (name, extra = {}) =>
      page(`(() => { const t = document.querySelector("#terminal-host .manyui-terminal"); if (!t) return false; t.focus(); return t.dispatchEvent(new KeyboardEvent("keydown", { key: ${JSON.stringify(name)}, bubbles: true, cancelable: true, ...${JSON.stringify(extra)} })); })()`);
    const terminalEntry = () => page(`document.getElementById("terminal-host").dataset.entry`);
    check("the focus starts in the first text entry", (await terminalEntry()) === "device-name", await terminalEntry());
    await terminalKey("w");
    check(
      "typing in a text entry goes through the edited values",
      await until(`document.getElementById("overlay-list").textContent.includes('"node-aw"')`),
      await text("overlay-list"),
    );
    check("the terminal draws the host's answer", await until(`${screenText}.includes("node-aw")`), await page(screenText));
    check("the edit is in the intents pane", (await page(`document.querySelector("#intents li pre")?.textContent ?? ""`)).includes('"insert": "w"'));
    check("the Values text is not rewritten", !(await page(`document.getElementById("values").value`)).includes("node-aw"));
    await terminalKey("Tab");
    check("Tab moves the focus to the next entry", (await terminalEntry()) === "time-server", await terminalEntry());
    await terminalKey("Tab");
    check("then to the choices", (await terminalEntry()) === "" && (await page(screenText)).includes("> Light"), await page(screenText));
    await terminalKey("ArrowDown");
    check("the arrows move the focus", await page(`${screenText}.includes("> Dark") && !${screenText}.includes("> Light")`), await page(screenText));
    const beforeChoice = await page(`document.querySelectorAll("#intents li").length`);
    await terminalKey("Enter");
    check(
      "Enter on a choice gives its intent",
      await until(`document.querySelectorAll("#intents li").length > ${beforeChoice} && (document.querySelector("#intents li pre")?.textContent ?? "").includes('"choice": "theme-dark"')`),
      await text("intents"),
    );
    await terminalKey("Escape");
    check(
      "Escape is shown as the host's outcome, no intent",
      await until(`(document.querySelector("#intents li .note")?.textContent ?? "").startsWith("Web terminal: Escape")`),
      await text("intents"),
    );
    // The scheme (PG-05) and a grid size (PG-04).
    const terminalBackground = `getComputedStyle(document.querySelector("#terminal-host .manyui-terminal")).backgroundColor`;
    const shade = await page(terminalBackground);
    const otherScheme = (await page(`document.getElementById("terminal-host").dataset.scheme`)) === "dark" ? "light" : "dark";
    await click(`input[name="terminal-scheme"][value="${otherScheme}"]`);
    check("the scheme switch draws the other scheme", await until(`${terminalBackground} !== ${JSON.stringify(shade)}`), await page(terminalBackground));
    await page(`(() => { const s = document.getElementById("terminal-size"); s.value = "128x48"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    check(
      "a grid size draws at that size",
      await until(`document.getElementById("terminal-host").dataset.grid === "128x48" && document.querySelectorAll("#terminal-host .manyui-line").length === 48`),
      await page(`document.getElementById("terminal-host").dataset.grid`),
    );
    // Secret entries (PG-13): typed into the terminal, nothing reaches the page.
    await openExample("Notes unlock");
    check("the unlock example is drawn in the terminal", await until(`${screenText}.includes("Mot de passe")`), await page(screenText));
    for (const c of secret) await terminalKey(c);
    await terminalKey("Tab");
    for (const c of secret) await terminalKey(c);
    await page(`document.querySelector("#terminal-host .manyui-terminal")?.focus()`);
    await send("Input.insertText", { text: secret });
    await sleep(800);
    check(
      "secret characters typed in the web terminal reach no pane",
      !(await text("intents")).includes("Zq9") &&
        !(await text("overlay-list")).includes("Zq9") &&
        !(await page(`document.getElementById("values").value`)).includes("Zq9") &&
        !(await page(screenText)).includes("Zq9"),
    );
    check("the web terminal works under the page's policy", (await csp()).length === 0, JSON.stringify(await csp()));

    // A simulated host (MUI-067): the PackML example's PLC, in the page.
    await click("#tab-web");
    await page(`(() => {
      window.__said = [];
      const region = document.getElementById("announce");
      new MutationObserver((records) => {
        for (const record of records) for (const node of record.addedNodes) window.__said.push(node.textContent);
      }).observe(region, { childList: true });
      return true;
    })()`);
    // The state table, from the module itself (PackML, ISA-TR88.00.02).
    const table = await page(`import("./js/simulation.js").then((m) => ({
      production: Object.fromEntries(m.STATES.map((s) => [s, m.allowed(s, "Production").join(" ")])),
      manualIdle: m.allowed("Idle", "Manual").join(" "),
      complete: m.STATE_COMPLETE,
    }))`);
    const expected = {
      Idle: "start stop abort", Starting: "stop abort", Execute: "stop hold suspend abort",
      Completing: "stop abort", Complete: "reset stop abort", Resetting: "stop abort",
      Holding: "stop abort", Held: "stop unhold abort", Unholding: "stop abort",
      Suspending: "stop abort", Suspended: "stop unsuspend abort", Unsuspending: "stop abort",
      Stopping: "abort", Stopped: "reset abort", Aborting: "", Aborted: "clear", Clearing: "abort",
    };
    check("the simulated PLC allows the PackML commands of each state", JSON.stringify(table?.production) === JSON.stringify(expected), JSON.stringify(table?.production));
    check("Manual allows no Start", table?.manualIdle === "stop abort", table?.manualIdle);
    check(
      "each acting state ends with state complete in the next one",
      JSON.stringify(table?.complete) ===
        JSON.stringify({ Starting: "Execute", Completing: "Complete", Resetting: "Idle", Holding: "Held", Unholding: "Execute", Suspending: "Suspended", Unsuspending: "Execute", Stopping: "Stopped", Aborting: "Aborted", Clearing: "Stopped" }),
      JSON.stringify(table?.complete),
    );

    const commands = ["reset", "start", "stop", "hold", "unhold", "suspend", "unsuspend", "abort", "clear"];
    /** The commands the Web view enables, in order. */
    const enabled = () =>
      page(`${JSON.stringify(commands)}.filter((id) => { const b = document.querySelector('#web-host button[data-choice="' + id + '"]'); return b !== null && !b.disabled; }).join(" ")`);
    const shows = (hint) => until(`document.getElementById("web-host").textContent.includes(${JSON.stringify(hint)})`, 6_000);
    const running = `(document.getElementById("simulation-status")?.textContent ?? "").startsWith("Running")`;

    check("the PackML example opens", await openExample("PackML"));
    check("it checks, with its simulated PLC running", await until(`${READY} && !document.getElementById("simulation").hidden && ${running}`, 10_000), await text("simulation-status"));
    check("it shows Idle", await shows("Idle: ready. Start runs a batch."), await text("web-host"));
    check("in Idle, the Web view enables only Start, Stop and Abort", (await enabled()) === "start stop abort", await enabled());
    check(
      "the Web view's other commands are disabled buttons",
      await page(`["reset", "hold", "unhold", "suspend", "unsuspend", "clear"].every((id) => document.querySelector('#web-host button[data-choice="' + id + '"]')?.disabled === true)`),
    );
    check(
      "no emergency stop, and the screen and the example say it is hard-wired",
      (await page(`![...document.querySelectorAll("#web-host button")].some((b) => /emergency|e-stop/i.test(b.textContent))`)) &&
        (await text("web-host")).includes("hard-wired") &&
        (await text("example-packml")).includes("hard-wired"),
    );

    // The revision shown, read in the JSON tab.
    const revision = async () => {
      await click("#tab-json");
      const shown = await page(`JSON.parse(document.getElementById("json").textContent).revision`);
      await click("#tab-web");
      return shown;
    };
    const revisionBefore = await revision();
    const listed = await page(`document.querySelectorAll("#intents li").length`);
    // Two clicks before the next revision: the screen still shows Idle,
    // the PLC is in Starting.
    await page(`(() => { const b = document.querySelector('#web-host button[data-choice="start"]'); b.click(); b.click(); return true; })()`);
    check("a double click on Start gives two intents", await until(`document.querySelectorAll("#intents li").length >= ${listed + 2}`), await text("intents"));
    const notes = await page(`[...document.querySelectorAll("#intents li")].slice(0, 2).map((li) => li.querySelector(".note")?.textContent ?? "")`);
    check("the first Start is accepted in Idle", (notes[1] ?? "").startsWith("Accepted by the simulated PLC: Start in Idle, now Starting"), JSON.stringify(notes));
    check(
      "the second is refused by the PLC, in Starting, with the screen unchanged",
      (notes[0] ?? "").startsWith("Refused by the simulated PLC: Start is not allowed in Starting. The screen is unchanged."),
      JSON.stringify(notes),
    );
    check("Start goes through Starting", await shows("Starting: getting ready to run."), await text("web-host"));
    check("to Execute", await shows("Execute: producing."), await text("web-host"));
    const after = await revision();
    check("one revision for Starting and one for Execute, none for the refusal", after === revisionBefore + 2, `${revisionBefore} then ${after}`);
    check("in Execute, Stop, Hold, Suspend and Abort are enabled", (await enabled()) === "stop hold suspend abort", await enabled());
    check(
      "the counts advance in Execute",
      await until(`Number(/good_display = "([0-9]+)"/.exec(document.getElementById("overlay-list").textContent)?.[1] ?? 0) > 0`, 8_000),
      await text("overlay-list"),
    );
    check("the speed rises toward the setpoint", await until(`/speed_display = "([1-9][0-9]*) packs/.test(document.getElementById("overlay-list").textContent)`), await text("overlay-list"));

    await click(`#web-host button[data-choice="hold"]`);
    check("Hold goes to Held", await shows("Held: Unhold resumes production."), await text("web-host"));
    check("in Held, Unhold is enabled and Hold is not", (await enabled()) === "stop unhold abort", await enabled());
    await click(`#web-host button[data-choice="unhold"]`);
    check("Unhold goes back to Execute", await shows("Execute: producing."), await text("web-host"));

    await click(`#web-host button[data-choice="abort"]`);
    check("Abort goes to Aborted", await shows("Aborted: Clear is needed, then Reset."), await text("web-host"));
    check("in Aborted, only Clear is enabled", (await enabled()) === "clear", await enabled());
    await click(`#web-host button[data-choice="clear"]`);
    check("Clear goes through Clearing to Stopped", await shows("Stopped: Reset is needed before Start."), await text("web-host"));
    check("in Stopped, Start is disabled: Reset is needed first", (await enabled()) === "reset abort", await enabled());
    await click(`#web-host button[data-choice="reset"]`);
    check("Reset goes to Idle", await shows("Idle: ready. Start runs a batch."), await text("web-host"));
    check("then Start is enabled again", (await enabled()) === "start stop abort", await enabled());

    const said = (await page("window.__said")).filter((line) => line.startsWith("PackML state:"));
    const states = ["Starting", "Execute", "Holding", "Held", "Unholding", "Execute", "Aborting", "Aborted", "Clearing", "Stopped", "Resetting", "Idle"];
    check(
      "each state change is announced once",
      JSON.stringify(said) === JSON.stringify(states.map((state) => `PackML state: ${state}.`)),
      JSON.stringify(said),
    );
    check("the refusal is announced", (await page("window.__said")).includes("Refused: Start in Starting."), JSON.stringify(await page("window.__said")));

    // Editing the Values stops it; Run starts it again.
    await page(`(() => { const v = document.getElementById("values"); v.value += "\\n# edited\\n"; v.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
    check("editing the Values stops the simulated PLC", await until(`(document.getElementById("simulation-status")?.textContent ?? "").startsWith("Stopped: the template or the Values were edited")`), await text("simulation-status"));
    await until(READY);
    await click(`#web-host button[data-choice="start"]`);
    check(
      "a command is then shown, not executed",
      await until(`(document.querySelector("#intents li .note")?.textContent ?? "").startsWith("Not executed: the simulated PLC is stopped")`),
      await text("intents"),
    );
    await click("#simulation-run");
    check("Run the simulated PLC starts it again", await until(`${running} && ${READY}`), await text("simulation-status"));
    check("from the Values: the edited values are reset", await page(`document.getElementById("overlay").hidden`));

    // The variants start from their own state; Reset and another example
    // stop the timers.
    await openExample("PackML (aborted variant)");
    check("the aborted variant enables only Clear", await until(`document.getElementById("web-host").textContent.includes("Aborted: Clear is needed")`) && (await enabled()) === "clear", await enabled());
    // The unit mode's choices are commands that say the mode they switch
    // to, the current one disabled, never options whose first one a view
    // could draw as selected under "Current mode".
    const switches = () =>
      page(`["production", "maintenance", "manual"].map((mode) => { const b = document.querySelector('#web-host button[data-choice="mode-' + mode + '"]'); return b === null ? "none" : b.textContent + (b.disabled ? " (disabled)" : ""); }).join(", ")`);
    check(
      "in Aborted, the unit mode switches name their mode, Production's disabled",
      (await switches()) === "Switch to Production (disabled), Switch to Maintenance, Switch to Manual",
      await switches(),
    );
    await until(running);
    await click(`#web-host button[data-choice="mode-maintenance"]`);
    check(
      "Switch to Maintenance changes the unit mode",
      await until(`(document.getElementById("simulation-status")?.textContent ?? "").includes("unit mode Maintenance")`),
      await text("simulation-status"),
    );
    check(
      "then Switch to Production is enabled and Switch to Maintenance is not",
      await until(`document.querySelector('#web-host button[data-choice="mode-maintenance"]')?.disabled === true`) &&
        (await switches()) === "Switch to Production, Switch to Maintenance (disabled), Switch to Manual",
      await switches(),
    );
    await openExample("PackML (execute variant)");
    check("the execute variant runs: its counts advance", await until(`/good_display = "/.test(document.getElementById("overlay-list").textContent)`, 6_000), await text("overlay-list"));
    await click("#reset");
    check("Reset stops the simulated PLC", await until(`(document.getElementById("simulation-status")?.textContent ?? "").startsWith("Stopped by Reset")`), await text("simulation-status"));
    await sleep(2_500);
    check("and its timers: nothing more is written", await page(`document.getElementById("overlay").hidden`), await text("overlay-list"));
    await openExample("PackML (held variant)");
    await until(running);
    await openExample("Settings");
    await until(READY);
    await sleep(2_500);
    check(
      "another example stops the timers and hides the simulated PLC",
      (await page(`document.getElementById("overlay").hidden && document.getElementById("simulation").hidden`)),
      await text("overlay-list"),
    );
    check("the simulated PLC works under the page's policy", (await csp()).length === 0, JSON.stringify(await csp()));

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
