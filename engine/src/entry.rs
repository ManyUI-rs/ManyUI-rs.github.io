// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! Text entries hosted by the page (PG-03, MUI-048).
//!
//! The page acts as the host: the web component sends each edit of a text
//! entry as a `manyui-intent/1` event, never applying it itself. The engine
//! checks the event against the document shown
//! (`Document::check_entry_intent`), applies it with `TextEdit::apply` to
//! the entry's value and caret as shown, and puts the result in the
//! overlay, under the parameters the entry's `value` and `caret` name in
//! the template (TP-10b). It then fills the template again, with the
//! overlay over the values, at the revision the page gives: every edit,
//! applied, clipped or refused, is answered with exactly one new revision
//! of the screen, as the web component's host contract asks.
//!
//! Only a `text_entry` is ever edited: `check_entry_intent` refuses any
//! other widget, so a secret entry's characters (MUI-047) can never reach
//! the overlay. The web component never makes a secret entry editable.

use std::collections::BTreeMap;

use manyui_core::{Document, EntryIntent, IntentError, Widget};
use manyui_json::Event;
use manyui_template::{ParamType, Template};
use serde::Deserialize;
use serde_json::{json, Map, Value};
use toml::Value as Toml;

use crate::{encode, error_json, fill_document, json_error, read_request, template_error, Source};

/// What [`entry`] reads.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct EntryRequest {
    /// The template and the values text, as for `fill`.
    template: String,
    values: String,
    /// The overlay so far, by parameter.
    #[serde(default)]
    overlay: Map<String, Value>,
    /// The revision of the document that answers this edit: a new one.
    revision: u64,
    /// The document shown, `manyui-document/1` JSON, as the page last drew
    /// it; when absent, the template filled with the values and overlay at
    /// the intent's revision.
    #[serde(default)]
    document: Option<String>,
    /// The event the web component gave, `manyui-intent/1`.
    intent: Value,
}

/// An edit applied.
struct Edited {
    value_parameter: String,
    caret_parameter: String,
    value: String,
    caret: u32,
    clipped: bool,
}

/// Apply an entry intent, and fill again.
///
/// The request is `{"template", "values", "overlay", "revision", "document"?,
/// "intent"}`. The answer is `{"widget", "overlay", "document_text",
/// "parameter"?, "clipped"?, "refused"?}`: the overlay with the edit
/// applied (unchanged when refused), and the document filled at
/// `revision`, its text as `manyui_json::encode` wrote it, in a string.
/// `parameter` names the value's parameter and `clipped` says whether an
/// insert was cut to fit; `refused` is `{"code"}` when the intent does not
/// apply (`stale-screen`, `stale-revision`, `unknown-widget`, `disabled`,
/// `invalid-text`, `invalid-caret`, `not-a-parameter` or `no-action`), and
/// the screen is then answered unchanged, at the new revision. Or
/// `{"error": …}` when no document can be filled.
pub fn entry(request: &str) -> String {
    let request: EntryRequest = match read_request(request) {
        Ok(request) => request,
        Err(answer) => return answer,
    };
    match answer(&request) {
        Ok(answer) | Err(answer) => answer,
    }
}

fn answer(request: &EntryRequest) -> Result<String, String> {
    let template = Template::load(&request.template)
        .map_err(|error| template_error(Source::Template, &error))?;
    let event = manyui_json::decode_event(&request.intent.to_string())
        .map_err(|error| json_error(Source::Intent, &error))?;
    let Event::Entry(intent) = event else {
        return Err(error_json(
            Source::Intent,
            "not an edit of a text entry",
            None,
            Map::new(),
        ));
    };
    let shown = match &request.document {
        Some(text) => {
            manyui_json::decode(text).map_err(|error| json_error(Source::Document, &error))?
        }
        None => fill_document(
            &template,
            &request.values,
            &request.overlay,
            intent.revision,
        )?,
    };
    let mut overlay = request.overlay.clone();
    let mut result = Map::new();
    result.insert("widget".to_owned(), Value::from(intent.widget.as_str()));
    match edit(&template, &request.template, &shown, &intent) {
        Ok(edited) => {
            result.insert(
                "parameter".to_owned(),
                Value::from(edited.value_parameter.as_str()),
            );
            result.insert("clipped".to_owned(), Value::from(edited.clipped));
            overlay.insert(edited.value_parameter, Value::from(edited.value));
            overlay.insert(edited.caret_parameter, Value::from(edited.caret));
        }
        Err(code) => {
            result.insert("refused".to_owned(), json!({ "code": code }));
        }
    }
    let document = fill_document(
        &template,
        &request.values,
        &overlay,
        Some(request.revision),
    )?;
    result.insert("document_text".to_owned(), Value::from(encode(&document)?));
    result.insert("overlay".to_owned(), Value::Object(overlay));
    Ok(Value::Object(result).to_string())
}

/// Check the intent against the document shown and apply it; the code of
/// the refusal otherwise.
fn edit(
    template: &Template,
    source: &str,
    shown: &Document,
    intent: &EntryIntent,
) -> Result<Edited, &'static str> {
    shown.check_entry_intent(intent).map_err(intent_code)?;
    let (value_parameter, caret_parameter) =
        entry_parameters(template, source, &intent.widget).ok_or("not-a-parameter")?;
    let Some(Widget::TextEntry {
        value,
        caret,
        max_length,
        ..
    }) = text_entry(shown, &intent.widget)
    else {
        return Err("unknown-widget");
    };
    let applied = intent.edit.apply(value, *caret, *max_length);
    Ok(Edited {
        value_parameter,
        caret_parameter,
        value: applied.value,
        caret: applied.caret,
        clipped: applied.clipped,
    })
}

/// The text entry `id` of the document, in the body or the footer.
fn text_entry<'a>(document: &'a Document, id: &str) -> Option<&'a Widget> {
    document
        .entries()
        .into_iter()
        .chain(document.footer_entries())
        .map(|entry| entry.widget)
        .find(|widget| matches!(widget, Widget::TextEntry { .. }) && widget.id() == id)
}

/// The parameters that the `value` and `caret` of the text entry `id` name
/// in the template (TP-10b): a text and an integer. `None` when the entry
/// is not one of the template's `[[widget]]` or `[[footer]]` tables, such
/// as an entry given whole by a widget parameter, whose value the page
/// cannot edit without rewriting a structured value.
fn entry_parameters(template: &Template, source: &str, id: &str) -> Option<(String, String)> {
    let types: BTreeMap<&str, ParamType> = template.parameters().collect();
    // The template loaded: this parse succeeds as the loader's did.
    let table: toml::Table = toml::from_str(source).ok()?;
    for key in ["widget", "footer"] {
        let Some(tables) = table.get(key).and_then(Toml::as_array) else {
            continue;
        };
        for widget in tables.iter().filter_map(Toml::as_table) {
            let is = |key: &str, text: &str| widget.get(key).and_then(Toml::as_str) == Some(text);
            if !(is("type", "text_entry") && is("id", id)) {
                continue;
            }
            let parameter = |key: &str| -> Option<String> {
                let name = widget.get(key)?.as_table()?.get("param")?.as_str()?;
                Some(name.to_owned())
            };
            let (value, caret) = (parameter("value")?, parameter("caret")?);
            let typed = types.get(value.as_str()) == Some(&ParamType::Text)
                && types.get(caret.as_str()) == Some(&ParamType::Integer);
            return typed.then_some((value, caret));
        }
    }
    None
}

/// The code of an intent refused, as `web` names them.
fn intent_code(error: IntentError) -> &'static str {
    match error {
        IntentError::StaleScreen => "stale-screen",
        IntentError::StaleRevision => "stale-revision",
        IntentError::UnknownWidget => "unknown-widget",
        IntentError::Disabled => "disabled",
        IntentError::InvalidText => "invalid-text",
        IntentError::InvalidCaret => "invalid-caret",
        _ => "no-action",
    }
}
