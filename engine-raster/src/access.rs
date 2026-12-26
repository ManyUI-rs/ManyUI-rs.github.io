// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! The accessibility tree of the frame on screen, as JSON, for the page's
//! DOM mirror (PG-35): what `manyui-raster` builds for AccessKit on the
//! desktop, from the public document only. A masked field says its label
//! and how many characters, never content, which the renderer never has.

use manyui_raster::{AccessNode, AccessTree, Role};
use serde_json::{json, Map, Value};

/// `{"focus": "<key>" | null, "nodes": [{…}]}`, the window first; each
/// node's `children` are indices into `nodes`.
pub(crate) fn tree(tree: &AccessTree) -> Value {
    let nodes: Vec<Value> = tree.nodes().iter().map(node).collect();
    json!({
        "focus": tree.focus().map(|node| node.key.as_str()),
        "nodes": nodes,
    })
}

/// The widget ID of the focused text entry, if a text entry has the
/// focus: the page's switch for text input, as
/// `RasterController::focused_entry` is a platform's, which the gate does
/// not lend out. Its node's key is `widget:<id>`.
pub(crate) fn focused_entry(tree: &AccessTree) -> Option<&str> {
    tree.focus()
        .filter(|node| node.focused && node.role == Role::TextInput)
        .and_then(|node| node.key.strip_prefix("widget:"))
}

/// `{"key", "role", "name", "value"?, "description"?, "bounds"?: [x, y,
/// width, height], "offscreen", "focused", "disabled", "selected"?,
/// "expanded"?, "checked"?, "level"?, "position"?: [n, of], "rows"?,
/// "columns"?, "caret"?, "children"}`, bounds in frame pixels.
fn node(node: &AccessNode) -> Value {
    let mut out = Map::new();
    out.insert("key".to_owned(), Value::from(node.key.as_str()));
    out.insert("role".to_owned(), Value::from(role(node.role)));
    out.insert("name".to_owned(), Value::from(node.name.as_str()));
    if let Some(value) = &node.value {
        out.insert("value".to_owned(), Value::from(value.as_str()));
    }
    if let Some(description) = &node.description {
        out.insert("description".to_owned(), Value::from(description.as_str()));
    }
    if let Some(bounds) = node.bounds {
        out.insert(
            "bounds".to_owned(),
            json!([bounds.x, bounds.y, bounds.width, bounds.height]),
        );
    }
    out.insert("offscreen".to_owned(), Value::from(node.offscreen));
    out.insert("focused".to_owned(), Value::from(node.focused));
    out.insert("disabled".to_owned(), Value::from(node.disabled));
    if let Some(selected) = node.selected {
        out.insert("selected".to_owned(), Value::from(selected));
    }
    if let Some(expanded) = node.expanded {
        out.insert("expanded".to_owned(), Value::from(expanded));
    }
    if let Some(checked) = node.checked {
        out.insert("checked".to_owned(), Value::from(checked));
    }
    if let Some(level) = node.level {
        out.insert("level".to_owned(), Value::from(level));
    }
    if let Some((at, of)) = node.position {
        out.insert("position".to_owned(), json!([at, of]));
    }
    if let Some(rows) = node.rows {
        out.insert("rows".to_owned(), Value::from(rows));
    }
    if let Some(columns) = node.columns {
        out.insert("columns".to_owned(), Value::from(columns));
    }
    if let Some(caret) = node.caret {
        out.insert("caret".to_owned(), Value::from(caret));
    }
    out.insert("children".to_owned(), json!(node.children));
    Value::Object(out)
}

/// A role's name, as the page maps it to ARIA. `Role` may gain variants:
/// those are `other`.
fn role(role: Role) -> &'static str {
    match role {
        Role::Window => "window",
        Role::Heading => "heading",
        Role::Text => "text",
        Role::Group => "group",
        Role::Link => "link",
        Role::Button => "button",
        Role::ListItem => "list_item",
        Role::Progress => "progress",
        Role::MaskedField => "masked_field",
        Role::Tree => "tree",
        Role::TreeItem => "tree_item",
        Role::Table => "table",
        Role::Row => "row",
        Role::Cell => "cell",
        Role::ColumnHeader => "column_header",
        Role::Tiles => "tiles",
        Role::Tile => "tile",
        Role::Drawing => "drawing",
        Role::Instrument => "instrument",
        Role::TextInput => "text_input",
        _ => "other",
    }
}
