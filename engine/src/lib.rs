// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! The playground's page engine (MUI-067). It fills a `manyui-template/1`
//! template with values read from TOML, and answers the `manyui-document/1`
//! document, or why it was refused, as JSON. The page draws the document
//! with the `web` component, which has its own module.
//!
//! Everything goes through `manyui-template`, `manyui-json` and
//! `manyui-core`, as in a product (PG-11, TP-20): the text typed in the
//! page is data, and this crate adds no check of its own and no way around
//! one.
//!
//! Errors are those of the crates, by their `Display`, which names keys,
//! widget IDs and parameters, never a value (TP-11). A syntax error carries
//! the line and column the `toml` crate gave; the `toml` crate's own
//! `Display`, which prints the source line, is never used (the template
//! crate keeps only its message).
//!
//! The page calls [`fill`] and [`parameters`] with a JSON request; on
//! `wasm32`, the exports of `abi` carry those calls.

use manyui_core::Document;
use manyui_json::JsonError;
use manyui_template::{ParamType, Template, TemplateError, Values};
use serde::Deserialize;
use serde_json::{json, Map, Value};

#[cfg(target_arch = "wasm32")]
mod abi;

/// The largest request, in bytes: a template and its values, each bounded
/// by [`manyui_template::MAX_TEMPLATE_BYTES`], escaped as JSON strings
/// (at most six bytes a byte, `\u00XX`), with room for the rest.
pub const MAX_REQUEST_BYTES: usize = 12 * manyui_template::MAX_TEMPLATE_BYTES + 4096;

/// What [`fill`] reads.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct FillRequest {
    /// The template, `manyui-template/1` TOML.
    template: String,
    /// The values, a TOML table, one key per parameter (TP-15).
    values: String,
    /// The revision the host sets (TP-23); none by default.
    #[serde(default)]
    revision: Option<u64>,
}

/// What [`parameters`] reads.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ParametersRequest {
    template: String,
}

/// Where an error was found, for the page to show it next to its text.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Source {
    /// The request itself: not JSON of the expected shape, or too large.
    Request,
    /// Loading the template (`Template::load`).
    Template,
    /// Reading the values (`Values::from_toml`).
    Values,
    /// Filling the template with the values read (`Template::fill`).
    Fill,
    /// Writing the filled document as `manyui-document/1`.
    Document,
}

impl Source {
    fn name(self) -> &'static str {
        match self {
            Source::Request => "request",
            Source::Template => "template",
            Source::Values => "values",
            Source::Fill => "fill",
            Source::Document => "document",
        }
    }
}

/// Fill a template with its values.
///
/// The request is `{"template": "<TOML>", "values": "<TOML>"}`, with an
/// optional `"revision": n`. The answer is exactly `{"document":` followed
/// by `manyui_json::encode`'s output and `}`, so that the page can take the
/// document's text as written, or `{"error": …}` (see [`error_json`]).
pub fn fill(request: &str) -> String {
    let request: FillRequest = match read_request(request) {
        Ok(request) => request,
        Err(answer) => return answer,
    };
    match fill_toml(&request.template, &request.values, request.revision) {
        Ok(document) => format!("{{\"document\":{document}}}"),
        Err(answer) => answer,
    }
}

/// The template's parameters, by name, so that the page can offer starter
/// values.
///
/// The request is `{"template": "<TOML>"}`. The answer is
/// `{"parameters": [{"name", "type", "member"?, "takes"}, …]}`, sorted by
/// name, where `type` is `text`, `optional_text`, `integer`,
/// `optional_integer`, `boolean`, `widget`, `widgets`, `structured` (with
/// `member`, such as `table.rows`) or `other`, and `takes` the type's
/// description (`a text`), or `{"error": …}`.
pub fn parameters(request: &str) -> String {
    let request: ParametersRequest = match read_request(request) {
        Ok(request) => request,
        Err(answer) => return answer,
    };
    let template = match Template::load(&request.template) {
        Ok(template) => template,
        Err(error) => return template_error(Source::Template, &error),
    };
    let list: Vec<Value> = template
        .parameters()
        .map(|(name, ty)| {
            let (kind, member) = type_name(ty);
            let mut entry = Map::new();
            entry.insert("name".to_owned(), Value::from(name));
            entry.insert("type".to_owned(), Value::from(kind));
            if let Some(member) = member {
                entry.insert("member".to_owned(), Value::from(member));
            }
            entry.insert("takes".to_owned(), Value::from(ty.to_string()));
            Value::Object(entry)
        })
        .collect();
    json!({ "parameters": list }).to_string()
}

/// The request, or the answer refusing it. A serde error is never shown: it
/// may quote the request, and so the text typed (TP-11).
fn read_request<T: for<'de> Deserialize<'de>>(request: &str) -> Result<T, String> {
    if request.len() > MAX_REQUEST_BYTES {
        return Err(error_json(
            Source::Request,
            "the request is too large",
            None,
            Map::new(),
        ));
    }
    serde_json::from_str(request).map_err(|_| {
        error_json(
            Source::Request,
            "the request is not JSON of the expected shape",
            None,
            Map::new(),
        )
    })
}

/// Load, read the values, fill, and write the document; the error's
/// answer otherwise.
fn fill_toml(template: &str, values: &str, revision: Option<u64>) -> Result<String, String> {
    let template =
        Template::load(template).map_err(|error| template_error(Source::Template, &error))?;
    let mut values = Values::from_toml(&template, values)
        .map_err(|error| template_error(Source::Values, &error))?;
    if let Some(revision) = revision {
        values = values.revision(revision);
    }
    let document: Document = template
        .fill(&values)
        .map_err(|error| template_error(Source::Fill, &error))?;
    manyui_json::encode(&document).map_err(|error| json_error(Source::Document, &error))
}

/// The answer for a template error: its `Display`, and its line and
/// column when it has some. A refused document also gives its code and
/// IDs, as `web` gives them.
fn template_error(source: Source, error: &TemplateError) -> String {
    let position = match error {
        TemplateError::Syntax { position, .. } => *position,
        _ => None,
    };
    let extra = match error {
        TemplateError::Document(inner) => json_fields(inner),
        _ => Map::new(),
    };
    error_json(source, &error.to_string(), position, extra)
}

/// The answer for a document `manyui-json` would not write.
fn json_error(source: Source, error: &JsonError) -> String {
    error_json(source, &error.to_string(), None, json_fields(error))
}

/// A refusal's stable code and IDs, which `manyui-json` makes public
/// (MUI-018), never document text.
fn json_fields(error: &JsonError) -> Map<String, Value> {
    let mut fields = Map::new();
    fields.insert("code".to_owned(), Value::from(error.code()));
    if let Some(widget) = error.widget_id() {
        fields.insert("widget".to_owned(), Value::from(widget));
    }
    if let Some(item) = error.item_id() {
        fields.insert("item".to_owned(), Value::from(item));
    }
    if let Some(name) = error.trait_name() {
        fields.insert("trait".to_owned(), Value::from(name));
    }
    fields
}

/// `{"error": {"source", "message", "line"?, "column"?, …}}`: `source` is
/// `request`, `template`, `values`, `fill` or `document`; `line` and
/// `column` count from 1, in the text `source` names (columns in Unicode
/// scalar values, as the template crate counts them).
fn error_json(
    source: Source,
    message: &str,
    position: Option<(usize, usize)>,
    extra: Map<String, Value>,
) -> String {
    let mut error = Map::new();
    error.insert("source".to_owned(), Value::from(source.name()));
    error.insert("message".to_owned(), Value::from(message));
    if let Some((line, column)) = position {
        error.insert("line".to_owned(), Value::from(line));
        error.insert("column".to_owned(), Value::from(column));
    }
    error.extend(extra);
    json!({ "error": error }).to_string()
}

/// A parameter type's name in the answer, and its member for a structured
/// one. `ParamType` may gain variants: those are `other`, with their
/// description in `takes`.
fn type_name(ty: ParamType) -> (&'static str, Option<&'static str>) {
    match ty {
        ParamType::Text => ("text", None),
        ParamType::OptionalText => ("optional_text", None),
        ParamType::Integer => ("integer", None),
        ParamType::OptionalInteger => ("optional_integer", None),
        ParamType::Boolean => ("boolean", None),
        ParamType::Widget => ("widget", None),
        ParamType::Widgets => ("widgets", None),
        ParamType::Structured { member } => ("structured", Some(member)),
        _ => ("other", None),
    }
}

#[cfg(test)]
mod tests;
