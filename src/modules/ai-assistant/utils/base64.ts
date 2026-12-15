// Base64 for the audio that goes to Gemini and comes back from it. Written
// out here rather than leaning on btoa/atob: those take "binary strings", and
// building one from a few hundred kilobytes of PCM a character at a time is
// slow on Hermes. These work on bytes directly.

const ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

const LOOKUP = (() => {
  const table = new Uint8Array(256).fill(255);
  for (let index = 0; index < ALPHABET.length; index++) {
    table[ALPHABET.charCodeAt(index)] = index;
  }
  // The URL-safe alphabet decodes too.
  table["-".charCodeAt(0)] = 62;
  table["_".charCodeAt(0)] = 63;
  return table;
})();

export function bytesToBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  // Joined in slices: one string per three bytes would be a lot of garbage.
  const SLICE = 3 * 4096;
  for (let start = 0; start < bytes.length; start += SLICE) {
    const end = Math.min(start + SLICE, bytes.length);
    let out = "";
    let index = start;
    for (; index + 2 < end; index += 3) {
      const n = (bytes[index] << 16) | (bytes[index + 1] << 8) | bytes[index + 2];
      out +=
        ALPHABET[(n >> 18) & 63] +
        ALPHABET[(n >> 12) & 63] +
        ALPHABET[(n >> 6) & 63] +
        ALPHABET[n & 63];
    }
    const rest = end - index;
    if (rest === 1) {
      const n = bytes[index] << 16;
      out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63] + "==";
    } else if (rest === 2) {
      const n = (bytes[index] << 16) | (bytes[index + 1] << 8);
      out +=
        ALPHABET[(n >> 18) & 63] +
        ALPHABET[(n >> 12) & 63] +
        ALPHABET[(n >> 6) & 63] +
        "=";
    }
    parts.push(out);
  }
  return parts.join("");
}

export function base64ToBytes(base64: string): Uint8Array {
  let length = base64.length;
  while (length > 0 && (base64[length - 1] === "=" || base64[length - 1] === "\n")) length--;
  const out = new Uint8Array(Math.floor((length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let written = 0;
  for (let index = 0; index < length; index++) {
    const value = LOOKUP[base64.charCodeAt(index)];
    if (value === 255) continue; // whitespace or anything else not base64
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[written++] = (buffer >> bits) & 0xff;
    }
  }
  return written === out.length ? out : out.subarray(0, written);
}
