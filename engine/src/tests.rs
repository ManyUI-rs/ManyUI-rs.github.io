// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! Native tests of the page engine: `cargo test` in `engine/`.

use std::fs;
use std::path::Path;

use serde_json::{json, Value};

use crate::{entry, fill, lines, parameters};

const ABOUT: &str = r#"# A comment before the format.
format = "manyui-template/1"
screen_id = "about"
title = "About"

[[widget]]
type = "group"
id = "main"
label = ""

[[widget]]
in = "main"
type = "text"
id = "version"
text = { param = "version" }
"#;

fn request(template: &str, values: &str) -> String {
    json!({ "template": template, "values": values }).to_string()
}

fn parse(answer: &str) -> Value {
    serde_json::from_str(answer).expect("the answer is JSON")
}

#[test]
fn a_filled_template_answers_its_document_as_written() {
    let answer = fill(&request(ABOUT, "version = \"1.2.0\"\n"));
    assert!(answer.starts_with("{\"document\":"), "{answer}");
    assert!(answer.ends_with('}'));
    // The document's text is encode's output, whole and in its order.
    let text = &answer["{\"document\":".len()..answer.len() - 1];
    assert!(
        text.starts_with("{\"version\":\"manyui-document/1\""),
        "{text}"
    );
    let document = parse(text);
    assert_eq!(document["screen_id"], "about");
    assert_eq!(document["root"]["children"][0]["text"], "1.2.0");
    assert!(document.get("revision").is_none());
}

#[test]
fn the_revision_is_the_one_the_page_sets() {
    let answer =
        fill(&json!({ "template": ABOUT, "values": "version = \"1\"", "revision": 3 }).to_string());
    assert_eq!(parse(&answer)["document"]["revision"], 3);
}

#[test]
fn a_template_syntax_error_has_its_line_and_column_and_quotes_nothing() {
    let broken = ABOUT.replace("title = \"About\"", "title = \"Secret-Value");
    let answer = parse(&fill(&request(&broken, "version = \"1\"")));
    let error = &answer["error"];
    assert_eq!(error["source"], "template");
    assert_eq!(error["line"], 4, "{error}");
    assert!(error["column"].as_u64().is_some_and(|column| column >= 1));
    let message = error["message"].as_str().expect("a message");
    assert!(message.starts_with("not TOML at line 4"), "{message}");
    assert!(!message.contains("Secret-Value"), "{message}");
}

#[test]
fn a_values_syntax_error_names_the_values() {
    let answer = parse(&fill(&request(ABOUT, "# values\nversion = = 1\n")));
    let error = &answer["error"];
    assert_eq!(error["source"], "values");
    assert_eq!(error["line"], 2, "{error}");
}

#[test]
fn a_missing_parameter_is_named_without_a_position() {
    let answer = parse(&fill(&request(ABOUT, "")));
    let error = &answer["error"];
    assert_eq!(error["source"], "values");
    assert_eq!(error["message"], "missing parameter `version`");
    assert!(error.get("line").is_none());
    assert!(error.get("column").is_none());
}

#[test]
fn a_wrong_type_names_the_parameter_never_the_value() {
    let answer = parse(&fill(&request(ABOUT, "version = 1234567")));
    let error = &answer["error"];
    assert_eq!(error["source"], "values");
    let message = error["message"].as_str().expect("a message");
    assert!(message.contains("`version`"), "{message}");
    assert!(!message.contains("1234567"), "{message}");
}

#[test]
fn a_refused_template_is_refused_before_the_values() {
    let answer = parse(&fill(&request("title = \"x\"\n", "version = \"1\"")));
    assert_eq!(answer["error"]["source"], "template");
}

#[test]
fn a_request_of_another_shape_is_refused_without_quoting_it() {
    for bad in [
        "not json",
        r#"{"template": "x"}"#,
        r#"{"template": "x", "values": "", "other": "Secret-Value"}"#,
        r#"{"template": 1, "values": "Secret-Value"}"#,
    ] {
        let answer = parse(&fill(bad));
        assert_eq!(answer["error"]["source"], "request", "{bad}");
        assert!(!answer.to_string().contains("Secret-Value"), "{bad}");
    }
    let answer = parse(&parameters("[]"));
    assert_eq!(answer["error"]["source"], "request");
}

#[test]
fn parameters_are_listed_by_name_with_their_types() {
    let template = r#"format = "manyui-template/1"
screen_id = "list"
title = { param = "title" }

[[widget]]
type = "group"
id = "main"
label = ""

[[widget]]
in = "main"
type = "table"
id = "disks"
columns = [{ header = "Model", align = "start" }]
rows = { param = "disks" }
focused = { param = "focused" }
"#;
    let answer = parse(&parameters(&json!({ "template": template }).to_string()));
    let list = answer["parameters"].as_array().expect("a list");
    let names: Vec<&str> = list.iter().filter_map(|p| p["name"].as_str()).collect();
    assert_eq!(names, ["disks", "focused", "title"]);
    assert_eq!(list[0]["type"], "structured");
    assert_eq!(list[0]["member"], "table.rows");
    assert_eq!(list[1]["type"], "optional_text");
    assert_eq!(list[2]["type"], "text");
    assert_eq!(list[2]["takes"], "a text");
    assert!(list[2].get("member").is_none());
}

#[test]
fn parameters_of_a_refused_template_give_the_error() {
    let answer = parse(&parameters(
        &json!({ "template": "format = 1" }).to_string(),
    ));
    assert_eq!(answer["error"]["source"], "template");
}

/// Every example of the site's gallery fills through the engine, as the
/// page fills it: the copies in `playground/gallery` are those of
/// manyui-template's fixtures (scripts/gallery.py checks), and this checks
/// the index and the engine together.
#[test]
fn every_gallery_example_fills() {
    let gallery = Path::new(env!("CARGO_MANIFEST_DIR")).join("../playground/gallery");
    let index: Value = serde_json::from_str(
        &fs::read_to_string(gallery.join("index.json")).expect("the gallery's index"),
    )
    .expect("the index is JSON");
    let examples = index["examples"].as_array().expect("a list of examples");
    assert!(examples.len() >= 17, "{} examples", examples.len());
    for example in examples {
        let read = |key: &str| {
            let name = example[key].as_str().expect("a file name");
            fs::read_to_string(gallery.join(name)).expect("a gallery file")
        };
        let answer = fill(&request(&read("template"), &read("values")));
        assert!(
            answer.starts_with("{\"document\":"),
            "{}: {answer}",
            example["id"]
        );
    }
}

// Text entries hosted by the page (PG-03, PG-13).

const FORM: &str = r#"format = "manyui-template/1"
screen_id = "form"
title = "Form"

[[widget]]
type = "group"
id = "main"
label = ""

[[widget]]
in = "main"
type = "text_entry"
id = "name"
label = "Name"
value = { param = "name" }
caret = { param = "name_caret" }
max_length = 5
enabled = true

[[widget]]
in = "main"
type = "secret_entry"
id = "pass"
label = "Passphrase"
length = { param = "pass_length" }
cursor = false
"#;

const FORM_VALUES: &str =
    "# The person's comment stays.\nname = \"abc\"\nname_caret = 3\npass_length = 0\n";

/// The form filled at `revision` with `overlay`: the document's text.
fn form(overlay: Value, revision: u64) -> String {
    let answer = fill(
        &json!({ "template": FORM, "values": FORM_VALUES, "overlay": overlay, "revision": revision })
            .to_string(),
    );
    assert!(answer.starts_with("{\"document\":"), "{answer}");
    answer["{\"document\":".len()..answer.len() - 1].to_owned()
}

fn intent(widget: &str, revision: u64, edit: Value) -> Value {
    json!({
        "type": "entry",
        "version": "manyui-intent/1",
        "screen_id": "form",
        "revision": revision,
        "widget": widget,
        "edit": edit,
    })
}

/// Send `intent` on the form shown at `shown` with `overlay`, answered at
/// `shown + 1`.
fn edit(overlay: Value, shown: u64, intent: Value) -> Value {
    let document = form(overlay.clone(), shown);
    parse(&entry(
        &json!({
            "template": FORM,
            "values": FORM_VALUES,
            "overlay": overlay,
            "revision": shown + 1,
            "document": document,
            "intent": intent,
        })
        .to_string(),
    ))
}

/// The text entry `name` of a document's text.
fn name_entry(document_text: &Value) -> Value {
    let document = parse(document_text.as_str().expect("the document's text"));
    document["root"]["children"][0].clone()
}

#[test]
fn an_insert_goes_into_the_overlay_and_is_answered_at_the_new_revision() {
    let answer = edit(json!({}), 1, intent("name", 1, json!({ "insert": "d" })));
    assert!(answer.get("error").is_none(), "{answer}");
    assert_eq!(answer["widget"], "name");
    assert_eq!(answer["parameter"], "name");
    assert_eq!(answer["clipped"], false);
    assert_eq!(
        answer["overlay"],
        json!({ "name": "abcd", "name_caret": 4 })
    );
    let document = parse(answer["document_text"].as_str().expect("a text"));
    assert_eq!(document["revision"], 2);
    let entry = &document["root"]["children"][0];
    assert_eq!(entry["value"], "abcd");
    assert_eq!(entry["caret"], 4);
}

#[test]
fn a_backspace_composes_on_the_overlay() {
    let overlay = json!({ "name": "abcd", "name_caret": 4 });
    let answer = edit(overlay, 2, intent("name", 2, json!("backspace")));
    assert_eq!(answer["overlay"], json!({ "name": "abc", "name_caret": 3 }));
    let entry = name_entry(&answer["document_text"]);
    assert_eq!(entry["value"], "abc");
}

#[test]
fn a_caret_move_changes_only_the_caret() {
    let answer = edit(json!({}), 1, intent("name", 1, json!({ "caret": "left" })));
    assert_eq!(answer["overlay"], json!({ "name": "abc", "name_caret": 2 }));
    let answer = edit(json!({}), 1, intent("name", 1, json!({ "caret": "home" })));
    assert_eq!(answer["overlay"]["name_caret"], 0);
    let answer = edit(
        json!({}),
        1,
        intent("name", 1, json!({ "caret": { "to": 1 } })),
    );
    assert_eq!(answer["overlay"]["name_caret"], 1);
}

#[test]
fn an_insert_is_clipped_to_the_maximum_length() {
    let answer = edit(json!({}), 1, intent("name", 1, json!({ "insert": "defg" })));
    assert_eq!(answer["clipped"], true);
    assert_eq!(answer["overlay"]["name"], "abcde");
}

#[test]
fn a_refused_intent_is_answered_with_the_screen_unchanged_at_a_new_revision() {
    // A caret move to a position is bound to the revision shown.
    let answer = edit(
        json!({}),
        2,
        intent("name", 1, json!({ "caret": { "to": 1 } })),
    );
    assert_eq!(answer["refused"]["code"], "stale-revision");
    assert_eq!(answer["overlay"], json!({}));
    let document = parse(answer["document_text"].as_str().expect("a text"));
    assert_eq!(document["revision"], 3);
    assert_eq!(document["root"]["children"][0]["value"], "abc");

    let answer = edit(
        json!({}),
        1,
        intent("name", 1, json!({ "insert": "\u{7}" })),
    );
    assert_eq!(answer["refused"]["code"], "invalid-text");
    let answer = edit(json!({}), 1, intent("other", 1, json!({ "insert": "a" })));
    assert_eq!(answer["refused"]["code"], "unknown-widget");
    let mut stale = intent("name", 1, json!({ "insert": "a" }));
    stale["screen_id"] = json!("another");
    let answer = edit(json!({}), 1, stale);
    assert_eq!(answer["refused"]["code"], "stale-screen");
}

#[test]
fn a_secret_entry_is_never_edited_and_its_characters_never_kept() {
    let answer = edit(json!({}), 1, intent("pass", 1, json!({ "insert": "Zq9" })));
    assert_eq!(answer["refused"]["code"], "unknown-widget");
    assert_eq!(answer["overlay"], json!({}));
    assert!(!answer.to_string().contains("Zq9"), "{answer}");
}

#[test]
fn an_event_that_is_not_an_entry_intent_is_refused() {
    let choice = json!({ "type": "choice", "version": "manyui-intent/1", "screen_id": "form", "choice": "ok" });
    let answer = edit(json!({}), 1, choice);
    assert_eq!(answer["error"]["source"], "intent");
    let answer = edit(json!({}), 1, json!({ "type": "entry" }));
    assert_eq!(answer["error"]["source"], "intent");
}

#[test]
fn without_the_document_shown_the_engine_fills_it() {
    let answer = parse(&entry(
        &json!({
            "template": FORM,
            "values": FORM_VALUES,
            "revision": 2,
            "intent": intent("name", 1, json!({ "insert": "d" })),
        })
        .to_string(),
    ));
    assert_eq!(answer["overlay"]["name"], "abcd");
}

#[test]
fn the_overlay_is_over_the_values_and_ignores_parameters_the_template_lacks() {
    let text = form(json!({ "name": "zz", "name_caret": 2, "gone": "x" }), 1);
    let entry = &parse(&text)["root"]["children"][0];
    assert_eq!(entry["value"], "zz");
    assert_eq!(entry["caret"], 2);
}

#[test]
fn an_overlay_of_the_wrong_type_is_refused_by_name() {
    let answer = parse(&fill(
        &json!({ "template": FORM, "values": FORM_VALUES, "overlay": { "name_caret": "x" } })
            .to_string(),
    ));
    assert_eq!(answer["error"]["source"], "overlay");
    assert_eq!(answer["error"]["parameter"], "name_caret");
}

// The overlay of a simulated host (MUI-067, simulated hosts): booleans,
// structured values and the absent marker, read as the Values are.

const MACHINE: &str = r#"format = "manyui-template/1"
screen_id = "machine"
title = "Machine"

[[widget]]
type = "group"
id = "main"
label = ""

[[widget]]
in = "main"
type = "instrument"
id = "lamp"
kind = "led"
name = "Running"
text = { param = "lamp_text" }
traits = { param = "lamp" }

[[widget]]
in = "main"
type = "text_entry"
id = "setpoint"
label = "Setpoint"
value = { param = "setpoint" }
caret = { param = "setpoint_caret" }
max_length = 3
enabled = true
error = { param = "setpoint_error" }

[[widget]]
in = "main"
type = "choice"
id = "start"
label = "Start"
enabled = { param = "start_enabled" }
"#;

const MACHINE_VALUES: &str = "lamp_text = \"Off\"\nlamp = { value = false }\nsetpoint = \"120\"\n\
     setpoint_caret = 3\nsetpoint_error = { absent = true }\nstart_enabled = true\n";

/// The machine filled with `overlay`: the answer, parsed.
fn machine(overlay: Value) -> Value {
    parse(&fill(
        &json!({ "template": MACHINE, "values": MACHINE_VALUES, "overlay": overlay, "revision": 2 })
            .to_string(),
    ))
}

#[test]
fn a_simulated_host_overlays_booleans_traits_and_optional_texts() {
    let answer = machine(json!({
        "start_enabled": false,
        "lamp": { "value": true },
        "lamp_text": "On",
        "setpoint_error": "From 10 to 200",
    }));
    let children = &answer["document"]["root"]["children"];
    assert_eq!(children[0]["traits"], json!({ "value": true }), "{answer}");
    assert_eq!(children[0]["text"], "On");
    assert_eq!(children[1]["error"], "From 10 to 200");
    assert_eq!(children[2]["enabled"], false);
    assert_eq!(answer["document"]["revision"], 2);
}

#[test]
fn the_absent_marker_clears_an_optional_text() {
    let shown = machine(json!({ "setpoint_error": "From 10 to 200" }));
    assert_eq!(shown["document"]["root"]["children"][1]["error"], "From 10 to 200");
    let cleared = machine(json!({ "setpoint_error": { "absent": true } }));
    let entry = &cleared["document"]["root"]["children"][1];
    assert!(entry.get("error").is_none(), "{cleared}");
}

#[test]
fn an_overlay_value_of_another_type_or_null_is_refused_by_name() {
    for (name, value) in [
        ("start_enabled", json!("no")),
        ("start_enabled", json!({ "absent": true })),
        ("lamp", json!(null)),
        ("lamp_text", json!(true)),
        ("setpoint_error", json!({ "absent": false })),
    ] {
        let answer = machine(json!({ name: value }));
        assert_eq!(answer["error"]["source"], "overlay", "{name}: {answer}");
        assert_eq!(answer["error"]["parameter"], name, "{answer}");
    }
}

#[test]
fn a_structured_overlay_is_checked_as_the_values_are() {
    // A trait the led does not have: refused by manyui-core when filling,
    // as the same table in the Values would be.
    let answer = machine(json!({ "lamp": { "value": true, "needle": 1 } }));
    assert!(answer.get("error").is_some(), "{answer}");
    assert!(answer.get("document").is_none());
}

#[test]
fn values_errors_keep_their_position_with_an_overlay() {
    let answer = parse(&fill(
        &json!({ "template": FORM, "values": "name = = 1\n", "overlay": { "name": "a" } })
            .to_string(),
    ));
    assert_eq!(answer["error"]["source"], "values");
    assert_eq!(answer["error"]["line"], 1);
}

#[test]
fn a_fill_error_names_its_parameter() {
    let answer = parse(&fill(&request(ABOUT, "")));
    assert_eq!(answer["error"]["parameter"], "version");
    let answer = parse(&fill(&request(ABOUT, "version = 1")));
    assert_eq!(answer["error"]["parameter"], "version");
}

// Line mode (PG-23).

fn gallery_document(name: &str) -> String {
    let gallery = Path::new(env!("CARGO_MANIFEST_DIR")).join("../playground/gallery");
    let read = |file: String| fs::read_to_string(gallery.join(file)).expect("a gallery file");
    let answer = fill(&request(
        &read(format!("{name}.toml")),
        &read(format!("{name}.values.toml")),
    ));
    assert!(answer.starts_with("{\"document\":"), "{name}: {answer}");
    answer["{\"document\":".len()..answer.len() - 1].to_owned()
}

fn lines_of(document: &str, terminal_bidi: bool) -> String {
    let answer = parse(&lines(
        &json!({ "document": document, "terminal_bidi": terminal_bidi }).to_string(),
    ));
    answer["lines"]
        .as_str()
        .unwrap_or_else(|| panic!("{answer}"))
        .to_owned()
}

#[test]
fn line_mode_draws_the_settings_form() {
    let text = lines_of(&gallery_document("settings"), false);
    for expected in [
        "Settings",
        "Device name",
        "node-a",
        "Time server",
        "Follow the system",
    ] {
        assert!(text.contains(expected), "{expected}: {text}");
    }
}

#[test]
fn line_mode_keeps_its_isolates_for_right_to_left_text_or_writes_visual_order() {
    let document = gallery_document("right-to-left");
    let logical = lines_of(&document, true);
    assert!(logical.contains("الإعدادات"), "{logical}");
    assert!(
        logical
            .chars()
            .any(|c| ('\u{2066}'..='\u{2069}').contains(&c)),
        "no isolate: {logical}"
    );
    let visual = lines_of(&document, false);
    assert!(visual.contains("English"), "{visual}");
    assert!(
        !visual.chars().any(manyui_core::is_bidi_control),
        "a formatting character in visual order: {visual}"
    );
}

#[test]
fn line_mode_is_logical_by_default_and_refuses_what_is_not_a_document() {
    let document = gallery_document("right-to-left");
    let answer = parse(&lines(&json!({ "document": document }).to_string()));
    assert_eq!(
        answer["lines"].as_str(),
        Some(lines_of(&document, true).as_str())
    );
    let answer = parse(&lines(&json!({ "document": "{}" }).to_string()));
    assert_eq!(answer["error"]["source"], "document");
}
