// SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
// SPDX-License-Identifier: MIT

//! The exports the page calls (wasm32 only), in the style of the page
//! engine's. Strings cross as UTF-8 bytes in this module's memory: the page
//! asks for a buffer with `raster_alloc`, writes a JSON request into it,
//! and calls `raster_draw`, `raster_key` or `raster_pointer`, which consume
//! the buffer and return the answer's length; `raster_notices` takes no
//! request. The answer is read at `raster_answer` until the next call.
//! The frame on screen is read at `raster_pixels`, `raster_pixels_len`
//! bytes of RGBA, until the next call. No import is needed: the module
//! reaches nothing outside its memory (PG-10).
use std::cell::RefCell;

use crate::Session;

thread_local! {
    static SESSION: RefCell<Session> = RefCell::new(Session::new());
    static ANSWER: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

/// A buffer of `len` bytes for the page to fill; consumed by the call it is
/// passed to.
#[no_mangle]
pub extern "C" fn raster_alloc(len: usize) -> *mut u8 {
    let mut buffer = std::mem::ManuallyDrop::new(vec![0u8; len]);
    buffer.as_mut_ptr()
}

/// Take back a buffer from `raster_alloc` that no call consumed.
///
/// # Safety
/// `ptr` and `len` come from one `raster_alloc` not yet consumed.
#[no_mangle]
pub unsafe extern "C" fn raster_free(ptr: *mut u8, len: usize) {
    drop(Vec::from_raw_parts(ptr, len, len));
}

/// # Safety
/// `ptr` and `len` come from one `raster_alloc` not yet consumed.
unsafe fn take(ptr: *mut u8, len: usize) -> Vec<u8> {
    Vec::from_raw_parts(ptr, len, len)
}

/// Keep `text` as the answer, and return its length.
fn keep(text: String) -> usize {
    ANSWER.with_borrow_mut(|answer| {
        *answer = text.into_bytes();
        answer.len()
    })
}

/// Run `call` on the session with the request, keep its answer, and
/// return its length.
fn answer(request: Vec<u8>, call: impl FnOnce(&mut Session, &str) -> String) -> usize {
    let text = match String::from_utf8(request) {
        Ok(text) => SESSION.with_borrow_mut(|session| call(session, &text)),
        Err(_) => {
            String::from(r#"{"error":{"source":"request","message":"the request is not UTF-8"}}"#)
        }
    };
    keep(text)
}

/// Draw a document (see [`Session::draw`]); returns the answer's length.
///
/// # Safety
/// `ptr` and `len` come from one `raster_alloc` not yet consumed.
#[no_mangle]
pub unsafe extern "C" fn raster_draw(ptr: *mut u8, len: usize) -> usize {
    answer(take(ptr, len), Session::draw)
}

/// Apply a key (see [`Session::key`]); returns the answer's length.
///
/// # Safety
/// `ptr` and `len` come from one `raster_alloc` not yet consumed.
#[no_mangle]
pub unsafe extern "C" fn raster_key(ptr: *mut u8, len: usize) -> usize {
    answer(take(ptr, len), Session::key)
}

/// The pointer (see [`Session::pointer`]); returns the answer's length.
///
/// # Safety
/// `ptr` and `len` come from one `raster_alloc` not yet consumed.
#[no_mangle]
pub unsafe extern "C" fn raster_pointer(ptr: *mut u8, len: usize) -> usize {
    answer(take(ptr, len), Session::pointer)
}

/// The embedded fonts' notices (see [`crate::notices`]); returns the
/// answer's length.
#[no_mangle]
pub extern "C" fn raster_notices() -> usize {
    keep(crate::notices())
}

/// Where the last answer starts, valid until the next call.
#[no_mangle]
pub extern "C" fn raster_answer() -> *const u8 {
    ANSWER.with_borrow(|answer| answer.as_ptr())
}

/// Where the frame on screen's RGBA pixels start, valid until the next
/// call.
#[no_mangle]
pub extern "C" fn raster_pixels() -> *const u8 {
    SESSION.with_borrow(|session| session.pixels().as_ptr())
}

/// How many bytes of pixels: width × height × 4, or 0 before any frame.
#[no_mangle]
pub extern "C" fn raster_pixels_len() -> usize {
    SESSION.with_borrow(|session| session.pixels().len())
}
