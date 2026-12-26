// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! The Line mode view (PG-23): a document as `manyui-cli` writes it, with
//! its English labels.
//!
//! By default the lines keep the bidirectional isolation `manyui-cli`
//! emits for a terminal that applies the bidirectional algorithm itself
//! (`terminal_bidi`, MUI-057): logical order, each field in its own
//! isolate, which the browser orders as such a terminal does. Without it,
//! the lines are in visual order, without any bidirectional formatting
//! character, as `manyui-cli` writes them for any other terminal.

use manyui_cli::{render_document_lines, DocumentRenderError, LineOptions};
use manyui_core::Labels;
use serde::Deserialize;
use serde_json::{json, Map, Value};

use crate::{error_json, json_error, read_request, Source};

/// What [`lines`] reads.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LinesRequest {
    /// The document, `manyui-document/1` JSON, as `fill` answered it.
    document: String,
    /// Logical order with isolates (the default), or visual order.
    #[serde(default = "logical")]
    terminal_bidi: bool,
}

fn logical() -> bool {
    true
}

/// Draw a document as lines.
///
/// The request is `{"document": "<manyui-document/1 JSON>"}`, with an
/// optional `"terminal_bidi": false` for visual order. The document is
/// read by `manyui-json` and checked by `manyui-core` again. The answer is
/// `{"lines": "<text>"}`, or `{"error": …}` with `manyui-cli`'s refusal
/// as `code`.
pub fn lines(request: &str) -> String {
    let request: LinesRequest = match read_request(request) {
        Ok(request) => request,
        Err(answer) => return answer,
    };
    let document = match manyui_json::decode(&request.document) {
        Ok(document) => document,
        Err(error) => return json_error(Source::Document, &error),
    };
    let options = LineOptions {
        terminal_bidi: request.terminal_bidi,
        ..LineOptions::default()
    };
    match render_document_lines(&document, &Labels::english(), &options) {
        Ok(text) => json!({ "lines": text }).to_string(),
        Err(error) => {
            let (code, message) = refusal(error);
            let mut extra = Map::new();
            extra.insert("code".to_owned(), Value::from(code));
            error_json(Source::Lines, message, None, extra)
        }
    }
}

/// `manyui-cli`'s refusal, by code and in words. More may come.
fn refusal(error: DocumentRenderError) -> (&'static str, &'static str) {
    match error {
        DocumentRenderError::OnScreenOnly => (
            "on-screen-only",
            "line mode refuses content shown on screen only",
        ),
        DocumentRenderError::UnsupportedControl => (
            "unsupported-control",
            "line mode refuses a control in this text",
        ),
        DocumentRenderError::AmbiguousChoice => (
            "ambiguous-choice",
            "line mode refuses a line that reads like a numbered choice",
        ),
        DocumentRenderError::UnsupportedWidget => (
            "unsupported-widget",
            "line mode does not draw a widget of this document",
        ),
        _ => ("refused", "line mode refused the document"),
    }
}
