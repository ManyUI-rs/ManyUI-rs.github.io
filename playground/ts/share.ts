/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */

// Share (PG-06, PG-15): the template and the values, never the overlay,
// in the URL's fragment, which browsers never send to the server.
//
// The fragment is `share=` and the base64url of the deflate-raw
// compression (CompressionStream) of a payload: a version byte (1), the
// template's length in bytes (four bytes, little-endian), the template,
// then the values, both UTF-8.
//
// A shared link is input chosen by whoever wrote it. Opening one bounds
// everything before it is decoded: the fragment's length, then the
// decompression itself, which is fed in small slices and stopped as soon
// as its output passes the payload's bound, so that a small fragment can
// never inflate to gigabytes; then each text's size, as the template
// crate bounds them. What comes out is an unchecked draft: it reaches the
// renderers only through the engine's check, as any text typed.

/** manyui-template's MAX_TEMPLATE_BYTES, which bounds the values too. */
export const MAX_TEMPLATE_BYTES = 262_144;
/** The largest payload: the version, the length, the two texts. */
const MAX_PAYLOAD = 5 + 2 * MAX_TEMPLATE_BYTES;
/** The longest fragment: deflate adds a few bytes a block to data it
 * cannot compress, and base64 four characters each three bytes. */
const MAX_FRAGMENT = Math.ceil(((MAX_PAYLOAD + 4096) * 4) / 3);
/** The compressed bytes given to the decompressor at a time: deflate
 * inflates a byte at most about a thousand times, so each slice gives at
 * most about a megabyte before the bound is checked again. */
const INPUT_SLICE = 1024;
const VERSION = 1;
export const PREFIX = "share=";

export class ShareError extends Error {}

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

/** The fragment, without `#`, that holds `template` and `values`. */
export async function encodeShare(template: string, values: string): Promise<string> {
  const templateBytes = encoder.encode(template);
  const valuesBytes = encoder.encode(values);
  if (templateBytes.length > MAX_TEMPLATE_BYTES || valuesBytes.length > MAX_TEMPLATE_BYTES) {
    throw new ShareError(`a text is over ${MAX_TEMPLATE_BYTES} bytes`);
  }
  const payload = new Uint8Array(5 + templateBytes.length + valuesBytes.length);
  payload[0] = VERSION;
  new DataView(payload.buffer).setUint32(1, templateBytes.length, true);
  payload.set(templateBytes, 5);
  payload.set(valuesBytes, 5 + templateBytes.length);
  const compressed = new Blob([payload]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  return PREFIX + toBase64Url(bytes);
}

/** The template and values a fragment holds, without `#`; a ShareError
 * when it holds none within the bounds. */
export async function decodeShare(fragment: string): Promise<{ template: string; values: string }> {
  if (!fragment.startsWith(PREFIX)) {
    throw new ShareError("not a shared playground link");
  }
  const text = fragment.slice(PREFIX.length);
  if (text.length > MAX_FRAGMENT) {
    throw new ShareError("the link is too long");
  }
  if (!/^[A-Za-z0-9_-]*$/.test(text)) {
    throw new ShareError("the link is not base64url");
  }
  const payload = await inflateBounded(fromBase64Url(text), MAX_PAYLOAD);
  if (payload.length < 5 || payload[0] !== VERSION) {
    throw new ShareError("the link is of another version");
  }
  const length = new DataView(payload.buffer, payload.byteOffset, payload.byteLength).getUint32(1, true);
  if (length > MAX_TEMPLATE_BYTES || 5 + length > payload.length) {
    throw new ShareError("the template in the link is too large");
  }
  const valuesLength = payload.length - 5 - length;
  if (valuesLength > MAX_TEMPLATE_BYTES) {
    throw new ShareError("the values in the link are too large");
  }
  try {
    return {
      template: decoder.decode(payload.subarray(5, 5 + length)),
      values: decoder.decode(payload.subarray(5 + length)),
    };
  } catch {
    throw new ShareError("the link's text is not UTF-8");
  }
}

/**
 * Inflate `bytes` (deflate-raw), refusing an output over `limit` bytes.
 * The input goes in by slices of INPUT_SLICE, and the next slice only once
 * the output so far is read and counted: a TransformStream transforms a
 * chunk only when its output is pulled, so no more than one slice's output
 * is ever held beyond the limit.
 */
async function inflateBounded(bytes: Uint8Array<ArrayBuffer>, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  let stopped = false;
  const writing = (async () => {
    try {
      for (let at = 0; at < bytes.length && !stopped; at += INPUT_SLICE) {
        await writer.ready;
        if (stopped) break;
        await writer.write(bytes.subarray(at, at + INPUT_SLICE));
      }
      if (!stopped) await writer.close();
    } catch {
      // The reader was cancelled, or the input is not deflate data: the
      // reading below reports it.
    }
  })();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        stopped = true;
        await reader.cancel().catch(() => {});
        await writer.abort().catch(() => {});
        throw new ShareError(`the link holds more than ${limit} bytes`);
      }
      chunks.push(value);
    }
  } catch (error) {
    stopped = true;
    if (error instanceof ShareError) throw error;
    throw new ShareError("the link is not compressed playground data");
  } finally {
    await writing;
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new ShareError("the link is not base64url");
  }
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at++) {
    bytes[at] = binary.charCodeAt(at);
  }
  return bytes;
}
