/** SVG bị loại vì có thể chứa script. */
const SIGNATURES: Array<{ ext: string; type: string; test: (b: Uint8Array) => boolean }> = [
  { ext: 'png', type: 'image/png', test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: 'jpg', type: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'gif', type: 'image/gif', test: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38 },
  { ext: 'webp', type: 'image/webp', test: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP' },
];
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

export const MAX_LOGO_BYTES = 2_000_000;

/** Nhận dạng theo nội dung file, không tin Content-Type. */
export function detectImage(body: Uint8Array): { ext: string; type: string } | null {
  if (body.length < 12 || body.length > MAX_LOGO_BYTES) return null;
  const s = SIGNATURES.find((x) => x.test(body));
  return s ? { ext: s.ext, type: s.type } : null;
}
