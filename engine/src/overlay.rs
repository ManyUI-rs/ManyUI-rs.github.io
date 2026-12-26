// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! The values the page edited as the host of its text entries, over the
//! Values text (PG-03): an overlay, by parameter, which never rewrites the
//! text the person wrote, its comments or its layout.
//!
//! The Values text is read first, so that its errors keep their line and
//! column. When the overlay holds a parameter of the template, the values
//! are then read again from a copy of their table with the overlay's
//! values put in, written one key per line in TOML's inline form: the same
//! reading as any values (TP-15), with no other way in.

use std::collections::BTreeMap;

use manyui_template::{ParamType, Template, Values};
use serde_json::{Map, Value};
use toml::Value as Toml;

use crate::{error_json, template_error, Source};

/// The values of `template`, read from `values` with `overlay` over them.
/// Overlay entries naming no parameter of the template are left out: the
/// template may have changed since they were edited.
pub(crate) fn read(
    template: &Template,
    values: &str,
    overlay: &Map<String, Value>,
) -> Result<Values, String> {
    let read =
        Values::from_toml(template, values).map_err(|error| template_error(Source::Values, &error))?;
    let types: BTreeMap<&str, ParamType> = template.parameters().collect();
    let used: Vec<(&String, &Value)> = overlay
        .iter()
        .filter(|(name, _)| types.contains_key(name.as_str()))
        .collect();
    if used.is_empty() {
        return Ok(read);
    }
    // The values parsed already: this parse succeeds as that one did.
    let mut table: toml::Table = toml::from_str(values).map_err(|_| {
        error_json(Source::Values, "the values are not TOML", None, Map::new())
    })?;
    for (name, value) in used {
        let wrong = || {
            let mut extra = Map::new();
            extra.insert("parameter".to_owned(), Value::from(name.as_str()));
            error_json(
                Source::Overlay,
                &format!("the edited value of parameter `{name}` does not have its type"),
                None,
                extra,
            )
        };
        let edited = match (types[name.as_str()], value) {
            (ParamType::Text | ParamType::OptionalText, Value::String(text)) => {
                Toml::String(text.clone())
            }
            (ParamType::Integer | ParamType::OptionalInteger, Value::Number(number)) => {
                let number = number
                    .as_u64()
                    .and_then(|number| i64::try_from(number).ok())
                    .ok_or_else(wrong)?;
                Toml::Integer(number)
            }
            _ => return Err(wrong()),
        };
        table.insert(name.clone(), edited);
    }
    let mut merged = String::new();
    for (key, value) in &table {
        merged.push_str(&Toml::String(key.clone()).to_string());
        merged.push_str(" = ");
        merged.push_str(&value.to_string());
        merged.push('\n');
    }
    Values::from_toml(template, &merged).map_err(|error| match error {
        // A position in the merged copy would point nowhere the person
        // can see.
        manyui_template::TemplateError::Syntax { .. } => error_json(
            Source::Overlay,
            "the edited values are not TOML",
            None,
            Map::new(),
        ),
        error => template_error(Source::Overlay, &error),
    })
}
