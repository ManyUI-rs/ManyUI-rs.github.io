// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! The playground's raster module (MUI-067, step 4b): the Raster tab's
//! renderer, `manyui-raster` compiled to WebAssembly, a module of its own
//! that the page loads only when the tab is first opened (PG-32).
//!
//! It takes the `manyui-document/1` document the page engine filled, as
//! text, reads it with `manyui-json` (and so checks it with `manyui-core`
//! again), and draws it with a [`GraphicalRenderer`] through a
//! [`ControllerGate`], as a KMS host does: a frame is drawn, then
//! acknowledged as presented, since the page puts its pixels on the canvas
//! in the same task. The pixels are given as RGBA, converted from the
//! renderer's XRGB8888, with the frame's accessibility tree as JSON.
//!
//! The renderer, the gate and the pointer's [`Clicks`] are kept across
//! calls in a [`Session`], so that keys and pointer presses act on the
//! frame on screen, as on KMS (PG-03): Tab and the arrows move the focus
//! through the gate's `RasterController`, and a press is hit-tested
//! against the targets of the frame on screen ([`manyui_raster::Targets::hit`])
//! and turned into keys by [`Clicks`]. What a key gives is answered as the
//! `manyui-intent/1` event a host would receive (a choice, an item intent,
//! an edit of a text entry), or as the outcome a host handles itself
//! (OK's confirm, Back's cancel). The page hands an edit to the page
//! engine's `playground_entry`, as it does the Web tab's, and draws the
//! revision it answers.
//!
//! # Nothing secret, no text in errors
//!
//! A secret entry (MUI-047) reaches the renderer as a count of characters
//! only, and is never a zone of the controller: no key edits it, and an
//! edit naming any widget but a text entry of the document is dropped
//! here before it is answered (PG-13). Errors carry a stable code, and for
//! a missing glyph its script and offset, never document text (MUI-010):
//! `DrawError` holds none, and a serde error, which may quote the request,
//! is never shown.
//!
//! The module is built without `manyui-raster`'s `private` feature: no
//! `PrivateView` can exist in the page, and a document with a slot is
//! refused as `on-screen-only` (PG-14).

use manyui_core::{Document, Labels, TextEdit, Widget};
use manyui_json::{Event, JsonError};
use manyui_raster::{
    Clicks, ControllerGate, DrawError, Fonts, GateError, GraphicalRenderer, MissingGlyphs,
    RasterKey, RasterOutcome, Style, Targets, FONT_NOTICES,
};
use serde::Deserialize;
use serde_json::{json, Map, Value};

#[cfg(target_arch = "wasm32")]
mod abi;
mod access;

/// The largest request, in bytes: a document, which `manyui-json` bounds
/// itself, as the page engine wrote it, in a JSON string. The page
/// engine's own bound.
pub const MAX_REQUEST_BYTES: usize = 8 * 1024 * 1024;

/// The smallest and largest frames the page may ask for, in pixels: from
/// a small console to 3840 × 2160, well within `manyui-raster`'s
/// `MAX_TARGET_SIDE` and `MAX_TARGET_PIXELS`, so that the canvas, its
/// scratch copy and the RGBA copy stay near 100 MiB at most.
pub const MIN_WIDTH: u32 = 320;
pub const MIN_HEIGHT: u32 = 240;
pub const MAX_WIDTH: u32 = 3840;
pub const MAX_HEIGHT: u32 = 2160;

/// The scheme drawn with.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
enum SchemeName {
    Light,
    Dark,
}

impl SchemeName {
    fn name(self) -> &'static str {
        match self {
            SchemeName::Light => "light",
            SchemeName::Dark => "dark",
        }
    }

    fn style(self) -> Style {
        match self {
            SchemeName::Light => Style::light(),
            SchemeName::Dark => Style::dark(),
        }
    }
}

/// What is done with a grapheme cluster no embedded font draws: the host's
/// explicit choice, as `manyui-raster` asks (PG-07).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Missing {
    /// Drawn as one U+FFFD: what most screens choose, and this module's
    /// default when the request names none.
    Replace,
    /// The frame refused: the KMS preset, as KmsConsole's and Installer's
    /// destructive confirmations choose.
    Refuse,
}

impl Missing {
    fn name(self) -> &'static str {
        match self {
            Missing::Replace => "replace",
            Missing::Refuse => "refuse",
        }
    }

    fn glyphs(self) -> MissingGlyphs {
        match self {
            Missing::Replace => MissingGlyphs::Replace,
            Missing::Refuse => MissingGlyphs::Refuse,
        }
    }
}

fn light() -> SchemeName {
    SchemeName::Light
}

fn replace() -> Missing {
    Missing::Replace
}

fn default_width() -> u32 {
    1024
}

fn default_height() -> u32 {
    768
}

/// What [`Session::draw`] reads.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct DrawRequest {
    /// The document, `manyui-document/1` JSON, as the page engine filled it.
    document: String,
    #[serde(default = "light")]
    scheme: SchemeName,
    #[serde(default = "replace")]
    missing: Missing,
    #[serde(default = "default_width")]
    width: u32,
    #[serde(default = "default_height")]
    height: u32,
}

/// A key, as the page names it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
enum KeyName {
    Previous,
    Next,
    PreviousZone,
    NextZone,
    Left,
    Right,
    SortNext,
    SortReverse,
    ZoomOut,
    LineUp,
    LineDown,
    PageUp,
    PageDown,
    Top,
    Bottom,
    Activate,
    Cancel,
    /// Text typed into the focused text entry, with `text`.
    Insert,
    Backspace,
    Delete,
}

/// What [`Session::key`] reads.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct KeyRequest {
    key: KeyName,
    /// The text of an `insert`, as the browser resolved it.
    #[serde(default)]
    text: Option<String>,
}

/// What [`Session::pointer`] reads: a position in frame pixels, which the
/// page converts from CSS pixels, and a monotonic time in milliseconds.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
enum PointerRequest {
    /// The primary button went down.
    Down { x: f64, y: f64, time_ms: f64 },
    /// It went up.
    Up { x: f64, y: f64, time_ms: f64 },
    /// Wheel steps, positive away from the person (up), as evdev counts
    /// them.
    Wheel { steps: i32 },
}

/// The view's size and scheme: the renderer is made again when they
/// change.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct View {
    scheme: SchemeName,
    width: u32,
    height: u32,
}

/// The screen and revision of the frame last presented.
#[derive(Clone, Debug, PartialEq, Eq)]
struct Shown {
    screen: String,
    revision: Option<u64>,
}

/// The renderer and its gate, kept across calls.
pub struct Session {
    renderer: Option<(View, GraphicalRenderer)>,
    missing: Missing,
    gate: Option<ControllerGate>,
    /// The pointer targets of the frame on screen.
    targets: Targets,
    clicks: Clicks,
    /// The frame on screen's screen and revision.
    shown: Option<Shown>,
    /// Edits given on a document with a revision and not answered yet,
    /// counted as the controller counts them: each new revision of the
    /// screen presented counts one off.
    in_flight: u32,
    /// An edit was given since the last release: a key may be held.
    may_hold: bool,
    /// The frame on screen, RGBA, row-major.
    rgba: Vec<u8>,
}

impl Default for Session {
    fn default() -> Self {
        Self::new()
    }
}

impl Session {
    pub fn new() -> Self {
        Self {
            renderer: None,
            missing: Missing::Replace,
            gate: None,
            targets: Targets::default(),
            clicks: Clicks::new(),
            shown: None,
            in_flight: 0,
            may_hold: false,
            rgba: Vec::new(),
        }
    }

    /// The frame on screen, RGBA, `width × height × 4` bytes; empty before
    /// the first frame. A refused frame leaves it as it was.
    pub fn pixels(&self) -> &[u8] {
        &self.rgba
    }

    /// Draw a document.
    ///
    /// The request is `{"document": "<manyui-document/1 JSON>", "scheme"?:
    /// "light" | "dark", "missing"?: "replace" | "refuse", "width"?: n,
    /// "height"?: n}` (light, replace, 1024 × 768 by default). A document
    /// of the same screen keeps the focus; another screen starts afresh.
    /// The answer is `{"frame": {"width", "height", "scale", "quarters",
    /// "scheme", "missing", "screen", "revision", "focused_entry",
    /// "access"}}`: the size, the text scale `Scale::for_display` chose (as
    /// a factor and in quarters), the options drawn with, the document's
    /// screen and revision, the widget ID of the focused text entry or
    /// null, and the accessibility tree (see `access::tree`); the pixels
    /// are then at [`Session::pixels`]. With `"released"`, the outcome of a
    /// key held while edits were in flight, once the last one is answered
    /// (see [`Session::key`]). Or `{"error": …}`, and the pixels are
    /// unchanged.
    pub fn draw(&mut self, request: &str) -> String {
        match self.try_draw(request) {
            Ok(answer) | Err(answer) => answer,
        }
    }

    fn try_draw(&mut self, request: &str) -> Result<String, String> {
        let request: DrawRequest = read_request(request)?;
        let document = manyui_json::decode(&request.document).map_err(document_error)?;
        if !(MIN_WIDTH..=MAX_WIDTH).contains(&request.width)
            || !(MIN_HEIGHT..=MAX_HEIGHT).contains(&request.height)
        {
            return Err(raster_error(
                "canvas-size",
                &format!(
                    "the size is outside {MIN_WIDTH} × {MIN_HEIGHT} to {MAX_WIDTH} × {MAX_HEIGHT} pixels"
                ),
                Map::new(),
            ));
        }
        let view = View {
            scheme: request.scheme,
            width: request.width,
            height: request.height,
        };
        if self.renderer.as_ref().map(|(made, _)| *made) != Some(view) {
            let fonts = Fonts::noto_sans().map_err(|_| {
                raster_error("fonts", "the embedded fonts cannot be read", Map::new())
            })?;
            let renderer = GraphicalRenderer::new(
                fonts,
                view.scheme.style(),
                request.missing.glyphs(),
                view.width,
                view.height,
                None,
            )
            .map_err(draw_error)?;
            self.renderer = Some((view, renderer));
            // The frame on screen was another renderer's.
            if let Some(gate) = &mut self.gate {
                gate.invalidate();
            }
        }
        self.missing = request.missing;
        if let Some((_, renderer)) = &mut self.renderer {
            renderer.set_missing_glyphs(request.missing.glyphs());
        }
        let next = Shown {
            screen: document.screen_id().to_owned(),
            revision: document.revision(),
        };
        if let Some(gate) = self.gate.as_mut() {
            gate.replace_document(document);
        } else {
            self.gate = Some(ControllerGate::new(document).map_err(gate_error)?);
        }
        let mut frame = self.present()?;
        // As the controller counts: a new screen has nothing in flight, a
        // new revision of this one answers one edit.
        match &self.shown {
            Some(shown) if shown.screen == next.screen => {
                if shown.revision != next.revision {
                    self.in_flight = self.in_flight.saturating_sub(1);
                }
            }
            _ => {
                self.in_flight = 0;
                self.may_hold = false;
                self.clicks.reset();
            }
        }
        self.shown = Some(next);
        let mut answer = Map::new();
        // Once every edit is answered, the key held meanwhile, if any; the
        // gate moved, so the frame is drawn and presented again.
        if self.may_hold && self.in_flight == 0 {
            self.may_hold = false;
            let held = match &mut self.gate {
                Some(gate) => gate.handle(RasterKey::ReleaseHeld).ok(),
                None => None,
            };
            if let Some(outcome) = held {
                let released = self.outcome(&outcome);
                if released["type"] != "continue" {
                    answer.insert("released".to_owned(), released);
                }
                frame = self.present()?;
            }
        }
        answer.insert("frame".to_owned(), frame);
        Ok(Value::Object(answer).to_string())
    }

    /// Apply a key to the frame on screen.
    ///
    /// The request is `{"key": "<name>", "text"?: "<text>"}`: `previous`
    /// (Up), `next` (Down), `previous_zone` (Shift+Tab), `next_zone` (Tab),
    /// `left`, `right`, `sort_next`, `sort_reverse`, `zoom_out`, `line_up`,
    /// `line_down`, `page_up`, `page_down`, `top` (Home), `bottom` (End),
    /// `activate` (Enter), `cancel` (Escape), `insert` with `text`,
    /// `backspace` and `delete`; the last three edit the focused text entry
    /// (`frame.focused_entry`), and do nothing elsewhere. The answer is
    /// `{"outcome": {"type", "intent"?}, "frame": {…}}`, the frame drawn
    /// again with the focus moved. `type` is `intent`, with the
    /// `manyui-intent/1` event a host would receive (a choice, an item
    /// intent, an edit of a text entry); `confirm` (OK on a screen without
    /// choices, the host's Enter), `cancel` (Back or Escape) or
    /// `interrupt`, which a host handles itself; or `continue` when only
    /// the focus or the scroll moved. `{"refused": {"code"}}` when the gate
    /// refuses the key (`not-on-screen`, `unseen-focus`, …), or
    /// `{"error": …}`. The text typed is never in the answer but in the
    /// `manyui-intent/1` edit of a text entry.
    pub fn key(&mut self, request: &str) -> String {
        let request: KeyRequest = match read_request(request) {
            Ok(request) => request,
            Err(answer) => return answer,
        };
        let Some(key) = raster_key(request.key, request.text) else {
            return error_json("request", "an insert without text", Map::new());
        };
        // A key forgets any press, as on KMS.
        self.clicks.reset();
        match self.apply(key) {
            Ok(answer) | Err(answer) => answer,
        }
    }

    /// The pointer over the frame on screen.
    ///
    /// The request is `{"type": "down" | "up", "x", "y", "time_ms"}`, in
    /// frame pixels and milliseconds, or `{"type": "wheel", "steps": n}`.
    /// A press and a release are hit-tested against the targets of the
    /// frame on screen and turned into keys by [`Clicks`] (a press
    /// focuses, a release on the button pressed acts, a second release
    /// within 400 ms on a row activates it). The answer is as for
    /// [`Session::key`], or `{"outcome": {"type": "none"}}` when the
    /// pointer gave no key.
    pub fn pointer(&mut self, request: &str) -> String {
        let request: PointerRequest = match read_request(request) {
            Ok(request) => request,
            Err(answer) => return answer,
        };
        let keys: Vec<RasterKey> = match request {
            PointerRequest::Down { x, y, time_ms } => {
                let target = self.hit(x, y);
                self.clicks
                    .press(target, millis(time_ms))
                    .into_iter()
                    .collect()
            }
            PointerRequest::Up { x, y, time_ms } => {
                let target = self.hit(x, y);
                self.clicks
                    .release(target, millis(time_ms))
                    .into_iter()
                    .collect()
            }
            PointerRequest::Wheel { steps } => manyui_raster::wheel_keys(steps).collect(),
        };
        // Wheel lines are navigation, accepted one after the other on the
        // same frame; the frame is drawn once, after the last.
        let mut keys = keys.into_iter().peekable();
        while let Some(key) = keys.next() {
            if keys.peek().is_none() {
                return match self.apply(key) {
                    Ok(answer) | Err(answer) => answer,
                };
            }
            if let Err(answer) = self.handle(key) {
                return answer;
            }
        }
        json!({ "outcome": { "type": "none" } }).to_string()
    }

    /// The target under frame pixel (`x`, `y`) on the frame on screen.
    fn hit(&self, x: f64, y: f64) -> Option<manyui_raster::Target> {
        if !(x.is_finite() && y.is_finite() && x >= 0.0 && y >= 0.0) {
            return None;
        }
        self.targets.hit(x.floor() as u32, y.floor() as u32)
    }

    /// Give `key` to the gate; the refusal's answer otherwise.
    fn handle(&mut self, key: RasterKey) -> Result<RasterOutcome, String> {
        let Some(gate) = &mut self.gate else {
            return Err(error_json("request", "no document is drawn", Map::new()));
        };
        let outcome = gate
            .handle(key)
            .map_err(|error| json!({ "refused": { "code": gate_code(error) } }).to_string())?;
        if matches!(outcome, RasterOutcome::Entry(_)) && gate.document().revision().is_some() {
            self.in_flight = self.in_flight.saturating_add(1);
            self.may_hold = true;
        }
        Ok(outcome)
    }

    /// Give `key` to the gate, then draw and present the frame again.
    fn apply(&mut self, key: RasterKey) -> Result<String, String> {
        let outcome = self.handle(key)?;
        let outcome = self.outcome(&outcome);
        let mut answer = Map::new();
        answer.insert("outcome".to_owned(), outcome);
        match self.present() {
            Ok(frame) => {
                answer.insert("frame".to_owned(), frame);
            }
            Err(error) => {
                let error: Value =
                    serde_json::from_str(&error).unwrap_or_else(|_| json!({ "error": {} }));
                answer.insert("error".to_owned(), error["error"].clone());
            }
        }
        Ok(Value::Object(answer).to_string())
    }

    /// Draw the gate's document and acknowledge the frame as presented:
    /// the page shows it in the same task. Keeps the frame's targets and
    /// RGBA pixels; on a refusal both stay those of the frame on screen.
    fn present(&mut self) -> Result<Value, String> {
        let (Some((view, renderer)), Some(gate)) = (self.renderer.as_mut(), self.gate.as_mut())
        else {
            return Err(error_json("request", "no document is drawn", Map::new()));
        };
        let labels = Labels::english();
        let token = renderer.draw(gate, &labels).map_err(draw_error)?;
        gate.presented(token).map_err(gate_error)?;
        self.targets = renderer.targets().clone();
        let pixels = renderer.pixels();
        self.rgba.clear();
        self.rgba.reserve(pixels.len() * 4);
        for &pixel in pixels {
            // XRGB8888: 0x00RRGGBB.
            self.rgba.extend_from_slice(&[
                (pixel >> 16) as u8,
                (pixel >> 8) as u8,
                pixel as u8,
                0xFF,
            ]);
        }
        let access = renderer.accessibility();
        let factor = renderer.scale().factor();
        let document = gate.document();
        Ok(json!({
            "width": view.width,
            "height": view.height,
            "scale": f64::from(factor),
            "quarters": (factor * 4.0).round() as u32,
            "scheme": view.scheme.name(),
            "missing": self.missing.name(),
            "screen": document.screen_id(),
            "revision": document.revision(),
            "focused_entry": access::focused_entry(access),
            "access": access::tree(access),
        }))
    }

    /// An outcome as the page shows it: `{"type": "intent", "intent":
    /// <manyui-intent/1>}` for a choice, an item intent or an edit of a
    /// text entry, which a host would receive; `{"type": "confirm"}` (OK on
    /// a screen without choices, the host's Enter), `cancel` (Back or
    /// Escape) or `interrupt`, which a host handles itself; `continue` when
    /// only the focus or the scroll moved.
    fn outcome(&self, outcome: &RasterOutcome) -> Value {
        let event = match outcome {
            RasterOutcome::Continue => return json!({ "type": "continue" }),
            RasterOutcome::Confirm => return json!({ "type": "confirm" }),
            RasterOutcome::Cancel => return json!({ "type": "cancel" }),
            RasterOutcome::Interrupt => return json!({ "type": "interrupt" }),
            RasterOutcome::Select(select) => Event::Choice(select.clone()),
            RasterOutcome::Intent(intent) => Event::Item(intent.clone()),
            RasterOutcome::Entry(intent) => {
                // Only a text entry of the document shown is ever edited:
                // nothing typed for any other widget leaves the module
                // (PG-13).
                let shown = self.gate.as_ref().map(ControllerGate::document);
                if !shown.is_some_and(|document| is_text_entry(document, &intent.widget)) {
                    return json!({ "type": "continue" });
                }
                Event::Entry(intent.clone())
            }
            _ => return json!({ "type": "other" }),
        };
        match manyui_json::encode_event(&event)
            .ok()
            .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        {
            Some(intent) => json!({ "type": "intent", "intent": intent }),
            None => json!({ "type": "other" }),
        }
    }
}

/// The licence notices of the embedded fonts (PG-33): `{"fonts":
/// [{"family", "version", "directory", "licence"}]}`, `licence` being the
/// family's `OFL.txt`, unmodified, as `FONT_NOTICES` gives it.
pub fn notices() -> String {
    let fonts: Vec<Value> = FONT_NOTICES
        .iter()
        .map(|notice| {
            json!({
                "family": notice.family,
                "version": notice.version,
                "directory": notice.directory,
                "licence": notice.licence,
            })
        })
        .collect();
    json!({ "fonts": fonts }).to_string()
}

/// The raster key for a key name; `None` for an insert without text.
fn raster_key(name: KeyName, text: Option<String>) -> Option<RasterKey> {
    Some(match name {
        KeyName::Previous => RasterKey::Previous,
        KeyName::Next => RasterKey::Next,
        KeyName::PreviousZone => RasterKey::PreviousZone,
        KeyName::NextZone => RasterKey::NextZone,
        KeyName::Left => RasterKey::Left,
        KeyName::Right => RasterKey::Right,
        KeyName::SortNext => RasterKey::SortNext,
        KeyName::SortReverse => RasterKey::SortReverse,
        KeyName::ZoomOut => RasterKey::ZoomOut,
        KeyName::LineUp => RasterKey::LineUp,
        KeyName::LineDown => RasterKey::LineDown,
        KeyName::PageUp => RasterKey::PageUp,
        KeyName::PageDown => RasterKey::PageDown,
        KeyName::Top => RasterKey::Top,
        KeyName::Bottom => RasterKey::Bottom,
        KeyName::Activate => RasterKey::Activate,
        KeyName::Cancel => RasterKey::Cancel,
        KeyName::Insert => RasterKey::Edit(TextEdit::Insert(text?)),
        KeyName::Backspace => RasterKey::Edit(TextEdit::Backspace),
        KeyName::Delete => RasterKey::Edit(TextEdit::Delete),
    })
}

/// A time from the page, as the whole milliseconds `Clicks` counts.
fn millis(time_ms: f64) -> u64 {
    if time_ms.is_finite() && time_ms > 0.0 {
        time_ms as u64
    } else {
        0
    }
}

/// Whether `id` is a text entry of `document`, in the body or the footer.
fn is_text_entry(document: &Document, id: &str) -> bool {
    document
        .entries()
        .into_iter()
        .chain(document.footer_entries())
        .any(|entry| matches!(entry.widget, Widget::TextEntry { .. }) && entry.widget.id() == id)
}

/// The request, or the answer refusing it. A serde error is never shown:
/// it may quote the request, and so the text typed.
fn read_request<T: for<'de> Deserialize<'de>>(request: &str) -> Result<T, String> {
    if request.len() > MAX_REQUEST_BYTES {
        return Err(error_json(
            "request",
            "the request is too large",
            Map::new(),
        ));
    }
    serde_json::from_str(request).map_err(|_| {
        error_json(
            "request",
            "the request is not JSON of the expected shape",
            Map::new(),
        )
    })
}

/// `{"error": {"source", "message", …}}`: `source` is `raster` (the
/// renderer or its gate refused), `document` (`manyui-json` refused the
/// document) or `request`.
fn error_json(source: &str, message: &str, extra: Map<String, Value>) -> String {
    let mut error = Map::new();
    error.insert("source".to_owned(), Value::from(source));
    error.insert("message".to_owned(), Value::from(message));
    error.extend(extra);
    json!({ "error": error }).to_string()
}

/// A refusal of the renderer or the gate, with its code.
fn raster_error(code: &str, message: &str, mut extra: Map<String, Value>) -> String {
    extra.insert("code".to_owned(), Value::from(code));
    error_json("raster", message, extra)
}

/// A document `manyui-json` refused: its `Display` and its code and IDs,
/// which name no document text (MUI-018).
fn document_error(error: JsonError) -> String {
    let mut extra = Map::new();
    extra.insert("code".to_owned(), Value::from(error.code()));
    if let Some(widget) = error.widget_id() {
        extra.insert("widget".to_owned(), Value::from(widget));
    }
    if let Some(item) = error.item_id() {
        extra.insert("item".to_owned(), Value::from(item));
    }
    if let Some(name) = error.trait_name() {
        extra.insert("trait".to_owned(), Value::from(name));
    }
    error_json("document", &error.to_string(), extra)
}

/// Why a frame was not drawn: a code, and a missing glyph's script and
/// offset in its field, never the text (MUI-010).
fn draw_error(error: DrawError) -> String {
    let mut extra = Map::new();
    let (code, message) = match error {
        DrawError::OnScreenOnly => (
            "on-screen-only",
            "the raster view refuses content shown on screen only",
        ),
        DrawError::Unsupported => (
            "unsupported",
            "the raster view does not draw a widget of this document",
        ),
        DrawError::MissingGlyph { script, offset } => {
            extra.insert("script".to_owned(), Value::from(script));
            extra.insert("offset".to_owned(), Value::from(offset));
            (
                "missing-glyph",
                "a character has no glyph in the embedded fonts, and missing glyphs are refused",
            )
        }
        DrawError::Bidirectional => (
            "bidirectional",
            "the raster view refuses right-to-left or bidirectional text here",
        ),
        DrawError::ControlCharacter => (
            "control-character",
            "the raster view refuses a control character here",
        ),
        DrawError::TooSmall => ("too-small", "the display is too small for this screen"),
        DrawError::CanvasSize => ("canvas-size", "the canvas size is not drawable"),
        DrawError::Exhausted => ("exhausted", "the gate is closed for good"),
        DrawError::FocusRefused => ("focus-refused", "the gate refused the focused choice"),
        _ => ("refused", "the raster view refused the frame"),
    };
    raster_error(code, message, extra)
}

/// A gate's refusal, as an error.
fn gate_error(error: GateError) -> String {
    raster_error(gate_code(error), "the gate refused the frame", Map::new())
}

/// A gate's refusal, by code.
fn gate_code(error: GateError) -> &'static str {
    match error {
        GateError::NotOnScreen => "not-on-screen",
        GateError::StaleFrame => "stale-frame",
        GateError::UnseenFocus => "unseen-focus",
        GateError::StaleScreen => "stale-screen",
        GateError::Exhausted => "exhausted",
        GateError::UnknownChoice => "unknown-choice",
        _ => "refused",
    }
}

#[cfg(test)]
mod tests;
