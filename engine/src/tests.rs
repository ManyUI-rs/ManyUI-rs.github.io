// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! Native tests of the page engine: `cargo test` in `engine/`.

use std::fs;
use std::path::Path;

use serde_json::{json, Value};

use crate::{fill, parameters};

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
