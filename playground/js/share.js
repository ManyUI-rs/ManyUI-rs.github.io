/*! SPDX-FileCopyrightText: 2026 ManyUI-rs contributors
 * SPDX-License-Identifier: MIT */
export const MAX_TEMPLATE_BYTES = 262144;
const MAX_PAYLOAD = 5 + 2 * MAX_TEMPLATE_BYTES;
const MAX_FRAGMENT = Math.ceil((MAX_PAYLOAD + 4096) * 4 / 3);
const INPUT_SLICE = 1024;
const VERSION = 1;
export const PREFIX = "share=";

export class ShareError extends Error {
}
const encoder = new TextEncoder;
const decoder = new TextDecoder("utf-8", { fatal: true });
export async function encodeShare(template, values) {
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
export async function decodeShare(fragment) {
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
      values: decoder.decode(payload.subarray(5 + length))
    };
  } catch {
    throw new ShareError("the link's text is not UTF-8");
  }
}
async function inflateBounded(bytes, limit) {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  let stopped = false;
  const writing = (async () => {
    try {
      for (let at = 0;at < bytes.length && !stopped; at += INPUT_SLICE) {
        await writer.ready;
        if (stopped)
          break;
        await writer.write(bytes.subarray(at, at + INPUT_SLICE));
      }
      if (!stopped)
        await writer.close();
    } catch {}
  })();
  const chunks = [];
  let total = 0;
  try {
    for (;; ) {
      const { done, value } = await reader.read();
      if (done)
        break;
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
    if (error instanceof ShareError)
      throw error;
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
function toBase64Url(bytes) {
  let binary = "";
  for (let at = 0;at < bytes.length; at += 32768) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(text) {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  let binary;
  try {
    binary = atob(padded);
  } catch {
    throw new ShareError("the link is not base64url");
  }
  const bytes = new Uint8Array(binary.length);
  for (let at = 0;at < binary.length; at++) {
    bytes[at] = binary.charCodeAt(at);
  }
  return bytes;
}
