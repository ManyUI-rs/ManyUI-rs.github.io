// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! The raster module natively: documents drawn into RGBA pixels, missing
//! glyphs refused or replaced, refusals without text, keys and the pointer
//! through the gate, and a secret entry's characters never answered.

use super::*;
use manyui_core::{Choice, EntryIntent};
use serde_json::json;

const WIDTH: u32 = 1024;
const HEIGHT: u32 = 768;
/// Characters that must never come back from the module.
const SECRET: &str = "Zq9secret";

fn screen(id: &str, children: Vec<Widget>) -> Document {
    Document::new(
        id.into(),
        "Playground".into(),
        Widget::Group {
            id: "root".into(),
            label: String::new(),
            children,
        },
    )
    .unwrap()
}

fn text(id: &str, text: &str) -> Widget {
    Widget::Text {
        id: id.into(),
        text: text.into(),
    }
}

fn choice(id: &str) -> Widget {
    Widget::Choice(Choice {
        id: id.into(),
        label: id.into(),
        enabled: true,
    })
}

fn entry(id: &str, value: &str) -> Widget {
    Widget::TextEntry {
        id: id.into(),
        label: "Name".into(),
        value: value.into(),
        caret: value.chars().count() as u32,
        max_length: 63,
        enabled: true,
        error: None,
    }
}

fn secret(id: &str, length: u32) -> Widget {
    Widget::SecretEntry {
        id: id.into(),
        label: "Passphrase".into(),
        repeat: None,
        length,
        cursor: true,
    }
}

fn request(document: &Document, scheme: &str, missing: &str) -> String {
    json!({
        "document": manyui_json::encode(document).unwrap(),
        "scheme": scheme,
        "missing": missing,
        "width": WIDTH,
        "height": HEIGHT,
    })
    .to_string()
}

fn parse(answer: &str) -> Value {
    serde_json::from_str(answer).unwrap()
}

fn draw(session: &mut Session, document: &Document, missing: &str) -> Value {
    parse(&session.draw(&request(document, "light", missing)))
}

fn key(session: &mut Session, name: &str) -> Value {
    parse(&session.key(&json!({ "key": name }).to_string()))
}

fn insert(session: &mut Session, text: &str) -> (String, Value) {
    let answer = session.key(&json!({ "key": "insert", "text": text }).to_string());
    let value = parse(&answer);
    (answer, value)
}

/// The centre of the node `key` of a frame, in frame pixels.
fn centre(frame: &Value, key: &str) -> (f64, f64) {
    let node = frame["access"]["nodes"]
        .as_array()
        .unwrap()
        .iter()
        .find(|node| node["key"] == key)
        .unwrap_or_else(|| panic!("no node {key}"));
    let bounds: Vec<f64> = node["bounds"]
        .as_array()
        .unwrap()
        .iter()
        .map(|n| n.as_f64().unwrap())
        .collect();
    (bounds[0] + bounds[2] / 2.0, bounds[1] + bounds[3] / 2.0)
}

fn click(session: &mut Session, (x, y): (f64, f64)) -> Value {
    let down = parse(
        &session.pointer(&json!({ "type": "down", "x": x, "y": y, "time_ms": 1000.0 }).to_string()),
    );
    assert!(down.get("frame").is_some(), "{down}");
    parse(&session.pointer(&json!({ "type": "up", "x": x, "y": y, "time_ms": 1050.0 }).to_string()))
}

#[test]
fn a_document_draws() {
    let mut session = Session::new();
    let answer = draw(
        &mut session,
        &screen("s", vec![text("t", "Hello"), choice("a"), choice("b")]),
        "replace",
    );
    let frame = &answer["frame"];
    assert_eq!(frame["width"], WIDTH, "{answer}");
    assert_eq!(frame["height"], HEIGHT);
    assert_eq!(frame["quarters"], 4);
    assert_eq!(frame["screen"], "s");
    assert_eq!(frame["missing"], "replace");
    let nodes = frame["access"]["nodes"].as_array().unwrap();
    assert_eq!(nodes[0]["role"], "window");
    // The text as drawn, which may hold its isolate's marks.
    assert!(nodes.iter().any(|node| node["name"]
        .as_str()
        .is_some_and(|name| name.contains("Hello"))));
    assert_eq!(frame["focused_entry"], Value::Null);
}

#[test]
fn the_pixels_are_the_frame_in_rgba() {
    let mut session = Session::new();
    assert!(session.pixels().is_empty());
    draw(
        &mut session,
        &screen("s", vec![text("t", "Hello")]),
        "replace",
    );
    let pixels = session.pixels();
    assert_eq!(pixels.len(), (WIDTH * HEIGHT * 4) as usize);
    assert!(pixels.chunks(4).all(|pixel| pixel[3] == 0xFF));
    // Not blank: the text is drawn over the background.
    let first = &pixels[..4];
    assert!(pixels.chunks(4).any(|pixel| pixel != first));
}

#[test]
fn the_scheme_changes_the_pixels() {
    let document = screen("s", vec![text("t", "Hello")]);
    let mut session = Session::new();
    session.draw(&request(&document, "light", "replace"));
    let light = session.pixels()[..4].to_vec();
    let answer = parse(&session.draw(&request(&document, "dark", "replace")));
    assert_eq!(answer["frame"]["scheme"], "dark");
    assert_ne!(session.pixels()[..4], light[..]);
}

#[test]
fn a_missing_glyph_is_refused_or_replaced() {
    let document = screen("s", vec![text("t", "disk-a 名前")]);
    let mut session = Session::new();
    let refused = draw(&mut session, &document, "refuse");
    let error = &refused["error"];
    assert_eq!(error["source"], "raster", "{refused}");
    assert_eq!(error["code"], "missing-glyph");
    assert_eq!(error["script"], "Han");
    assert_eq!(error["offset"], 7);
    // Nothing was drawn, and the pixels are not those of a frame.
    assert!(session.pixels().is_empty());
    let replaced = draw(&mut session, &document, "replace");
    assert!(replaced.get("frame").is_some(), "{replaced}");
    assert_eq!(session.pixels().len(), (WIDTH * HEIGHT * 4) as usize);
    // Refused again: the frame on screen stays.
    let shown = session.pixels().to_vec();
    let again = draw(&mut session, &document, "refuse");
    assert_eq!(again["error"]["code"], "missing-glyph");
    assert_eq!(session.pixels(), &shown[..]);
}

#[test]
fn a_refusal_carries_no_text() {
    let mut session = Session::new();
    let document = screen("s", vec![text("t", &format!("{SECRET} 名"))]);
    let answer = session.draw(&request(&document, "light", "refuse"));
    assert!(answer.contains("missing-glyph"), "{answer}");
    assert!(
        !answer.contains(SECRET) && !answer.contains('名'),
        "{answer}"
    );
    // A document manyui-json refuses: its code, never its text.
    let broken = manyui_json::encode(&document)
        .unwrap()
        .replace("manyui-document/1", "manyui-document/9");
    let answer = session.draw(&json!({ "document": broken }).to_string());
    assert_eq!(parse(&answer)["error"]["source"], "document", "{answer}");
    assert!(!answer.contains(SECRET), "{answer}");
    // A request of another shape is not quoted.
    let answer = session.draw(&json!({ "document": 1, "note": SECRET }).to_string());
    assert_eq!(parse(&answer)["error"]["source"], "request");
    assert!(!answer.contains(SECRET), "{answer}");
}

#[test]
fn a_size_out_of_bounds_is_refused() {
    let document = manyui_json::encode(&screen("s", vec![text("t", "Hello")])).unwrap();
    let mut session = Session::new();
    for (width, height) in [(100, 768), (1024, 100), (4096, 768), (1024, 4096)] {
        let answer =
            parse(&session.draw(
                &json!({ "document": document, "width": width, "height": height }).to_string(),
            ));
        assert_eq!(answer["error"]["code"], "canvas-size", "{answer}");
    }
    let answer = parse(
        &session.draw(&json!({ "document": document, "width": 1920, "height": 1080 }).to_string()),
    );
    // Scale::for_display: 1.25 from 1080 lines.
    assert_eq!(answer["frame"]["quarters"], 5, "{answer}");
}

#[test]
fn a_key_moves_the_focus() {
    let mut session = Session::new();
    let answer = draw(
        &mut session,
        &screen("s", vec![choice("a"), choice("b")]),
        "replace",
    );
    assert_eq!(answer["frame"]["access"]["focus"], "choice:a", "{answer}");
    let answer = key(&mut session, "next");
    assert_eq!(answer["outcome"]["type"], "continue", "{answer}");
    assert_eq!(answer["frame"]["access"]["focus"], "choice:b", "{answer}");
    let answer = key(&mut session, "activate");
    let intent = &answer["outcome"]["intent"];
    assert_eq!(intent["type"], "choice", "{answer}");
    assert_eq!(intent["version"], "manyui-intent/1");
    assert_eq!(intent["choice"], "b");
}

#[test]
fn a_click_on_a_button_gives_an_intent() {
    let mut session = Session::new();
    let document = screen("s", vec![text("t", "Apply?"), choice("apply")])
        .with_action("apply")
        .unwrap();
    let answer = draw(&mut session, &document, "replace");
    let at = centre(&answer["frame"], "choice:apply");
    let answer = click(&mut session, at);
    let intent = &answer["outcome"]["intent"];
    assert_eq!(intent["type"], "choice", "{answer}");
    assert_eq!(intent["choice"], "apply");
    // Nowhere: no key.
    let answer =
        parse(&session.pointer(
            &json!({ "type": "down", "x": -5.0, "y": 3.0, "time_ms": 2000.0 }).to_string(),
        ));
    assert_eq!(answer["outcome"]["type"], "none", "{answer}");
}

#[test]
fn ok_on_a_screen_without_choices_confirms() {
    let mut session = Session::new();
    let document = screen("s", vec![text("t", "Done.")]).with_ok();
    let answer = draw(&mut session, &document, "replace");
    let at = centre(&answer["frame"], "manyui.ok");
    let answer = click(&mut session, at);
    assert_eq!(answer["outcome"]["type"], "confirm", "{answer}");
}

#[test]
fn typing_in_a_text_entry_gives_an_entry_intent() {
    let mut session = Session::new();
    let document = screen("form", vec![entry("host", "node-a"), choice("ok")]).with_revision(4);
    let answer = draw(&mut session, &document, "replace");
    assert_eq!(answer["frame"]["focused_entry"], "host", "{answer}");
    let (_, answer) = insert(&mut session, "x");
    let intent = &answer["outcome"]["intent"];
    assert_eq!(intent["type"], "entry", "{answer}");
    assert_eq!(intent["widget"], "host");
    assert_eq!(intent["revision"], 4);
    assert_eq!(intent["edit"], json!({ "insert": "x" }));
    let answer = key(&mut session, "backspace");
    assert_eq!(answer["outcome"]["intent"]["edit"], "backspace", "{answer}");
    // The host's answer, a new revision, is drawn with the focus kept.
    let answered = screen("form", vec![entry("host", "node-ax"), choice("ok")]).with_revision(5);
    let answer = draw(&mut session, &answered, "replace");
    assert_eq!(answer["frame"]["revision"], 5, "{answer}");
    assert_eq!(answer["frame"]["focused_entry"], "host");
}

#[test]
fn a_secret_entrys_characters_never_come_back() {
    let mut session = Session::new();
    let document = screen("unlock", vec![secret("pass", 3), choice("unlock")]).with_revision(1);
    let answer = session.draw(&request(&document, "light", "replace"));
    assert!(parse(&answer).get("frame").is_some(), "{answer}");
    // The masked field says its count only, and is not a text entry.
    assert_eq!(parse(&answer)["frame"]["focused_entry"], Value::Null);
    // Typed on every zone: nothing is edited, nothing echoed.
    for _ in 0..3 {
        let (text, answer) = insert(&mut session, SECRET);
        assert!(!text.contains(SECRET), "{text}");
        assert_ne!(answer["outcome"]["type"], "intent", "{answer}");
        key(&mut session, "next_zone");
    }
    // An edit naming the secret entry is dropped before it is answered.
    let outcome = session.outcome(&RasterOutcome::Entry(EntryIntent {
        screen_id: "unlock".into(),
        revision: Some(1),
        widget: "pass".into(),
        edit: TextEdit::Insert(SECRET.into()),
    }));
    assert_eq!(outcome, json!({ "type": "continue" }));
    // Nor does an insert refused for its shape quote it.
    let answer = session.key(&json!({ "key": "insert", "txt": SECRET }).to_string());
    assert!(!answer.contains(SECRET), "{answer}");
}

#[test]
fn the_notices_list_every_embedded_font() {
    let notices = parse(&notices());
    let fonts = notices["fonts"].as_array().unwrap();
    assert_eq!(fonts.len(), FONT_NOTICES.len());
    assert_eq!(fonts[0]["family"], "Noto Sans");
    for font in fonts {
        let licence = font["licence"].as_str().unwrap().to_lowercase();
        assert!(licence.contains("open font license"), "{font}");
    }
}
