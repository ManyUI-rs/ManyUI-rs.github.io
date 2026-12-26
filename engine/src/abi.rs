// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! The exports the page calls (wasm32 only), in the style of `web`'s
//! module. Strings cross as UTF-8 bytes in this module's memory: the page
//! asks for a buffer with `playground_alloc`, writes a JSON request into
//! it, and calls `playground_fill`, `playground_parameters`,
//! `playground_entry` or `playground_lines`, which consume the buffer and return the answer's length; the answer is read
//! at `playground_answer` until the next call. No import is needed: the
//! module reaches nothing outside its memory (PG-10).
use std::cell::RefCell;

thread_local! {
    static ANSWER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

/// A buffer of `len` bytes for the page to fill; consumed by the call it is
/// passed to.
#[no_mangle]
pub extern "C" fn playground_alloc(len: usize) -> *mut u8 {
    let mut buffer = std::mem::ManuallyDrop::new(vec![0u8; len]);
    buffer.as_mut_ptr()
}

/// Take back a buffer from `playground_alloc` that no call consumed.
///
/// # Safety
/// `ptr` and `len` come from one `playground_alloc` not yet consumed.
#[no_mangle]
pub unsafe extern "C" fn playground_free(ptr: *mut u8, len: usize) {
    drop(Vec::from_raw_parts(ptr, len, len));
}

/// # Safety
/// `ptr` and `len` come from one `playground_alloc` not yet consumed.
unsafe fn take(ptr: *mut u8, len: usize) -> Vec<u8> {
    Vec::from_raw_parts(ptr, len, len)
}

/// Run `call` on the request, keep its answer, and return its length.
fn answer(request: Vec<u8>, call: impl FnOnce(&str) -> String) -> usize {
    let text = match String::from_utf8(request) {
        Ok(text) => call(&text),
        Err(_) => {
            String::from(r#"{"error":{"source":"request","message":"the request is not UTF-8"}}"#)
        }
    };
    ANSWER.with_borrow_mut(|answer| {
        *answer = text.into_bytes();
        answer.len()
    })
}

/// Fill a template with its values (see [`crate::fill`]); returns the
/// answer's length.
///
/// # Safety
/// `ptr` and `len` come from one `playground_alloc` not yet consumed.
#[no_mangle]
pub unsafe extern "C" fn playground_fill(ptr: *mut u8, len: usize) -> usize {
    answer(take(ptr, len), crate::fill)
}

/// A template's parameters (see [`crate::parameters`]); returns the
/// answer's length.
///
/// # Safety
/// `ptr` and `len` come from one `playground_alloc` not yet consumed.
#[no_mangle]
pub unsafe extern "C" fn playground_parameters(ptr: *mut u8, len: usize) -> usize {
    answer(take(ptr, len), crate::parameters)
}

/// Apply an edit of a text entry and fill again (see [`crate::entry`]);
/// returns the answer's length.
///
/// # Safety
/// `ptr` and `len` come from one `playground_alloc` not yet consumed.
#[no_mangle]
pub unsafe extern "C" fn playground_entry(ptr: *mut u8, len: usize) -> usize {
    answer(take(ptr, len), crate::entry)
}

/// A document drawn as lines (see [`crate::lines`]); returns the answer's
/// length.
///
/// # Safety
/// `ptr` and `len` come from one `playground_alloc` not yet consumed.
#[no_mangle]
pub unsafe extern "C" fn playground_lines(ptr: *mut u8, len: usize) -> usize {
    answer(take(ptr, len), crate::lines)
}

/// Where the last answer starts, valid until the next call.
#[no_mangle]
pub extern "C" fn playground_answer() -> *const u8 {
    ANSWER.with_borrow(|answer| answer.as_ptr())
}
