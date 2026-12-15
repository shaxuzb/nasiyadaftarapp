// @ts-expect-error This standalone Node test imports the TypeScript module directly.
import { base64ToBytes, bytesToBase64 } from "./base64.ts";
// @ts-expect-error This standalone Node test imports the TypeScript module directly.
import { encodeWav, floatToPcm16, pcm16ToFloat, resample } from "./pcm.ts";

function assert(value: boolean, message: string): void {
  if (!value) throw new Error(message);
}

for (const length of [0, 1, 2, 3, 4, 5, 255, 20000]) {
  const bytes = new Uint8Array(length).map((_, index) => (index * 37 + 11) & 0xff);
  const encoded = bytesToBase64(bytes);
  assert(encoded === Buffer.from(bytes).toString("base64"), `Base64 matches Node for ${length} bytes`);
  const decoded = base64ToBytes(encoded);
  assert(decoded.length === length && decoded.every((value, index) => value === bytes[index]), `Round trip for ${length} bytes`);
}

const samples = new Float32Array([0, 0.5, -0.5, 1, -1, 2]);
const pcm = floatToPcm16(samples);
assert(pcm.length === 12, "Two bytes a sample");
const back = pcm16ToFloat(pcm);
assert(Math.abs(back[1] - 0.5) < 0.001 && Math.abs(back[2] + 0.5) < 0.001, "Samples survive the round trip");
assert(back[5] <= 1, "Loud samples are clipped, not wrapped");

const wav = encodeWav(new Float32Array(160), 16000);
assert(wav.length === 44 + 320, "A WAV header and the samples");
assert(String.fromCharCode(...wav.subarray(0, 4)) === "RIFF", "Starts as a RIFF file");
assert(new DataView(wav.buffer).getUint32(24, true) === 16000, "Says its sample rate");

assert(resample(new Float32Array(480), 48000, 16000).length === 160, "48 kHz becomes 16 kHz");

console.log("pcm: audio is packed the way Gemini reads it");
